import {
  openAppSection,
  clickSavedToolAction,
  clickWorkspaceAction,
  openWorkspaces,
  closeWorkspaces,
} from "./support/workspace-actions.ts";
import { expect, test, type Page } from "@playwright/test";
import { saveVersion } from "../../server/src/versions/index.ts";
import {
  activateVersion,
  describeSavedTool,
  getWorkspace,
  patchWorkspaceData,
  saveTool,
} from "../../server/src/workspaces/index.ts";
import { en } from "../src/i18n/en.ts";
import { startApp, testTool, workspaceWith, type AppHost } from "./support/app-host.ts";

// My tools, the saved-tools library (APP-04, DATA-07, DATA-08), in Chrome at 1280 px (TEST-06),
// against a real Tessera on a temporary data folder (ENG-19).

let app: AppHost;
test.beforeAll(async () => {
  app = await startApp();
});
test.afterAll(() => app.close());

const unique = () => Math.random().toString(36).slice(2, 7);
async function expectToolText(page: Page, workspace: string, text: string) {
  const panel = page.getByRole("region", {
    name: en["tool.label"].replace("{name}", workspace),
    exact: true,
  });
  // Selection changes before the replacement runtime finishes starting.
  await panel.scrollIntoViewIfNeeded();
  await expect(page.locator(".tool-panel[data-mode=running]")).toBeVisible();
  await expect(
    panel
      .frameLocator(".tool-frame iframe")
      .frameLocator("iframe")
      .frameLocator("iframe")
      .locator("#text"),
  ).toHaveText(text);
}
const library = (page: Page) => page.getByRole("region", { name: en["library.heading"] });
const entry = (page: Page, name: string) =>
  library(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
const openWorkspace = (page: Page, name: string) =>
  page.getByRole("button", { name: `${name}, open`, exact: true });
const toLibrary = (page: Page) => openAppSection(page, en["nav.library"]);

/** A saved tool whose workspace holds the person's own entry, beyond the tool's defaults. */
function savedTool() {
  const id = unique();
  const workspace = `This week ${id}`;
  const name = `Errands ${id}`;
  const workspaceId = workspaceWith(app.folder, workspace, testTool(`Errands tool ${id}`));
  patchWorkspaceData(app.folder, workspaceId, {
    operations: [{ op: "add", collection: "tasks", record: { title: "Buy milk" } }],
  });
  const { id: savedToolId } = saveTool(app.folder, workspaceId, name);
  return { id, workspace, name, workspaceId, savedToolId };
}
test("DATA-08: a workspace is saved to my tools by name, and found there by searching", async ({
  page,
}) => {
  const id = unique();
  const workspace = `Garden ${id}`;
  workspaceWith(app.folder, workspace, testTool(`Garden tool ${id}`));
  await page.goto(app.url);
  await clickWorkspaceAction(page, `Save ${workspace} to My tools`);
  await page.getByLabel(en["workspaces.saveLabel"]).fill(`Garden plan ${id}`);
  await page.getByRole("button", { name: en["workspaces.saveConfirm"], exact: true }).click();
  await expect(page.getByText(`Garden plan ${id} is in My tools.`)).toBeVisible();
  await toLibrary(page);
  await expect(entry(page, `Garden plan ${id}`)).toContainText(`Continue opens ${workspace}`);
  await library(page).getByLabel(en["library.search"]).fill(`garden plan ${id}`);
  await expect(library(page).getByRole("listitem")).toHaveCount(1);
  await library(page).getByLabel(en["library.search"]).fill(`nothing like it ${id}`);
  await expect(
    library(page).getByText(`No saved tool matches “nothing like it ${id}”.`),
  ).toBeVisible();
});

test("APP-04: a saved tool shows when its tool was last updated, after it was saved", async ({
  page,
}) => {
  const { id, name, workspaceId } = savedTool();
  const old = "2020-01-01T09:00:00.000Z";
  app.folder.db.run(
    "UPDATE saved_tools SET updated_at = ? WHERE workspace_id = ?",
    old,
    workspaceId,
  );
  app.folder.db.run("UPDATE workspaces SET updated_at = ? WHERE id = ?", old, workspaceId);
  await page.goto(app.url);
  await toLibrary(page);
  await expect(entry(page, name)).toContainText("Updated Jan 1, 2020");

  // The tool is improved in its workspace; the entry follows it (A32).
  const better = saveVersion(app.folder.db, testTool(`Errands tool ${id}, improved`));
  const revision = getWorkspace(app.folder, workspaceId)!.dataRevision;
  expect(activateVersion(app.folder, workspaceId, better, revision).ok).toBe(true);
  await page.reload();
  await toLibrary(page);
  await expect(entry(page, name)).toContainText(en["library.updatedToday"]);
  await expect(entry(page, name)).not.toContainText("2020");
});
test("APP-04, DATA-07: Continue opens the linked workspace, and says which before", async ({
  page,
}) => {
  const { id, workspace, name } = savedTool();
  await page.goto(app.url);
  await toLibrary(page);
  await expect(entry(page, name)).toContainText(`Continue opens ${workspace}`);
  await entry(page, name)
    .getByRole("button", { name: `Continue ${name}, in ${workspace}` })
    .click();
  await openWorkspaces(page);
  await expect(openWorkspace(page, workspace)).toBeVisible();
  await closeWorkspaces(page);
  await expectToolText(page, workspace, `Errands tool ${id}`);
});
test("DATA-07: Use again opens a new workspace with fresh data, and Continue still opens the first", async ({
  page,
}) => {
  const { id, workspace, name } = savedTool();
  await page.goto(app.url);
  await toLibrary(page);
  await entry(page, name)
    .getByRole("button", { name: `Use ${name} again, with fresh data` })
    .click();
  await expect(
    page.getByText(`${name} opened in a new workspace, with its starting data.`),
  ).toBeVisible();
  // The new workspace is named after the entry, runs the same tool, and is open.
  await openWorkspaces(page);
  await expect(openWorkspace(page, name)).toBeVisible();
  await closeWorkspaces(page);
  await expectToolText(page, name, `Errands tool ${id}`);
  // The library entry still continues its own workspace.
  await toLibrary(page);
  await expect(entry(page, name)).toContainText(`Continue opens ${workspace}`);
  // Continue says what it did, and Use again's message no longer shows (GEN-08; the M2
  // live run's stale-message defect).
  await entry(page, name)
    .getByRole("button", { name: `Continue ${name}, in ${workspace}` })
    .click();
  await openWorkspaces(page);
  await expect(openWorkspace(page, workspace)).toBeVisible();
  await closeWorkspaces(page);
  await expect(page.getByText(`${name} is open again.`)).toBeVisible();
  await expect(page.getByText(`${name} opened in a new workspace`)).toHaveCount(0);
});

test("APP-04: Save as a new tool makes a separate entry with its own workspace", async ({
  page,
}) => {
  const { id, workspace, name } = savedTool();
  await page.goto(app.url);
  await toLibrary(page);
  await clickSavedToolAction(page, `Save ${name} as a new tool`);
  await library(page).getByLabel(en["library.newName"]).fill(`Party errands ${id}`);
  await library(page).getByRole("button", { name: en["library.confirm"], exact: true }).click();
  await expect(page.getByText(`Party errands ${id} is a new tool in My tools.`)).toBeVisible();
  // Where Continue goes is said only when the workspace is named otherwise (A102).
  await expect(entry(page, `Party errands ${id}`)).not.toContainText("Continue opens");
  await expect(entry(page, name)).toContainText(`Continue opens ${workspace}`);
});

test("APP-04: a saved tool shows its description, search finds it, and the person can change it", async ({
  page,
}) => {
  const { id, name, savedToolId } = savedTool();
  describeSavedTool(app.folder, savedToolId, `Jobs around the house ${id}.`);
  await page.goto(app.url);
  await toLibrary(page);
  await expect(entry(page, name)).toContainText(`Jobs around the house ${id}.`);
  // Search matches the description as well as the name.
  await library(page).getByLabel(en["library.search"]).fill(`around the house ${id}`);
  await expect(library(page).getByRole("listitem")).toHaveCount(1);
  await library(page).getByLabel(en["library.search"]).fill("");
  await clickSavedToolAction(page, `Change what ${name} says it does`);
  const field = library(page).getByLabel(`What ${name} does`);
  await expect(field).toHaveValue(`Jobs around the house ${id}.`);
  await field.fill(`Weekend chores ${id}.`);
  await library(page).getByRole("button", { name: en["library.confirm"], exact: true }).click();
  await expect(entry(page, name)).toContainText(`Weekend chores ${id}.`);
  await expect(entry(page, name)).not.toContainText("Jobs around the house");
});
test("APP-04: a saved tool can be renamed and moved to the trash", async ({ page }) => {
  const { id, name } = savedTool();
  await page.goto(app.url);
  await toLibrary(page);
  await clickSavedToolAction(page, `Rename ${name}`);
  // The form sits under the tool's words, which keep their width (A102, #450 review).
  const heading = (await entry(page, name).getByRole("heading", { name }).boundingBox())!;
  const form = (await library(page).getByLabel(`New name for ${name}`).boundingBox())!;
  expect(form.y).toBeGreaterThan(heading.y + heading.height);
  expect(heading.width).toBeGreaterThan(form.width / 2);
  await library(page).getByLabel(`New name for ${name}`).fill(`Chores ${id}`);
  await library(page).getByRole("button", { name: en["library.confirm"], exact: true }).click();
  await expect(entry(page, `Chores ${id}`)).toBeVisible();
  await clickSavedToolAction(page, `Move Chores ${id} to the trash`);
  await expect(
    page.getByText(`Chores ${id} is in the trash. You can restore it for 30 days.`),
  ).toBeVisible();
  await expect(entry(page, `Chores ${id}`)).toHaveCount(0);
});
