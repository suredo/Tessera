import https from "node:https";
import type { AddressInfo } from "node:net";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Artifact } from "../../contracts/src/index.ts";
import { addConnection, listConnections } from "../../server/src/connections/index.ts";
import { en } from "../src/i18n/en.ts";
import { startApp, TOOL_START, workspaceWith, type AppHost } from "./support/app-host.ts";
import { testCertificate } from "./support/test-cert.ts";
import { selectWorkspace } from "./support/workspace-actions.ts";

// CNX-11 (A110): when a running tool's video is blocked from an https address on the same site as
// one of its own connection's addresses, Tessera offers to add it, and nothing reaches the address
// until the person adds it; then the tool starts again and its video is asked for there. An address
// on another site is never offered. In the whole app, with Chrome resolving the made-up *.test
// names to an https server of the test's own, its certificate made for the run.

let app: AppHost;
let server: https.Server;
let port = 0;
const arrived: string[] = [];
test.use({
  ignoreHTTPSErrors: true,
  launchOptions: { args: ["--host-resolver-rules=MAP *.test 127.0.0.1"] },
});
test.beforeAll(async () => {
  server = https.createServer(testCertificate(["*.media.test", "*.other.test"]), (req, res) => {
    arrived.push(`${req.headers.host} ${req.url}`);
    res.end("not a video");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
  app = await startApp();
  addConnection(app.folder, {
    name: "clips",
    origins: [`https://api.media.test:${port}`],
    auth: { kind: "none" },
    key: null,
  });
});
test.afterAll(async () => {
  await app.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

/** A player that, as it starts, asks for a video at `source`, its version naming `clips`. */
const player = (source: string): Artifact => ({
  contractVersion: 5,
  connections: { clips: { samples: {} } },
  code: {
    html: '<p id="text">Clips</p><video id="video" muted></video>',
    css: "",
    js: `const video = document.getElementById("video"); video.src = ${JSON.stringify(source)}; video.load();`,
  },
  data: { schemaVersion: 1, schema: { type: "object" }, defaults: {}, migrations: [] },
  capabilities: ["connection"],
  pins: [],
  ui: { standardVersion: 1, mode: "standard", width: "comfortable" },
});

test("CNX-11, A110: a video blocked on the connection's own site is offered, reaches nothing until added, and plays from there once added", async ({
  page,
}) => {
  const files = `https://files.media.test:${port}`;
  const name = "Clips";
  workspaceWith(app.folder, name, player(`${files}/clip.mp4`));
  arrived.length = 0;
  await page.goto(app.url);
  await selectWorkspace(page, name);
  await expect(page.locator(".tool-frame iframe")).toBeVisible(TOOL_START);
  const offer = page.getByRole("region", {
    name: en["mediaOffer.heading"]
      .replace("{tool}", name)
      .replace("{host}", `files.media.test:${port}`),
  });
  await expect(offer).toBeVisible({ timeout: 15_000 });
  // Blocked, not merely unanswered: nothing reached the address before the person added it.
  expect(arrived).toEqual([]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await offer.getByRole("button", { name: en["mediaOffer.add"] }).click();
  await expect(offer).toBeHidden();
  expect(listConnections(app.folder).find((c) => c.name === "clips")?.origins).toEqual([
    `https://api.media.test:${port}`,
    files,
  ]);
  // The tool started again, and its video is asked for at the address now its connection's.
  await expect
    .poll(() => arrived.some((line) => line.endsWith("/clip.mp4")), { timeout: 20_000 })
    .toBe(true);
  expect(arrived.every((line) => line.startsWith(`files.media.test:${port} `))).toBe(true);
});

test("CNX-11, A110: a video blocked on another site is never offered, and reaches nothing", async ({
  page,
}) => {
  const name = "Elsewhere";
  workspaceWith(app.folder, name, player(`https://files.other.test:${port}/clip.mp4`));
  arrived.length = 0;
  await page.goto(app.url);
  await selectWorkspace(page, name);
  await expect(page.locator(".tool-frame iframe")).toBeVisible(TOOL_START);
  // Given time to be offered, none is.
  await page.waitForTimeout(4000);
  await expect(page.getByRole("button", { name: en["mediaOffer.add"] })).toHaveCount(0);
  expect(arrived).toEqual([]);
});
