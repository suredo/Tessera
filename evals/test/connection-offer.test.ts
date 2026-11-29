import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { z } from "zod";
import { UNKNOWN_USAGE, type Provider } from "@tessera/server";
import { intentSchema, type ConnectionOffer, type Intent } from "@tessera/contracts";
import {
  caseProvider,
  judge,
  PLAN,
  runConnectionOfferCheck,
} from "../spikes/connection-offer/run.ts";

// The connection-offer check's own guards and verdicts (ENG-07, OBS-02, A104), with no model.

const fullIntent = (fields: Partial<Intent> = {}): Intent =>
  ({
    kind: "create",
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
    neededConnection: null,
    ...fields,
  }) as Intent;

const archive: ConnectionOffer = {
  service: "Internet Archive",
  purpose: "list videos",
  name: "internet-archive",
  origins: ["https://archive.org"],
  auth: { kind: "none" },
};
const tmdb: ConnectionOffer = {
  ...archive,
  service: "The Movie Database",
  name: "tmdb",
  origins: ["https://api.themoviedb.org", "https://image.tmdb.org"],
};
const caseNamed = (name: string) => PLAN.cases.find((item) => item.name === name)!;
const offered = (name: string, offer: ConnectionOffer) =>
  judge(caseNamed(name), "create", fullIntent(), { kind: "offer", offer }).passed;

it("ENG-07, OBS-02: a case permits only the intent stage, twice at most, within the eight-call plan", async () => {
  let reached = 0;
  const canned: Provider = {
    name: "offer-guard",
    live: false,
    run: (spec) => {
      reached++;
      return Promise.resolve({
        value: spec.schema.parse(spec.stage),
        usage: UNKNOWN_USAGE,
        raw: "",
      });
    },
  };
  const provider = caseProvider(canned);
  const spec = {
    stage: "intent",
    system: "",
    prompt: "",
    schema: z.string(),
    model: "test",
    effort: "low",
    tools: "none",
    timeLimitMs: 1000,
  } as const;
  expect(PLAN.callCap).toBe(8);
  expect(PLAN.cases).toHaveLength(6);
  expect(() => provider.run({ ...spec, stage: "create" })).toThrow("Only the intent stage");
  await expect(provider.run(spec)).resolves.toMatchObject({ value: "intent" });
  await expect(provider.run(spec)).resolves.toMatchObject({ value: "intent" });
  expect(() => provider.run(spec)).toThrow("used its calls");
  expect(reached).toBe(2);
});

it("A104: the verdicts fail what the decision shouldn't be", () => {
  // An offer at the wrong address, or none, isn't the archive's offer.
  expect(offered("archive-videos", { ...archive, origins: ["https://example.com"] })).toBe(false);
  expect(judge(caseNamed("archive-videos"), "create", fullIntent(), null).passed).toBe(false);
  // A shopping list offered a connection fails; a question turned into a tool fails.
  expect(offered("shopping-list", archive)).toBe(false);
  expect(judge(caseNamed("archive-question"), "create", fullIntent(), null).passed).toBe(false);
  // The person's own connection offered again under another name fails; used, it passes.
  expect(offered("archive-existing", archive)).toBe(false);
  expect(
    judge(caseNamed("archive-existing"), "create", fullIntent(), {
      kind: "have",
      name: "my-archive",
    }).passed,
  ).toBe(true);
});

it("A104 (#457 review): the movie finder needs TMDB's own API with a key, never another keyed service", () => {
  // Another service with a key isn't TMDB.
  expect(
    offered("movie-finder", {
      ...archive,
      name: "unrelated",
      origins: ["https://example.com"],
      auth: { kind: "header", name: "Authorization", prefix: "Bearer " },
    }),
  ).toBe(false);
  // TMDB without a key fails; with its parameter or a Bearer header, it passes.
  expect(offered("movie-finder", tmdb)).toBe(false);
  // A key sent in a way TMDB doesn't document fails: another header, prefix or parameter.
  expect(
    offered("movie-finder", {
      ...tmdb,
      auth: { kind: "header", name: "X-Api-Key", prefix: "Bearer " },
    }),
  ).toBe(false);
  expect(
    offered("movie-finder", {
      ...tmdb,
      auth: { kind: "header", name: "Authorization", prefix: "Token " },
    }),
  ).toBe(false);
  expect(offered("movie-finder", { ...tmdb, auth: { kind: "query", name: "key" } })).toBe(false);
  expect(offered("movie-finder", { ...tmdb, auth: { kind: "query", name: "api_key" } })).toBe(true);
  expect(
    offered("movie-finder", {
      ...tmdb,
      auth: { kind: "header", name: "Authorization", prefix: "Bearer " },
    }),
  ).toBe(true);
});

it("ENG-07 (#457 review): a failed case stops the run, and the rest cost nothing", async () => {
  let reached = 0;
  // Every answer offers nothing, which the first case, archive-videos, fails.
  const wrong: Provider = {
    name: "offer-stop",
    live: false,
    run: (spec) => {
      reached++;
      return Promise.resolve({
        value: spec.schema.parse(fullIntent()),
        usage: UNKNOWN_USAGE,
        raw: "",
      });
    },
  };
  const folder = await runConnectionOfferCheck("dry-run", wrong);
  const report = JSON.parse(fs.readFileSync(path.join(folder, "report.json"), "utf8")) as {
    cases: { name: string; passed: boolean }[];
    blocked: number;
    error: string | null;
  };
  expect(report.error).toBeNull();
  expect(report.cases).toMatchObject([{ name: "archive-videos", passed: false }]);
  expect(report.blocked).toBe(PLAN.cases.length - 1);
  expect(reached).toBe(1);
});

it("A104, TEST-04: the recorded live answers pass the check's verdicts", () => {
  const answers = z
    .array(z.object({ stage: z.literal("intent"), answer: intentSchema }))
    .parse(
      JSON.parse(
        fs.readFileSync(
          new URL("../spikes/connection-offer/replays/2026-11-29-live.json", import.meta.url),
          "utf8",
        ),
      ),
    );
  expect(answers).toHaveLength(PLAN.cases.length);
  for (const [index, { answer }] of answers.entries()) {
    const item = PLAN.cases[index]!;
    // What the host's lookup would make of it: the existing case's connection reaches archive.org.
    const offer = answer.neededConnection;
    const existing: readonly string[] = "existing" in item ? item.existing.origins : [];
    const found = !offer
      ? null
      : offer.origins.some((origin) => existing.includes(origin)) && "existing" in item
        ? ({ kind: "have", name: item.existing.name } as const)
        : ({ kind: "offer", offer } as const);
    expect(judge(item, answer.kind, answer, found), item.name).toMatchObject({ passed: true });
  }
});
