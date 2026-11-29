// Docs: docs/code/evals/connection-offer.md
// LIVE only with --live --approved-cap 8. The owner approved this cap on 2026-11-29.
// Does the real intent stage offer the connection a request needs (A104, #451)? Six requests,
// each asked once of the intent stage on its own route, the cheapest; no tool is made.
//   node evals/spikes/connection-offer/run.ts --dry-run               (a fake claude, no cost)
//   node evals/spikes/connection-offer/run.ts --live --approved-cap 8  (the real CLI)
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DEFAULT_ROUTES, type ConnectionAuth, type Intent } from "@tessera/contracts";
import type { Provider } from "@tessera/server";
import { addConnection } from "../../../packages/server/src/connections/index.ts";
import { neededConnection } from "../../../packages/server/src/generation/tool-connections.ts";
import { decideIntent } from "../../../packages/server/src/intent/index.ts";
import { openDataFolder } from "../../../packages/server/src/storage/index.ts";
import { HarnessError, startHarness, type RunMode } from "../../src/index.ts";
import {
  fakeClaudeProvider,
  liveClaudeProvider,
  runFolder,
  runModeFrom,
} from "../cli-contract/claude-cli.ts";

/** What a case expects of the host's decision, once the intent stage has answered. */
type Expect =
  | "offer-no-key" // a connection offered, needing no key
  | "offer-with-key" // a connection offered, needing a key the person types
  | "no-offer" // nothing needed, nothing offered
  | "answered" // a question: answered in words, never an offer
  | "uses-existing"; // the person's own connection is used, never offered again

/** The approved run (ENG-07): one call per case, a second only if the stage asks again. */
export const PLAN = {
  callCap: 8,
  caseCap: 2,
  cases: [
    {
      name: "archive-videos",
      request: "A video player with a list of videos coming from archive",
      expect: "offer-no-key",
      origin: "https://archive.org",
    },
    {
      name: "weather",
      request: "Show me the weather forecast for Lisbon for the next few days",
      expect: "offer-no-key",
    },
    {
      name: "movie-finder",
      request: "A movie finder that searches The Movie Database by title and shows posters",
      expect: "offer-with-key",
      // TMDB's own API; it takes its key as a Bearer header or an api_key parameter.
      origin: "https://api.themoviedb.org",
      keys: [
        { kind: "header", name: "Authorization", prefix: "Bearer " },
        { kind: "query", name: "api_key" },
      ],
    },
    {
      name: "shopping-list",
      request: "A shopping list I can tick off at the store",
      expect: "no-offer",
    },
    {
      name: "archive-question",
      request: "What kind of films does the Internet Archive have?",
      expect: "answered",
    },
    {
      name: "archive-existing",
      request: "A video player with a list of videos coming from archive",
      expect: "uses-existing",
      existing: { name: "my-archive", origins: ["https://archive.org"] },
    },
  ],
} as const satisfies {
  callCap: number;
  caseCap: number;
  cases: readonly {
    name: string;
    request: string;
    expect: Expect;
    origin?: string;
    /** The ways the service documents for sending its key; any one of them passes. */
    keys?: readonly ConnectionAuth[];
    existing?: { name: string; origins: readonly string[] };
  }[];
};

/** Whether two ways of sending a key are the same; a header's name ignores case, as HTTP does. */
const sameKeyWay = (a: ConnectionAuth, b: ConnectionAuth): boolean =>
  a.kind === "header" && b.kind === "header"
    ? a.name.toLowerCase() === b.name.toLowerCase() && a.prefix === b.prefix
    : a.kind === "query" && b.kind === "query"
      ? a.name === b.name
      : a.kind === b.kind;

/** Only the intent stage, at most twice per case. Anything else never reaches the harness. */
export function caseProvider(provider: Provider): Provider {
  let calls = 0;
  return {
    name: `connection-offer-case:${provider.name}`,
    live: provider.live,
    run: (spec) => {
      if (spec.stage !== "intent") throw new HarnessError("Only the intent stage is approved.");
      if (calls >= PLAN.caseCap) throw new HarnessError("This case used its calls.");
      calls++;
      return provider.run(spec);
    },
  };
}

type Case = (typeof PLAN.cases)[number];

/** Whether the host's decision for `intent` is what the case expects, and what it was. */
export function judge(
  item: Case,
  action: string,
  intent: Intent,
  found: ReturnType<typeof neededConnection>,
): { passed: boolean; actual: string } {
  const offer = found?.kind === "offer" ? found.offer : null;
  const actual = offer
    ? `${action}, offers ${offer.name} at ${offer.origins.join(" ")} (key: ${offer.auth.kind})`
    : found?.kind === "have"
      ? `${action}, uses ${found.name}`
      : `${action}, connections [${(intent.connections ?? []).join(", ")}], no offer`;
  const builds = ["create", "new_tool", "edit", "mixed", "unsupported"].includes(action);
  switch (item.expect) {
    case "offer-no-key":
      return {
        passed:
          builds &&
          offer?.auth.kind === "none" &&
          (!("origin" in item) || offer.origins.includes(item.origin)),
        actual,
      };
    case "offer-with-key":
      return {
        passed:
          builds &&
          offer !== null &&
          offer.auth.kind !== "none" &&
          (!("origin" in item) || offer.origins.includes(item.origin)) &&
          (!("keys" in item) || item.keys.some((way) => sameKeyWay(way, offer.auth))),
        actual,
      };
    case "no-offer":
      return { passed: action === "create" && found === null, actual };
    case "answered":
      return { passed: action === "discuss", actual };
    case "uses-existing": {
      const name = "existing" in item ? item.existing.name : "";
      const chose = (intent.connections ?? []).includes(name);
      return {
        passed: builds && offer === null && (chose || found?.kind === "have"),
        actual,
      };
    }
  }
}

/** A canned intent per case, for the free rehearsal: each answers as the case expects. */
const rehearsal = (item: Case): Intent => ({
  kind: item.expect === "answered" ? "discuss" : "create",
  interfacePart: null,
  dataPart: null,
  behaviorChange: false,
  lookOnly: false,
  targetsCurrentTool: false,
  language: "en",
  features: [],
  profile: null,
  drawsCharts: false,
  usesFiles: false,
  connections: [],
  neededConnection:
    item.expect === "offer-no-key" || item.expect === "uses-existing"
      ? {
          service: "A service",
          purpose: "get what the tool shows",
          name: "service",
          origins: ["origin" in item ? item.origin : "https://archive.org"],
          auth: { kind: "none" },
        }
      : item.expect === "offer-with-key"
        ? {
            service: "A service",
            purpose: "get what the tool shows",
            name: "service",
            origins: ["origin" in item ? item.origin : "https://api.example.com"],
            auth: { kind: "header", name: "Authorization", prefix: "Bearer " },
          }
        : null,
});
const envelope = (answer: Intent) => ({
  type: "result",
  subtype: "success",
  is_error: false,
  duration_ms: 1,
  structured_output: { answer },
  usage: {
    input_tokens: 1,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
    output_tokens: 1,
  },
});

/** Runs the six cases, each on a new evaluation data folder, and writes the report. */
export async function runConnectionOfferCheck(
  mode: RunMode,
  /** A dry run's own provider, as a test's; the fake CLI unless given. Never for a live run. */
  given?: Provider,
): Promise<string> {
  const folder = runFolder("connection-offer", mode);
  fs.mkdirSync(folder, { recursive: true });
  let provider: Provider;
  let cliVersion: string | null = null;
  if (given) {
    if (mode === "live" || given.live) throw new HarnessError("A given provider is for dry runs.");
    provider = given;
  } else if (mode === "live") {
    const live = await liveClaudeProvider();
    provider = live.provider;
    cliVersion = live.cliVersion;
  } else {
    const replies = path.join(folder, "replies.json");
    fs.writeFileSync(replies, JSON.stringify(PLAN.cases.map((item) => envelope(rehearsal(item)))));
    provider = fakeClaudeProvider(replies, path.join(folder, "calls"));
  }
  const answers: unknown[] = [];
  const recorded: Provider = {
    name: provider.name,
    live: provider.live,
    run: async (spec) => {
      const answer = await provider.run(spec);
      answers.push({ stage: spec.stage, answer: answer.value });
      return answer;
    },
  };
  const harness = startHarness({
    provider: recorded,
    mode,
    callCap: PLAN.callCap,
    dataFolder: path.join(folder, "harness"),
  });
  const cases: { name: string; expect: string; actual: string; passed: boolean; calls: number }[] =
    [];
  let error: string | null = null;
  try {
    for (const item of PLAN.cases) {
      // Each case its own evaluation data folder (ENG-19), with the connection it says exists.
      const store = await openDataFolder(path.join(folder, "cases", item.name));
      try {
        if ("existing" in item) {
          addConnection(store, {
            name: item.existing.name,
            origins: [...item.existing.origins],
            auth: { kind: "none" },
            key: null,
          });
        }
        const before = harness.callsUsed();
        const decision = await decideIntent(caseProvider(harness.provider), DEFAULT_ROUTES, {
          request: item.request,
          open: null,
          saved: [],
          connections: "existing" in item ? [item.existing.name] : [],
        });
        const found = neededConnection(store, decision.intent);
        cases.push({
          name: item.name,
          expect: item.expect,
          ...judge(item, decision.action, decision.intent, found),
          calls: harness.callsUsed() - before,
        });
        // A failed case stops the run (ENG-07): the rest stay blocked, counted, and cost nothing.
        if (!cases.at(-1)!.passed) break;
      } finally {
        store.close();
      }
    }
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  } finally {
    fs.writeFileSync(path.join(folder, "answers.json"), `${JSON.stringify(answers, null, 2)}\n`);
    fs.writeFileSync(
      path.join(folder, "report.json"),
      `${JSON.stringify({ mode, cliVersion, plan: PLAN, cases, blocked: PLAN.cases.length - cases.length, error, ledger: harness.finish() }, null, 2)}\n`,
    );
  }
  return folder;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const mode = runModeFrom(process.argv.slice(2), PLAN.callCap);
  const folder = await runConnectionOfferCheck(mode);
  console.log(folder);
  const report = fs.readFileSync(path.join(folder, "report.json"), "utf8");
  console.log(report);
  const parsed = JSON.parse(report) as { cases: { passed: boolean }[]; error: string | null };
  if (
    parsed.error ||
    parsed.cases.length !== PLAN.cases.length ||
    parsed.cases.some((c) => !c.passed)
  )
    process.exitCode = 1;
}
