// Docs: docs/code/evals/media-player.md
// LIVE only with --live --approved-cap 10. The owner approved 10 calls on 2026-12-02 for this run,
// after the intent prompt's fix (#477) and Tessera's offer of a blocked address (A110, #479). The
// first runs, with their own budget, are in evals/reports/2026-12-02-media-player.md.
// Does a request for a NASA video player now make a tool that plays a NASA video (A109, #472)?
// The whole path in Chrome: the request, the connection Tessera offers (with NASA's file address),
// adding it, the tool made through the real pipeline and staging, and a video playing in it.
//   node evals/spikes/media-player/run.ts --dry-run                (canned answers, no cost)
//   node evals/spikes/media-player/run.ts --live --approved-cap 10  (the real CLI)
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Frame, type Page } from "@playwright/test";
import type { ConnectionOffer, Creation, Intent } from "@tessera/contracts";
import type { Provider } from "@tessera/server";
import { listConnections } from "../../../packages/server/src/connections/index.ts";
import { createScriptedProvider } from "../../../packages/server/src/providers/index.ts";
import { en } from "../../../packages/web/src/i18n/en.ts";
import { launch } from "../../../packages/server/src/launcher/index.ts";
import type { DataFolder } from "../../../packages/server/src/storage/index.ts";

/** The built web app (`pnpm build` first). */
const WEB_ROOT = path.join(import.meta.dirname, "..", "..", "..", "packages", "web", "dist");

/**
 * Tessera on a data folder of the run's own (ENG-19), its requests carried out by `provider`.
 * Setup reads as ready without starting a program or probing a model, so only the request's own
 * calls go through the harness. Checks written from the request are off, as in the browser tests,
 * since the dry run has no answers for them: a limit this run's report names.
 */
async function startTessera(
  provider: Provider,
  dataDir: string,
): Promise<{ url: string; folder: DataFolder; close(): Promise<void> }> {
  const launched = await launch({
    dataDir,
    port: 0,
    webRoot: WEB_ROOT,
    openBrowser: () => Promise.resolve(),
    setup: {
      findClaude: () => Promise.resolve({ ok: true, executable: "claude", version: "ready" }),
      findCodex: () =>
        Promise.resolve({
          ok: false as const,
          problem: "missing" as const,
          message: "Not used here.",
        }),
      probeProvider: () => {
        throw new Error("This run probes nothing.");
      },
    },
    provider,
    acceptanceChecks: false,
  });
  if (launched.status !== "started") throw new Error("Tessera didn't start.");
  return { url: launched.url, folder: launched.dataFolder, close: () => launched.stop() };
}
import { startHarness, type RunMode } from "../../src/index.ts";
import { liveClaudeProvider, runFolder, runModeFrom } from "../cli-contract/claude-cli.ts";

/** The approved run (ENG-07): two attempts at most, within ten calls in all. */
export const PLAN = {
  callCap: 10,
  attempts: 2,
  request: "A video player with NASA launch videos",
  /** Where NASA's library serves its files, which the offer must name (A109). */
  filesOrigin: "https://images-assets.nasa.gov",
  /** How long a request may take, and a video to start, before the attempt counts as failed. */
  requestMs: 12 * 60_000,
  playMs: 90_000,
} as const;

/** Whether an offer's addresses include where NASA serves its files, which playing needs (A109). */
export const offersFiles = (origins: readonly string[]): boolean =>
  origins.includes(PLAN.filesOrigin);

// The dry run's canned answers: the offer, the request asked again, and a small player.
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
const offer: ConnectionOffer = {
  service: "the NASA Image and Video Library",
  purpose: "search NASA launch videos and play them",
  name: "nasa",
  // Only the API's, as the live offer that missed the files address (L-108): the rehearsal then
  // meets Tessera's offer of the address the player is blocked from (A110).
  origins: ["https://images-api.nasa.gov"],
  auth: { kind: "none" },
};
const sample = (body: unknown) => ({
  statusCode: 200,
  contentType: "application/json",
  body: JSON.stringify(body),
});
const player: Creation = {
  outcome: "tool",
  name: "NASA launch videos",
  summary: "Lists NASA launch videos and plays the one you pick.",
  code: {
    html: '<h1>NASA launch videos</h1><ul id="list"></ul><video id="player" controls></video><p id="status" role="status"></p>',
    css: "video { width: 100%; }",
    js: [
      'const list = document.getElementById("list");',
      'const video = document.getElementById("player");',
      'const status = document.getElementById("status");',
      "function play(id) {",
      '  video.src = "https://images-assets.nasa.gov/video/" + id + "/" + id + "~orig.mp4";',
      "}",
      "async function load() {",
      '  const answer = await tessera.call("connection.request", { connection: "nasa", method: "GET", path: "/search?q=launch&media_type=video" });',
      "  for (const item of JSON.parse(answer.body).collection.items.slice(0, 5)) {",
      '    const button = document.createElement("button");',
      '    button.type = "button";',
      "    button.textContent = item.data[0].title;",
      '    button.addEventListener("click", () => play(item.data[0].nasa_id));',
      '    const row = document.createElement("li");',
      "    row.append(button);",
      "    list.append(row);",
      "  }",
      "}",
      "load();",
    ].join("\n"),
  },
  data: { schema: { type: "object" }, reusableDefaults: {}, initialState: {} },
  capabilities: ["connection"],
  connections: {
    nasa: {
      samples: {
        "/search": sample({
          collection: {
            items: [
              {
                href: "https://images-assets.nasa.gov/video/launch-1/collection.json",
                data: [{ title: "A launch", nasa_id: "launch-1" }],
              },
            ],
          },
        }),
      },
    },
  },
  uiMode: "standard",
};
const cannedReplies = [
  { kind: "value", stage: "intent", value: intent({ kind: "create", neededConnection: offer }) },
  { kind: "value", stage: "intent", value: intent({ kind: "create", connections: ["nasa"] }) },
  { kind: "value", stage: "create", value: player },
] as const;

/** The tool's own document, inside the runtime's wrapper and page frames. */
const toolFrame = (page: Page): Frame | undefined =>
  page.frames().find((frame) => frame.url().includes("/runtime/tool"));

type Attempt = {
  offered: boolean;
  offerOrigins: string[];
  filesOriginOffered: boolean;
  toolMade: boolean;
  /** Whether Tessera offered to add the address the player was blocked from, and it was added (A110). */
  addressAdded: boolean;
  videoSource: string | null;
  played: boolean;
  playedSeconds: number;
  calls: number;
  note: string;
};

/** One attempt on a Tessera of its own: ask, add the offered connection, and play a video. */
async function attempt(provider: Provider, folder: string, index: number): Promise<Attempt> {
  const result: Attempt = {
    offered: false,
    offerOrigins: [],
    filesOriginOffered: false,
    toolMade: false,
    addressAdded: false,
    videoSource: null,
    played: false,
    playedSeconds: 0,
    calls: 0,
    note: "",
  };
  const app = await startTessera(provider, path.join(folder, `tessera-${index}`));
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  const shot = (page: Page, name: string) =>
    page
      .screenshot({ path: path.join(folder, `attempt-${index}-${name}.png`) })
      .catch(() => undefined);
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(app.url);
    // A request runs while Stop holds Send's place (A108): it has started once Stop shows, and
    // ended once Stop is gone. Waiting on Send alone would see it before the request starts.
    const stop = page.getByRole("button", { name: en["request.cancel"] });
    const whileRunning = async (start: () => Promise<void>) => {
      await start();
      await stop.waitFor({ state: "visible", timeout: 30_000 });
      await stop.waitFor({ state: "hidden", timeout: PLAN.requestMs });
    };
    await page.getByRole("textbox", { name: en["request.label"] }).fill(PLAN.request);
    await whileRunning(() => page.getByRole("button", { name: en["request.send"] }).click());
    const add = page.getByRole("button", { name: en["connectionOffer.add"] });
    await shot(page, "offer");
    if (!(await add.isVisible())) {
      result.note = "No connection was offered.";
      return result;
    }
    result.offered = true;
    // Added, then the request is asked again.
    await whileRunning(() => add.click());
    const connection = listConnections(app.folder)[0];
    result.offerOrigins = [...(connection?.origins ?? [])];
    result.filesOriginOffered = offersFiles(result.offerOrigins);
    // The tool opens once the request has ended: given a little while to show.
    let frame: Frame | undefined;
    for (let waited = 0; waited < 30 && !frame; waited++) {
      frame = toolFrame(page);
      if (!frame) await page.waitForTimeout(1000);
    }
    await shot(page, "tool");
    if (!frame) {
      result.note = "No tool was made.";
      return result;
    }
    result.toolMade = true;
    // A video playing: one already given a source, or the first item's, picked as a person would.
    const deadline = Date.now() + PLAN.playMs;
    let clicked = 0;
    const addAddress = page.getByRole("button", { name: en["mediaOffer.add"] });
    while (Date.now() < deadline) {
      // Tessera offers the address the player was blocked from (A110): added as a person would,
      // then the tool starts again, in a frame of its own.
      if (!result.addressAdded && (await addAddress.isVisible().catch(() => false))) {
        await shot(page, "address-offer");
        await addAddress.click();
        result.addressAdded = true;
        await page.waitForTimeout(3000);
        frame = toolFrame(page) ?? frame;
        clicked = 0;
        continue;
      }
      // Run in the tool's page, as text: the evals have no browser types.
      const state = await frame
        .evaluate<{ source: string; time: number } | null>(
          `(async () => {
            const video = [...document.querySelectorAll("video")].find((v) => v.currentSrc || v.src);
            if (!video) return null;
            video.muted = true;
            await video.play().catch(() => undefined);
            return { source: video.currentSrc || video.src, time: video.currentTime };
          })()`,
        )
        .catch(() => null);
      if (state) {
        result.videoSource = state.source;
        result.playedSeconds = state.time;
        if (state.time > 0.5) {
          result.played = true;
          break;
        }
      } else if (clicked < 3) {
        // Pick a video the way a person would: the first button or link the tool offers.
        const pick = frame.locator("button, a, [role=button], li").nth(clicked);
        clicked += 1;
        await pick.click({ timeout: 5000 }).catch(() => undefined);
      }
      await page.waitForTimeout(3000);
    }
    await shot(page, "played");
    if (!result.played)
      result.note = result.videoSource
        ? "A video had a source but didn't play."
        : "No video got a source.";
    return result;
  } finally {
    await browser.close();
    await app.close();
  }
}

export async function runMediaPlayerCheck(mode: RunMode): Promise<string> {
  const folder = runFolder("media-player", mode);
  fs.mkdirSync(folder, { recursive: true });
  let provider: Provider;
  let cliVersion: string | null = null;
  if (mode === "live") {
    const live = await liveClaudeProvider();
    provider = live.provider;
    cliVersion = live.cliVersion;
  } else {
    // Canned answers that take a few seconds, as a model's do, so the rehearsal meets the same
    // waits as the live run.
    const canned = createScriptedProvider({
      name: "canned:media-player",
      replies: [...cannedReplies],
    });
    provider = {
      ...canned,
      run: async (spec) => {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        return canned.run(spec);
      },
    };
  }
  const harness = startHarness({
    provider,
    mode,
    callCap: PLAN.callCap,
    dataFolder: path.join(folder, "harness"),
  });
  const attempts: Attempt[] = [];
  let error: string | null = null;
  try {
    for (let index = 1; index <= PLAN.attempts; index++) {
      // The dry run has canned answers for one attempt only.
      if (mode === "dry-run" && index > 1) break;
      const before = harness.callsUsed();
      const result = await attempt(harness.provider, folder, index);
      result.calls = harness.callsUsed() - before;
      attempts.push(result);
      // Stop at the first player that plays, or when the step fails twice (ENG-07).
      if (result.played) break;
    }
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  } finally {
    fs.writeFileSync(
      path.join(folder, "report.json"),
      `${JSON.stringify({ mode, cliVersion, plan: PLAN, attempts, error, ledger: harness.finish() }, null, 2)}\n`,
    );
  }
  return folder;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const mode = runModeFrom(process.argv.slice(2), PLAN.callCap);
  const folder = await runMediaPlayerCheck(mode);
  console.log(folder);
  const report = fs.readFileSync(path.join(folder, "report.json"), "utf8");
  console.log(report);
  const parsed = JSON.parse(report) as { attempts: Attempt[]; error: string | null };
  if (parsed.error || !parsed.attempts.some((a) => a.played)) process.exitCode = 1;
}
