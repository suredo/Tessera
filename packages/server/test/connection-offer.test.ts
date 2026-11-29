import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_ROUTES,
  intentSchema,
  type ConnectionOffer,
  type Intent,
} from "@tessera/contracts";
import { afterAll, describe, expect, it } from "vitest";
import { addConnection, listConnections } from "../src/connections/index.ts";
import { generate } from "../src/generation/index.ts";
import { createScriptedProvider, type Provider, type StageSpec } from "../src/providers/index.ts";
import { openDataFolder, type DataFolder } from "../src/storage/index.ts";
import { listWorkspaces } from "../src/workspaces/index.ts";

// A request that needs a service none of the person's connections reaches (A104, #451): the
// intent stage names the connection it needs, and the host offers it instead of building, so
// nothing is made or added until the person agrees. Through the pipeline with scripted answers;
// no model is called. Every data folder is a new temporary one (ENG-19).

const temps: string[] = [];
afterAll(() => temps.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

async function folder(): Promise<DataFolder> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tessera-connection-offer-"));
  temps.push(dir);
  return openDataFolder(dir);
}

const ARCHIVE: ConnectionOffer = {
  service: "the Internet Archive",
  purpose: "list videos from the archive",
  name: "archive",
  origins: ["https://archive.org"],
  auth: { kind: "none" },
};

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

/** A scripted provider giving these answers by stage, and every call it got. */
function scripted(...replies: { stage: string; value: unknown }[]) {
  const script = createScriptedProvider({
    name: "connection-offer",
    replies: replies.map((r) => ({ kind: "value", ...r })) as never,
  });
  const calls: StageSpec<unknown>[] = [];
  const provider: Provider = {
    ...script,
    run: (spec) => {
      calls.push(spec);
      return script.run(spec);
    },
  };
  return { provider, calls };
}

describe("a request needing a connection the person hasn't added (A104)", () => {
  it("A104: the intent's needed connection is offered, and nothing is made or added", async () => {
    const store = await folder();
    const { provider, calls } = scripted({
      stage: "intent",
      value: intent({ kind: "create", neededConnection: ARCHIVE }),
    });
    const reply = await generate(store, provider, DEFAULT_ROUTES, {
      request: "A video player with a list of videos coming from archive",
    });
    expect(reply).toEqual({ kind: "connection_offer", offer: ARCHIVE });
    // Only the intent stage was asked; no tool, workspace or connection exists.
    expect(calls.map((call) => call.stage)).toEqual(["intent"]);
    expect(listWorkspaces(store)).toEqual([]);
    expect(listConnections(store)).toEqual([]);
    store.close();
  });

  it("A104: a request the intent found impossible without the service gets the offer too", async () => {
    const store = await folder();
    const { provider } = scripted({
      stage: "intent",
      value: intent({ kind: "unsupported", neededConnection: ARCHIVE }),
    });
    const reply = await generate(store, provider, DEFAULT_ROUTES, { request: "Archive videos" });
    expect(reply).toEqual({ kind: "connection_offer", offer: ARCHIVE });
    store.close();
  });

  it("A104: a connection the person has that reaches the address is used under its own name, and the tool is made", async () => {
    const store = await folder();
    addConnection(store, {
      name: "my-archive",
      origins: ["https://archive.org"],
      auth: { kind: "none" },
      key: null,
    });
    const sample = { statusCode: 200, contentType: "application/json", body: '{"response":{}}' };
    const { provider, calls } = scripted(
      // The intent stage knows connections by name only, so it found none and offered one.
      { stage: "intent", value: intent({ kind: "unsupported", neededConnection: ARCHIVE }) },
      {
        stage: "create",
        value: {
          outcome: "tool",
          name: "Archive videos",
          summary: "Lists videos from the archive.",
          code: {
            html: '<p id="text">Videos</p>',
            css: "",
            js:
              'tessera.call("connection.request", { connection: "my-archive", method: "GET", path: "/search" })' +
              '.then((a) => { document.getElementById("text").textContent = String(a.statusCode); });',
          },
          data: { schema: { type: "object" }, reusableDefaults: {}, initialState: {} },
          capabilities: ["connection"],
          connections: { "my-archive": { samples: { "/search": sample } } },
          uiMode: "standard",
        },
      },
    );
    const reply = await generate(store, provider, DEFAULT_ROUTES, { request: "Archive videos" });
    // Never offered again, and never refused: the request is built with the person's own one.
    expect(reply).toMatchObject({ kind: "candidate", capabilities: ["connection"] });
    if (reply.kind !== "candidate") return;
    expect(Object.keys(reply.connections)).toEqual(["my-archive"]);
    // Creation was told the connection by its own name and address.
    expect(calls[1]!.prompt).toContain('[{"name":"my-archive","origins":["https://archive.org"]}]');
    expect(listConnections(store).map((each) => each.name)).toEqual(["my-archive"]);
    store.close();
  });

  it("A104: a question about a service is answered, never turned into an offer", async () => {
    const store = await folder();
    const { provider } = scripted(
      { stage: "intent", value: intent({ kind: "discuss", neededConnection: ARCHIVE }) },
      { stage: "discuss", value: { answer: "The archive keeps old films." } },
    );
    const reply = await generate(store, provider, DEFAULT_ROUTES, {
      request: "What's on archive?",
    });
    expect(reply).toEqual({ kind: "discussion", answer: "The archive keeps old films." });
    store.close();
  });

  it("CON-02: an intent recorded before offers existed reads as needing none, and an offer never carries a key", () => {
    const old = intentSchema.parse(intent({ kind: "create" }));
    expect(old.neededConnection).toBeNull();
    // The offer is the Settings form's connection without its key: a key field is refused.
    expect(
      intentSchema.safeParse(
        intent({ kind: "create", neededConnection: { ...ARCHIVE, key: "secret" } as never }),
      ).success,
    ).toBe(false);
    // Its addresses are checked as the form's are: an origin, never a path.
    expect(
      intentSchema.safeParse(
        intent({
          kind: "create",
          neededConnection: { ...ARCHIVE, origins: ["https://archive.org/advancedsearch.php"] },
        }),
      ).success,
    ).toBe(false);
  });
});
