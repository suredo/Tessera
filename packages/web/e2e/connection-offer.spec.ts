import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { ConnectionOffer, Creation, Intent } from "../../contracts/src/index.ts";
import { listConnections } from "../../server/src/connections/index.ts";
import { UNKNOWN_USAGE, type Provider } from "../../server/src/providers/index.ts";
import { listWorkspaces } from "../../server/src/workspaces/index.ts";
import { en } from "../src/i18n/en.ts";
import { startApp, testTool, workspaceWith, type AppHost } from "./support/app-host.ts";
import { selectWorkspace } from "./support/workspace-actions.ts";

// A request that needs a service none of the person's connections reaches (A104, #451): Tessera
// offers the connection in the conversation, adds nothing until the person agrees, and asks the
// request again once it is added. A key, when the service needs one, is typed by the person. The
// model's answers come from a script (ENG-11); Chrome at 1280 px (TEST-06), on a temporary data
// folder (ENG-19). The tool made calls no service when it starts.

const intent = (fields: Partial<Intent> & { kind: Intent["kind"] }): Intent =>
  ({
    interfacePart: null,
    dataPart: null,
    behaviorChange: false,
    lookOnly: false,
    targetsCurrentTool: false,
    language: "en",
    features: [],
    ...fields,
  }) as Intent;

const offerOf = (auth: ConnectionOffer["auth"]): ConnectionOffer => ({
  service: "the Internet Archive",
  purpose: "list videos from the archive",
  name: "archive",
  origins: ["https://archive.org"],
  auth,
});

const videos: Creation = {
  outcome: "tool",
  name: "Archive videos",
  summary: "Lists videos from the archive.",
  code: {
    html: '<button id="go" type="button">Find videos</button><p id="text">Videos</p>',
    css: "",
    // Only on a click, so neither the checks nor the test ever reach the service.
    js:
      'document.getElementById("go").addEventListener("click", () => tessera.call("connection.request", ' +
      '{ connection: "archive", method: "GET", path: "/advancedsearch.php" }).then((a) => ' +
      '{ document.getElementById("text").textContent = String(a.statusCode); }));',
  },
  data: { schema: { type: "object" }, reusableDefaults: {}, initialState: {} },
  capabilities: ["connection"],
  connections: {
    archive: {
      samples: {
        "/advancedsearch.php": {
          statusCode: 200,
          contentType: "application/json",
          body: '{"response":{"docs":[]}}',
        },
      },
    },
  },
  uiMode: "standard",
};

/** A model that answers these, in order, by stage. */
function scripted(steps: { stage: string; value: unknown }[]): Provider {
  return {
    name: "scripted:connection-offer",
    live: false,
    run(spec) {
      const step = steps.shift();
      if (step?.stage !== spec.stage)
        return Promise.reject(new Error(`No ${spec.stage} answer is scripted next.`));
      return Promise.resolve({
        value: spec.schema.parse(step.value),
        usage: UNKNOWN_USAGE,
        raw: JSON.stringify(step.value),
      });
    },
  };
}

// Each test's own Tessera, with its own script, started before the tests and closed after them,
// so starting a server and its data folder is never part of a test's time (#458 review).
let added: AppHost;
let keyed: AppHost;
let declined: AppHost;
let switched: AppHost;
test.beforeAll(async () => {
  added = await startApp(
    undefined,
    scripted([
      {
        stage: "intent",
        value: intent({ kind: "create", neededConnection: offerOf({ kind: "none" }) }),
      },
      // Asked again once it is added: the connection is listed now, so the tool uses it.
      { stage: "intent", value: intent({ kind: "create", connections: ["archive"] }) },
      { stage: "create", value: videos },
    ]),
  );
  keyed = await startApp(
    undefined,
    scripted([
      {
        stage: "intent",
        value: intent({
          kind: "create",
          neededConnection: offerOf({ kind: "header", name: "Authorization", prefix: "LOW " }),
        }),
      },
      { stage: "intent", value: intent({ kind: "create", connections: ["archive"] }) },
      { stage: "create", value: videos },
    ]),
  );
  declined = await startApp(
    undefined,
    scripted([
      {
        stage: "intent",
        value: intent({ kind: "unsupported", neededConnection: offerOf({ kind: "none" }) }),
      },
    ]),
  );
  // Only one answer is scripted: a request run anywhere else would find none and fail.
  switched = await startApp(
    undefined,
    scripted([
      {
        stage: "intent",
        value: intent({
          kind: "edit",
          targetsCurrentTool: true,
          neededConnection: offerOf({ kind: "none" }),
        }),
      },
    ]),
  );
  workspaceWith(switched.folder, "Film night", testTool("Film night"));
  workspaceWith(switched.folder, "Groceries", testTool("Groceries"));
});
test.afterAll(async () => {
  await Promise.all([added, keyed, declined, switched].map((app) => app?.close()));
});

async function ask(page: Page, request: string) {
  await page.getByRole("textbox", { name: en["request.label"] }).fill(request);
  await page.getByRole("button", { name: en["request.send"], exact: true }).click();
}

const card = (page: Page) =>
  page.getByRole("region", { name: "Add a connection to the Internet Archive?" });

async function noViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .exclude(".tool-frame")
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
}

test("CAP-02 A104: a needed connection is offered, added on Add and continue, and the request goes on", async ({
  page,
}) => {
  await page.goto(added.url);
  await ask(page, "A video player with a list of videos coming from archive");
  // Offered, with what it is for, the address and that no key is needed; nothing added yet.
  await expect(card(page)).toBeVisible({ timeout: 30_000 });
  await expect(card(page)).toContainText("To list videos from the archive");
  await expect(card(page)).toContainText("https://archive.org");
  await expect(card(page)).toContainText(en["connectionOffer.keyNone"]);
  expect(listConnections(added.folder)).toEqual([]);
  expect(listWorkspaces(added.folder)).toEqual([]);
  await noViolations(page);

  await card(page).getByRole("button", { name: en["connectionOffer.add"] }).click();
  // Added as offered, never with a key, and the request was asked again and made its tool.
  await expect(page.getByText("Archive videos is ready.").first()).toBeAttached({
    timeout: 30_000,
  });
  expect(listConnections(added.folder)).toMatchObject([
    { name: "archive", origins: ["https://archive.org"], hasKey: false },
  ]);
  expect(listWorkspaces(added.folder).map((w) => w.title)).toEqual(["Archive videos"]);
  await expect(card(page)).toHaveCount(0);
});

test("CAP-02 A104: a service that needs a key opens the form filled in, and the person types the key", async ({
  page,
}) => {
  const key = "made-up-key-5c1e";
  await page.goto(keyed.url);
  await ask(page, "Videos from the archive");
  // The key is the person's to give: the form shows at once, its fields filled in as offered.
  const form = card(page).getByRole("form", { name: en["connections.addHeading"] });
  await expect(form).toBeVisible({ timeout: 30_000 });
  await expect(form.getByLabel(en["connections.name"], { exact: true })).toHaveValue("archive");
  await expect(form.getByLabel("Address 1")).toHaveValue("https://archive.org");
  await expect(form.getByLabel(en["connections.wayHeader"])).toBeChecked();
  await expect(form.getByLabel(en["connections.headerPrefix"])).toHaveValue("LOW ");
  await noViolations(page);
  await form.getByLabel(en["connections.key"], { exact: true }).fill(key);
  await form.getByRole("button", { name: en["connectionOffer.add"] }).click();
  await expect(page.getByText("Archive videos is ready.").first()).toBeAttached({
    timeout: 30_000,
  });
  expect(listConnections(keyed.folder)).toMatchObject([{ name: "archive", hasKey: true }]);
  // The key is on no screen and in nothing the page holds.
  expect(await page.content()).not.toContain(key);
  // Kept is never said as declined (#455 review).
  await expect(page.getByText(en["connectionOffer.declined"])).toHaveCount(0);
});

test("A104: Not now adds nothing and says where a connection can be added", async ({ page }) => {
  await page.goto(declined.url);
  await ask(page, "Videos from the archive");
  await card(page).getByRole("button", { name: en["connectionOffer.decline"] }).click({
    timeout: 30_000,
  });
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByText(en["connectionOffer.declined"])).toBeVisible();
  expect(listConnections(declined.folder)).toEqual([]);
  expect(listWorkspaces(declined.folder)).toEqual([]);
});

test("APP-03 A104: an offer stays with the workspace it was asked in, and never goes on in another", async ({
  page,
}) => {
  await page.goto(switched.url);
  await selectWorkspace(page, "Film night");
  await ask(page, "Add films from the archive");
  await expect(card(page)).toBeVisible({ timeout: 30_000 });
  // Another workspace: the offer goes, and coming back doesn't bring it back. On a phone the
  // conversation is a sheet over the header, closed first, as the person would.
  const close = page.getByRole("button", { name: en["chat.close"] });
  if (await close.isVisible()) await close.click();
  await selectWorkspace(page, "Groceries");
  await expect(card(page)).toHaveCount(0);
  await selectWorkspace(page, "Film night");
  await expect(card(page)).toHaveCount(0);
  expect(listConnections(switched.folder)).toEqual([]);
});
