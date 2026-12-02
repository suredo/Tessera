import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { z } from "zod";
import { intentSchema } from "@tessera/contracts";
import { toolCsp } from "../../packages/runtime/src/csp.ts";
import { neededConnection } from "../../packages/server/src/generation/tool-connections.ts";
import { openDataFolder } from "../../packages/server/src/storage/index.ts";
import { offersFiles, PLAN } from "../spikes/media-player/run.ts";

// The NASA video player check's recorded live offers (ENG-07, ENG-13, L-108), with no model: the
// four connections the real intent stage offered on 2026-12-02, and what each meant for playing.

const clean: (() => void)[] = [];
afterEach(() => {
  for (const close of clean.splice(0).reverse()) close();
});

const recorded = () =>
  z
    .array(z.object({ stage: z.literal("intent"), answer: intentSchema }))
    .parse(
      JSON.parse(
        fs.readFileSync(
          new URL("../spikes/media-player/replays/2026-12-02-live.json", import.meta.url),
          "utf8",
        ),
      ),
    );

it("L-108, TEST-04: of the four live offers, the host offers each as given, and one leaves out NASA's files address", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tessera-media-player-"));
  const store = await openDataFolder(dir);
  clean.push(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const answers = recorded();
  expect(answers).toHaveLength(4);
  const found = answers.map(({ answer }) => neededConnection(store, answer));
  // The person had no connection yet, so each is an offer, its addresses as the model gave them.
  for (const [index, result] of found.entries()) {
    expect(result, `offer ${index + 1}`).toMatchObject({
      kind: "offer",
      offer: { origins: answers[index]!.answer.neededConnection!.origins },
    });
  }
  // The check's own verdict: three name where NASA serves its files; the third doesn't.
  expect(answers.map(({ answer }) => offersFiles(answer.neededConnection!.origins))).toEqual([
    true,
    true,
    false,
    true,
  ]);
});

it("L-108, A109: a tool on the offer without the files address can't play NASA's files; one on a full offer can", () => {
  const [full, apiOnly] = [recorded()[0]!, recorded()[2]!].map(
    ({ answer }) => answer.neededConnection!.origins,
  );
  const media = (origins: readonly string[]) =>
    toolCsp(origins)
      .split("; ")
      .find((directive) => directive.startsWith("media-src "))!
      .split(" ");
  expect(media(apiOnly!)).not.toContain(PLAN.filesOrigin);
  expect(media(full!)).toContain(PLAN.filesOrigin);
});
