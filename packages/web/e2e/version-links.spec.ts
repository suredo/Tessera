import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addToChat } from "../../server/src/chat/index.ts";
import { activateVersion, createWorkspace } from "../../server/src/workspaces/index.ts";
import { saveVersion } from "../../server/src/versions/index.ts";
import { en } from "../src/i18n/en.ts";
import { startApp, testTool, TOOL_START, type AppHost } from "./support/app-host.ts";
import { selectWorkspace } from "./support/workspace-actions.ts";

// Replies and versions link to each other (A107, APP-05): a reply that made a version links to it,
// which opens History at that version, highlighted and focused, where its Restore is; a version
// links back to the reply that made it, which the conversation shows highlighted and focused.
// Following a link restores nothing. On a temporary data folder (ENG-19), at 1280 px and, as a
// layout spec, at 320 px, where the conversation is a sheet.

let app: AppHost;
test.beforeAll(async () => {
  app = await startApp();
});
test.afterAll(() => app.close());

/** A workspace through three versions, whose chat has the replies that made versions 2 and 3. */
function errands() {
  const name = `Errands ${Math.random().toString(36).slice(2, 7)}`;
  const { id } = createWorkspace(app.folder, name);
  ["First list", "With prices", "With shops"].forEach((text, revision) => {
    const result = activateVersion(
      app.folder,
      id,
      saveVersion(app.folder.db, testTool(text)),
      revision,
    );
    if (!result.ok) throw new Error(result.message);
  });
  addToChat(app.folder, id, [
    { from: "person", text: "Add prices" },
    { from: "tessera", text: "Done. Each item has a price.", version: 2 },
    { from: "person", text: "Add the shop for each item" },
    { from: "tessera", text: "Done. Each item says which shop has it.", version: 3 },
    { from: "person", text: "Can it order for me?" },
    { from: "tessera", text: "Tessera can't make that." },
  ]);
  return name;
}

async function openConversation(page: Page, name: string) {
  await page.goto(app.url);
  await selectWorkspace(page, name);
  await expect(page.locator(".tool-frame iframe")).toBeVisible(TOOL_START);
  await page.getByRole("button", { name: en["chat.open"], exact: true }).click();
}

const log = (page: Page) => page.getByRole("log", { name: en["chat.log"] });

test("A107, APP-05: a reply's version link opens History at that version, highlighted and focused, and restores nothing", async ({
  page,
}) => {
  await openConversation(page, errands());
  // Only the replies that made a version link to it.
  await expect(log(page).getByRole("button", { name: /^Version \d, in History$/ })).toHaveCount(2);
  await log(page).getByRole("button", { name: "Version 2, in History" }).click();
  await expect(page.getByRole("tab", { name: en["history.heading"] })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const row = page.locator(".history-version.history-linked");
  await expect(row).toHaveCount(1);
  await expect(row.locator("strong")).toHaveText("Version 2");
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport();
  // Its Restore is there, and nothing was restored: version 3 is still current.
  await expect(row.getByRole("button", { name: en["history.restore"] })).toBeVisible();
  await expect(
    page.locator(".history-version").filter({ has: page.getByText(en["history.current"]) }),
  ).toContainText("Version 3");
  await page.screenshot({ path: test.info().outputPath("history-linked.png") });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("A107, APP-05: a version links back to the reply that made it, highlighted and focused; one no reply made has no link", async ({
  page,
}) => {
  await openConversation(page, errands());
  await page.getByRole("tab", { name: en["history.heading"] }).click();
  // Version 1 was made before the conversation kept versions: no link.
  await expect(
    page.getByRole("button", { name: /the reply that made it, in the conversation$/ }),
  ).toHaveCount(2);
  await page
    .getByRole("button", { name: "Version 3: the reply that made it, in the conversation" })
    .click();
  await expect(page.getByRole("tab", { name: en["chat.label"] })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const reply = log(page).locator(".chat-linked");
  await expect(reply).toHaveCount(1);
  await expect(reply).toContainText("Done. Each item says which shop has it.");
  await expect(reply).toBeFocused();
  await expect(reply).toBeInViewport();
  // And back again, to the same version.
  await reply.getByRole("button", { name: "Version 3, in History" }).click();
  await expect(page.locator(".history-version.history-linked strong")).toHaveText("Version 3");
  await page.getByRole("tab", { name: en["chat.label"] }).click();
  await page.screenshot({ path: test.info().outputPath("conversation-linked.png") });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
