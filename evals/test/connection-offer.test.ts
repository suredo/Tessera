import { expect, it } from "vitest";
import { z } from "zod";
import { UNKNOWN_USAGE, type Provider } from "@tessera/server";
import type { Intent } from "@tessera/contracts";
import { caseProvider, judge, PLAN } from "../spikes/connection-offer/run.ts";

// The connection-offer check's own guards and verdicts (ENG-07, OBS-02, A104), with no model.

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

const intent = (fields: Partial<Intent>): Intent =>
  ({ kind: "create", connections: [], neededConnection: null, ...fields }) as Intent;
const archive = {
  service: "Internet Archive",
  purpose: "list videos",
  name: "internet-archive",
  origins: ["https://archive.org"],
  auth: { kind: "none" as const },
};
const caseNamed = (name: string) => PLAN.cases.find((item) => item.name === name)!;

it("A104: the verdicts fail what the decision shouldn't be", () => {
  // An offer at the wrong address, or one needing a key, isn't the archive's offer.
  expect(
    judge(caseNamed("archive-videos"), "create", intent({}), {
      kind: "offer",
      offer: { ...archive, origins: ["https://example.com"] },
    }).passed,
  ).toBe(false);
  expect(judge(caseNamed("archive-videos"), "create", intent({}), null).passed).toBe(false);
  // A service that needs a key, offered as needing none, fails.
  expect(
    judge(caseNamed("movie-finder"), "create", intent({}), { kind: "offer", offer: archive })
      .passed,
  ).toBe(false);
  // A shopping list offered a connection fails; a question turned into a tool fails.
  expect(
    judge(caseNamed("shopping-list"), "create", intent({}), { kind: "offer", offer: archive })
      .passed,
  ).toBe(false);
  expect(judge(caseNamed("archive-question"), "create", intent({}), null).passed).toBe(false);
  // The person's own connection offered again under another name fails; used, it passes.
  expect(
    judge(caseNamed("archive-existing"), "create", intent({}), { kind: "offer", offer: archive })
      .passed,
  ).toBe(false);
  expect(
    judge(caseNamed("archive-existing"), "create", intent({}), { kind: "have", name: "my-archive" })
      .passed,
  ).toBe(true);
});
