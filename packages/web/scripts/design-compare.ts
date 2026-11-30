// Docs: docs/code/web/package.md
// `pnpm design:compare [state ...]`: each UI redesign mockup beside the app in the same state, at the
// mockup's window size and at the browser tests', with the differences measured at the mockup's, in
// test-output/design-compare/ (ENG-32). After `pnpm build`. It starts its own
// Tessera on a temporary folder with the sample tools (ENG-19). Only `i-start-working` sends a
// request, to a fake model that never answers, and the Settings states' one-request test is
// answered by a script, so no model is ever called.

import { chromium, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { en } from "../src/i18n/en.ts";
import { startApp, testTool, TOOL_START, workspaceWith } from "../e2e/support/app-host.ts";
import {
  openAppSection,
  openWorkspaces,
  selectWorkspace,
} from "../e2e/support/workspace-actions.ts";
import { addConnection } from "../../server/src/connections/index.ts";
import { createScriptedProvider, ProviderError } from "../../server/src/providers/index.ts";
import { addToChat } from "../../server/src/chat/chat.ts";
import { deleteSavedTool, deleteWorkspace } from "../../server/src/trash/index.ts";
import {
  activateVersion,
  createWorkspace,
  describeSavedTool,
  listWorkspaces,
  saveTool,
} from "../../server/src/workspaces/index.ts";
import { saveVersion } from "../../server/src/versions/index.ts";
import { seedSamples } from "../../../scripts/seed.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const mockups = path.join(root, "design", "ui-redesign");
const out = path.join(root, "test-output", "design-compare");

// The app at the widths the browser tests use; each mockup at the size it was drawn for
// (design/ui-redesign/README.md), since the mockups don't reflow, then shown at the app's width.
const DESKTOP = { app: { width: 1280, height: 800 }, mockup: { width: 1440, height: 900 } };
const PHONE = { app: { width: 320, height: 700 }, mockup: { width: 390, height: 844 } };
const LIST = "Shopping list";
/** A tool through four versions, whose conversation has the replies that made 3 and 4 (A107). */
const CHART = "Country chart";
const WIDE = "Wide board";

type State = {
  id: string;
  title: string;
  viewport: typeof DESKTOP;
  /** The folder of design/ its mockup is in; the UI redesign's unless given. */
  folder?: string;
  /** Leaves the pointer where `reach` put it, such as mid-drag, rather than moving it away. */
  holdsPointer?: boolean;
  /** Puts the app, already open on its first screen, into this state. */
  reach(page: Page): Promise<void>;
  /**
   * The Tessera it needs: the one with the samples, an empty one, one whose setup fails, one whose
   * model never answers, one set up as l-settings shows, one with p-trash's trash, or one with n-library's tools.
   */
  app?: "samples" | "empty" | "notReady" | "working" | "settings" | "trash" | "library";
};

async function openTool(page: Page, name = LIST) {
  await selectWorkspace(page, name);
  await page.locator(".tool-frame iframe").waitFor(TOOL_START);
}
async function openConversation(page: Page, position?: "float" | "dock") {
  await page.getByRole("button", { name: en["chat.open"], exact: true }).click();
  if (position) {
    // Choose in the position menu, then close it, as the mockups show the panel without it.
    await page.getByRole("button", { name: en["chat.position"], exact: true }).click();
    await page
      .getByRole("radio", { name: en[position === "float" ? "chat.float" : "chat.dock"] })
      .check();
    await page.keyboard.press("Escape");
  }
}

/** Settings after the one-request test, as l-settings shows it; the test's model is a script. */
async function openSettings(page: Page) {
  await openAppSection(page, en["nav.settings"]);
  await page.getByRole("button", { name: en["setup.probe.run"] }).click();
  await page.getByText(/^The model answered/).waitFor();
}

/** My tools, from the drawer, as n-library shows it. */
async function openLibrary(page: Page) {
  await openAppSection(page, en["nav.library"]);
  await page.getByRole("heading", { name: "Reading log" }).waitFor();
}

/** The trash, from the first run's link, as p-trash shows it. */
async function openTrash(page: Page) {
  await openAppSection(page, en["nav.trash"]);
  await page
    .getByRole("button", { name: /^Restore / })
    .first()
    .waitFor();
}

/** The mockup states of docs/roadmap/ui-redesign.md, at the widths the browser tests use. */
const STATES: State[] = [
  { id: "a-focus", title: "Focus", viewport: DESKTOP, reach: (page) => openTool(page) },
  {
    id: "b-chat-floating",
    title: "Floating chat",
    viewport: DESKTOP,
    reach: async (page) => {
      await openTool(page);
      await openConversation(page, "float");
    },
  },
  // Conversation and history (A105): the panel on its History tab, docked and on a phone.
  // Replies and versions linked (A107): a reply's link, and History opened from it.
  {
    id: "r-conversation",
    title: "Conversation, replies linked to versions",
    viewport: DESKTOP,
    folder: "conversation-history",
    reach: async (page) => {
      await openTool(page, CHART);
      await openConversation(page, "float");
    },
  },
  {
    id: "s-history",
    title: "History, opened from a reply's link",
    viewport: DESKTOP,
    folder: "conversation-history",
    reach: async (page) => {
      await openTool(page, CHART);
      await openConversation(page, "float");
      await page.getByRole("button", { name: "Version 4, in History" }).click();
    },
  },
  {
    id: "u-docked-history",
    title: "Docked, History tab",
    viewport: DESKTOP,
    folder: "conversation-history",
    reach: async (page) => {
      await openTool(page);
      await openConversation(page, "dock");
      await page.getByRole("tab", { name: en["history.heading"] }).click();
    },
  },
  // Free movement (A106): held partway through a drag by its header, so the shot shows it lifted.
  {
    id: "t-dragging",
    title: "Floating panel, dragged",
    viewport: DESKTOP,
    folder: "conversation-history",
    holdsPointer: true,
    reach: async (page) => {
      await openTool(page);
      await openConversation(page, "float");
      const tab = (await page.getByRole("tab", { name: en["chat.label"] }).boundingBox())!;
      await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2);
      await page.mouse.down();
      await page.mouse.move(tab.x - 340, tab.y + 60, { steps: 6 });
    },
  },
  {
    id: "v-phone-history",
    title: "Phone sheet, History tab",
    viewport: PHONE,
    folder: "conversation-history",
    reach: async (page) => {
      await openTool(page);
      await openConversation(page);
      await page.getByRole("tab", { name: en["history.heading"] }).click();
    },
  },
  {
    id: "c-chat-docked",
    title: "Docked chat",
    viewport: DESKTOP,
    reach: async (page) => {
      await openTool(page);
      await openConversation(page, "dock");
    },
  },
  {
    id: "d-workspaces-open",
    title: "Workspaces",
    viewport: DESKTOP,
    reach: async (page) => {
      await openTool(page);
      await openWorkspaces(page);
    },
  },
  {
    id: "g-wide-tool",
    title: "A wide tool",
    viewport: DESKTOP,
    reach: (page) => openTool(page, WIDE),
  },
  { id: "e-mobile", title: "Phone", viewport: PHONE, reach: (page) => openTool(page) },
  {
    id: "h-start",
    title: "First run",
    viewport: DESKTOP,
    app: "empty",
    reach: (page) => page.getByRole("heading", { level: 1 }).waitFor(),
  },
  {
    id: "i-start-working",
    title: "First run, working on the first request",
    viewport: DESKTOP,
    app: "working",
    reach: async (page) => {
      await page
        .getByRole("textbox", { name: en["request.label"] })
        .fill("A shopping list I can tick off at the store, grouped by aisle");
      await page.getByRole("button", { name: en["request.send"], exact: true }).click();
      await page.getByRole("button", { name: en["request.cancel"] }).waitFor();
    },
  },
  {
    id: "j-start-setup",
    title: "First run before setup",
    viewport: DESKTOP,
    app: "notReady",
    reach: (page) => page.getByRole("alert").waitFor(),
  },
  {
    id: "k-start-mobile",
    title: "First run on a phone",
    viewport: PHONE,
    app: "empty",
    reach: (page) => page.getByRole("heading", { level: 1 }).waitFor(),
  },
  { id: "l-settings", title: "Settings", viewport: DESKTOP, app: "settings", reach: openSettings },
  {
    id: "m-settings-mobile",
    title: "Settings on a phone",
    viewport: PHONE,
    app: "settings",
    reach: openSettings,
  },
  {
    id: "n-library",
    title: "My tools",
    viewport: DESKTOP,
    app: "library",
    reach: async (page) => {
      await openLibrary(page);
      // The mockup shows Garden notes' More menu open.
      await page.getByRole("button", { name: "Actions for Garden notes" }).click();
    },
  },
  {
    id: "o-library-mobile",
    title: "My tools on a phone",
    viewport: PHONE,
    app: "library",
    reach: openLibrary,
  },
  { id: "p-trash", title: "Trash", viewport: DESKTOP, app: "trash", reach: openTrash },
  {
    id: "q-trash-mobile",
    title: "Trash on a phone",
    viewport: PHONE,
    app: "trash",
    reach: openTrash,
  },
  {
    id: "f-mobile-chat",
    title: "Phone chat",
    viewport: PHONE,
    reach: async (page) => {
      await openTool(page);
      await openConversation(page);
    },
  },
];

/** A board that declares the wide panel, which the samples don't have. */
function wideBoard() {
  const tool = testTool("");
  const column = (name: string, cards: string[]) =>
    `<section><h2>${name}</h2>${cards.map((card) => `<p>${card}</p>`).join("")}</section>`;
  tool.code.html =
    '<div style="display:grid;grid-template-columns:repeat(4,minmax(12rem,1fr));gap:1rem">' +
    column("To do", ["Book the venue", "Send invitations"]) +
    column("Doing", ["Choose the menu"]) +
    column("Waiting", ["Quote from the florist"]) +
    column("Done", ["Set the date"]) +
    "</div>";
  tool.ui.width = "wide";
  return tool;
}

/** The parts measured in both, as [mockup selector, app selector]. The mockups' parts outside the
 * state on screen are left out, as the app's are. */
const PARTS: Record<string, [string, string]> = {
  header: [".t-header", ".tool-header"],
  Workspaces: [
    ".t-header > .t-workspaces, .t-mobile-workspaces > summary",
    ".tool-header .drawer-opener",
  ],
  Undo: [".t-actions > button:first-child", ".tool-header-actions > .header-action:first-of-type"],
  History: [".t-actions > details:not(.t-more) > summary", ".history-opener"],
  "Full screen": [".t-actions > [aria-label='Full screen tool']", ".full-screen-opener"],
  More: [".t-more > summary", ".tool-more"],
  title: [".t-heading h1", ".tool-heading h1, .tool-heading .page-title"],
  "kept line": [".t-saving, .t-heading p", ".tool-heading p:not(.page-title)"],
  Save: [".t-actions > .t-outline", ".save-tool > button"],
  card: [".t-canvas", ".tool-frame"],
  footer: [".t-footer", ".ask-footer"],
  "ask bar": [".t-footer .t-ask", ".ask-bar"],
  "ask field": [".t-footer .t-ask input", ".ask-bar textarea"],
  "Open conversation": [".t-footer .t-ask .t-open", ".ask-open"],
  Send: [".t-footer .t-ask .t-send", ".ask-send"],
  "first-run mark": [".t-mark", ".first-run-mark"],
  "first-run heading": [".t-welcome h1", ".first-run-welcome h1"],
  "first-run intro": [".t-welcome p", ".first-run-welcome p"],
  "large field": [".t-column > .t-ask, .t-dock .t-ask", ".ask-card"],
  "large field text": [".t-column > .t-ask textarea, .t-dock textarea", ".ask-card textarea"],
  "large field hint": [".t-askfoot p", ".ask-card-foot p"],
  "large Send": [".t-column > .t-ask .t-send, .t-dock .t-send", ".ask-card-send"],
  "setup notice": [".t-notice", ".first-run .setup-notice"],
  "other places": [".t-ways", ".first-run-places"],
  "first place": [".t-ways > :first-child", ".first-run-places > :first-child label"],
  conversation: [".t-chat, .t-sheet", ".split-first"],
  "conversation head": [".t-chathead", ".conversation-head"],
  "conversation title": [".t-chathead h2", ".conversation-head h2"],
  "Position menu button": [".t-position > summary", ".conversation-position"],
  "conversation close": [
    ".t-chathead > .t-icononly, .t-chathead > .t-row > .t-icononly",
    ".conversation-head > .icon-button:last-child",
  ],
  messages: [".t-messages", ".split-first .chat"],
  "your message": [".person, .t-person", ".from-person"],
  speaker: [".speaker, .t-speaker", ".chat-speaker"],
  progress: [".t-progress", ".first-run-working .request-progress"],
  "Cancel request": [".t-cancel", ".first-run .request-control button"],
  "field at the bottom": [".t-dock", ".first-run-dock"],
  hint: [".t-chatfoot", ".conversation-hint"],
  drawer: ["aside.t-drawer", ".workspace-drawer"],
  "drawer close": [".t-drawerhead .t-icononly", ".drawer-heading .icon-button"],
  "New tool": [".t-drawer .t-new", ".drawer-new"],
  "My tools": [".t-drawer .t-nav", ".drawer-nav"],
  "Recent work": [".t-eyebrow", ".workspace-drawer .workspaces h2"],
  "drawer search": [".t-search input", ".workspace-search input"],
  Import: [".t-drawerbottom .t-button:first-child", ".drawer-footer .import-file label"],
  Setup: [".t-drawerbottom .t-button:last-of-type", ".drawer-footer nav button:last-child"],
  "open row": [".t-workspace.t-current", ".workspace.open"],
};
type Measure = Record<string, string | number>;

/** Each part's box and look; nothing for a part that isn't on screen. */
function measure(page: Page, side: 0 | 1) {
  const selectors = Object.entries(PARTS).map(([name, pair]) => [name, pair[side]] as const);
  return page.evaluate((selectors) => {
    const found: Record<string, Record<string, string | number>> = {};
    const round = (value: number) => Math.round(value * 10) / 10;
    for (const [name, selector] of selectors) {
      const element = [...document.querySelectorAll(selector)].find(
        (one) => one.checkVisibility() && one.getBoundingClientRect().width > 0,
      );
      if (!element) continue;
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      found[name] = {
        x: round(box.x),
        y: round(box.y),
        width: round(box.width),
        height: round(box.height),
        font: `${style.fontSize} ${style.fontWeight}`,
        color: style.color,
        background: style.backgroundColor,
        border:
          style.borderTopWidth === "0px" || style.borderTopColor === "rgba(0, 0, 0, 0)"
            ? "none"
            : `${style.borderTopWidth} ${style.borderTopColor}`,
        radius: style.borderTopLeftRadius,
        padding: style.padding,
      };
    }
    return found;
  }, selectors);
}

/** Every measured difference, a line each, for a person to judge: the content isn't the same. */
function differences(mockup: Record<string, Measure>, app: Record<string, Measure>) {
  const lines: string[] = [];
  for (const name of Object.keys(PARTS)) {
    const drawn = mockup[name];
    const real = app[name];
    if (!drawn && !real) continue;
    if (!drawn || !real) {
      lines.push(`${name}: only in the ${drawn ? "mockup" : "app"}`);
      continue;
    }
    for (const [key, value] of Object.entries(drawn)) {
      const other = real[key]!;
      const same =
        typeof value === "number" ? Math.abs(value - Number(other)) < 0.5 : value === other;
      if (!same) lines.push(`${name} ${key}: ${value} / ${other}`);
    }
  }
  return lines;
}

/** The app in this state at this size, its screenshot and its measurements. */
async function shootApp(
  browser: Browser,
  state: State,
  url: string,
  size: { width: number; height: number },
  file: string,
) {
  const app = await browser.newPage({ viewport: size });
  try {
    await app.goto(url);
    await state.reach(app);
    // Nothing hovered, so no hover style shows or is measured.
    if (!state.holdsPointer) await app.mouse.move(0, 0);
    // Let panels finish opening and the tool finish drawing.
    await app.waitForTimeout(700);
    await app.screenshot({ path: path.join(out, file) });
    return await measure(app, 1);
  } finally {
    await app.close();
  }
}

/** Two screenshots beside each other, each shown at this width. */
async function pair(
  browser: Browser,
  name: string,
  { width, height }: { width: number; height: number },
  images: [label: string, file: string][],
) {
  // A page beside the two images, so it may load them: a page set from memory can't load files.
  const html = path.join(out, `${name}.html`);
  fs.writeFileSync(
    html,
    `<!doctype html><body style="margin:0;padding:16px;font:14px system-ui;display:flex;gap:16px">` +
      images
        .map(
          ([label, file]) =>
            `<figure style="margin:0"><figcaption>${label}</figcaption>` +
            `<img style="display:block;border:1px solid #999;width:${width}px" src="${file}"></figure>`,
        )
        .join("") +
      "</body>",
  );
  const page = await browser.newPage({ viewport: { width: width * 2 + 48, height: height + 64 } });
  await page.goto(pathToFileURL(html).href);
  await page.waitForFunction(() =>
    [...document.images].every((image) => image.complete && image.naturalWidth > 0),
  );
  await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true });
  await page.close();
}

async function shoot(browser: Browser, state: State, url: string) {
  const { id, title, viewport } = state;
  const mockup = await browser.newPage({ viewport: viewport.mockup });
  // Offline, as render.mjs: nothing outside the file may load.
  await mockup.route(/^(?!file:)/, (route) => route.abort());
  await mockup.goto(
    pathToFileURL(
      path.join(state.folder ? path.join(root, "design", state.folder) : mockups, `${id}.html`),
    ).href,
  );
  await mockup.waitForTimeout(300);
  await mockup.screenshot({ path: path.join(out, `${id}.mockup.png`) });
  const drawn = await measure(mockup, 0);
  await mockup.close();

  const drawnAt: [string, string] = [
    `${title}: Mockup, drawn at ${viewport.mockup.width} px`,
    `${id}.mockup.png`,
  ];
  // At the mockup's size, so a difference in size shows and can be measured.
  const real = await shootApp(browser, state, url, viewport.mockup, `${id}.same-size.app.png`);
  await pair(browser, `${id}.same-size`, viewport.mockup, [
    drawnAt,
    [`${title}: App at ${viewport.mockup.width} px`, `${id}.same-size.app.png`],
  ]);
  const found = differences(drawn, real);
  const report = path.join(out, `${id}.differences.txt`);
  fs.writeFileSync(
    report,
    `${title} at ${viewport.mockup.width}x${viewport.mockup.height}: mockup / app\n` +
      found.map((line) => `${line}\n`).join(""),
  );

  // At the narrower sizes the browser tests use, the mockup scaled to the app's width.
  await shootApp(browser, state, url, viewport.app, `${id}.app.png`);
  await pair(browser, id, viewport.app, [
    drawnAt,
    [`${title}: App at ${viewport.app.width} px`, `${id}.app.png`],
  ]);
  console.log(
    `${id}: ${found.length} measured differences, ${report}\n  ${path.join(out, `${id}.png`)}, and ${id}.same-size.png`,
  );
}

const wanted = process.argv.slice(2);
const unknown = wanted.filter((id) => !STATES.some((state) => state.id === id));
if (unknown.length) {
  console.error(
    `No such state: ${unknown.join(", ")}. The states: ${STATES.map((s) => s.id).join(", ")}.`,
  );
  process.exit(1);
}
fs.mkdirSync(out, { recursive: true });
const app = await startApp();
// The first-run states: a Tessera with no workspaces, and one whose program isn't found.
const empty = await startApp();
const notReady = await startApp({
  findClaude: () =>
    Promise.resolve({
      ok: false,
      problem: "missing",
      message: "Claude Code isn't installed on this computer.",
    }),
});
// One whose model never answers, so its first request stays in progress until it is cancelled.
// Its open requests are ended before it closes, or closing would wait for them.
const unanswered = new Set<() => void>();
const working = await startApp(undefined, {
  name: "never answers",
  live: false,
  run: (spec) =>
    new Promise((_, reject) => {
      const stop = () => reject(new ProviderError("cancelled", "Stopped"));
      unanswered.add(stop);
      spec.signal?.addEventListener("abort", stop, { once: true });
    }),
});
// Settings as l-settings shows it: Claude Code ready, Codex not installed, a test whose model is a
// script that answers in 3.2 seconds, and two connections; no model is called.
const settings = await startApp({
  findClaude: () =>
    Promise.resolve({ ok: true, executable: "C:\\Tools\\claude.exe", version: "2.1.327" }),
  findCodex: () =>
    Promise.resolve({
      ok: false,
      problem: "missing",
      message: "Codex isn't installed on this computer.",
    }),
  probeProvider: () =>
    createScriptedProvider({
      name: "one-request test",
      replies: [
        {
          kind: "value",
          stage: "intent",
          value: { connected: true },
          usage: {
            inputTokens: null,
            cachedInputTokens: null,
            outputTokens: null,
            durationMs: 3200,
          },
        },
      ],
    }),
});
addConnection(settings.folder, {
  name: "movies",
  origins: ["https://api.themoviedb.org"],
  auth: { kind: "header", name: "Authorization", prefix: "Bearer " },
  key: "not-a-real-key",
});
addConnection(settings.folder, {
  name: "weather",
  origins: ["https://api.open-meteo.com"],
  auth: { kind: "none" },
  key: null,
});
// The trash as p-trash shows it: a workspace with a saved tool made from it, a workspace alone and
// a saved tool, deleted oldest first so the newest comes first.
const trashed = await startApp();
const calendar = workspaceWith(trashed.folder, "Calendar", testTool("Calendar"));
deleteSavedTool(trashed.folder, saveTool(trashed.folder, calendar, "Calendar").id);
deleteWorkspace(trashed.folder, workspaceWith(trashed.folder, "Old budget", testTool("Budget")));
const kanban = workspaceWith(trashed.folder, "Kanban board", testTool("Kanban"));
saveTool(trashed.folder, kanban, "Kanban board");
deleteWorkspace(trashed.folder, kanban);
// My tools as n-library shows it: four saved tools with their descriptions, one of them following
// a workspace named otherwise. My tools lists them by name.
const library = await startApp();
const savedTools: [string, string, string][] = [
  ["Reading log", "Reading log", "Books read this year, with a rating and a short note."],
  [
    "GDP 2026",
    "Country GDP chart",
    "Countries with their GDP, shown as a bar chart you can filter.",
  ],
  [
    "Garden notes",
    "Garden notes",
    "Notes on what was planted where, with the date and how it grew.",
  ],
  ["Shopping list", "Shopping list", "A list to tick off at the store, grouped by aisle."],
];
for (const [workspace, name, description] of savedTools) {
  const saved = saveTool(
    library.folder,
    workspaceWith(library.folder, workspace, testTool(name)),
    name,
  );
  describeSavedTool(library.folder, saved.id, description);
}
let failed = false;
// The app and its temporary folder are removed however the run ends, even when Chrome doesn't
// start or doesn't close.
try {
  seedSamples(app.folder);
  workspaceWith(app.folder, WIDE, wideBoard());
  const list = listWorkspaces(app.folder).find((workspace) => workspace.title === LIST);
  if (!list) throw new Error(`The sample tools have no "${LIST}".`);
  // The messages the mockups show, stored as a request and its reply would be.
  addToChat(app.folder, list.id, [
    { from: "person", text: "add a tooltip to the graph showing the value" },
    {
      from: "tessera",
      text:
        "Tessera can't make that.\n\nThe chart is drawn by Tessera itself, and a tool can't add " +
        "hover tooltips to it or change how it behaves.",
    },
  ]);
  const chart = createWorkspace(app.folder, CHART).id;
  ["Chart", "Chart with totals", "Chart with checks", "Chart with values"].forEach((text, at) => {
    const done = activateVersion(app.folder, chart, saveVersion(app.folder.db, testTool(text)), at);
    if (!done.ok) throw new Error(done.message);
  });
  addToChat(app.folder, chart, [
    { from: "person", text: "let me hide a country from the chart" },
    {
      from: "tessera",
      text: "Done. Each country under the chart has a check: untick it to hide its bar.",
      version: 3,
    },
    { from: "person", text: "show each country's value above its bar" },
    {
      from: "tessera",
      text: "Done. Each bar now shows its value above it, in billions of US dollars.",
      version: 4,
    },
  ]);
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const state of STATES.filter((s) => !wanted.length || wanted.includes(s.id))) {
      try {
        const url = { empty, notReady, working, settings, trash: trashed, library, samples: app }[
          state.app ?? "samples"
        ].url;
        await shoot(browser, state, url);
      } catch (error) {
        failed = true;
        console.error(`${state.id}: couldn't reach this state: ${String(error).split("\n")[0]}`);
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  for (const stop of unanswered) stop();
  await Promise.all([
    app.close(),
    empty.close(),
    notReady.close(),
    working.close(),
    settings.close(),
    trashed.close(),
    library.close(),
  ]);
}
// Everything is closed; a timer the cancelled request left would otherwise keep the run open.
process.exit(failed ? 1 : 0);
