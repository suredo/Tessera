import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  HOST_ACTIONS,
  HOST_ROUTE,
  hostReplySchema,
  type Artifact,
  type HostActionName,
} from "@tessera/contracts";
import { afterAll, describe, expect, it } from "vitest";
import { answerHost, candidateMount, hostRoutes, workspaceTools } from "../src/host/index.ts";
import { RequestLedger } from "../src/ledger/index.ts";
import { startLocalServer } from "../src/http/index.ts";
import { openDataFolder, type DataFolder } from "../src/storage/index.ts";
import { saveVersion } from "../src/versions/index.ts";
import { activateVersion, getWorkspace, patchWorkspaceData } from "../src/workspaces/index.ts";
import { post } from "./support/http.ts";

// The host app's API (APP-03 to APP-08): every action the contracts list, answered from the
// existing modules, with arguments and results checked against the contract (CON-01), and nothing
// of the server's internals in a refusal. Every data folder is a new temporary one (ENG-19).

const temps: string[] = [];
afterAll(() => temps.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));
const newFolder = async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tessera-host-api-"));
  temps.push(dir);
  return openDataFolder(dir);
};

const tool: Artifact = {
  contractVersion: 5,
  connections: {},
  code: { html: "<p>Errands</p>", css: "", js: "" },
  data: { schemaVersion: 1, schema: {}, defaults: { tasks: [] }, migrations: [] },
  capabilities: [],
  pins: [],
  ui: { standardVersion: 1, mode: "standard", width: "comfortable" },
};

/** Asks the host API, expecting it to succeed; returns the result. */
function ask<A extends HostActionName>(folder: DataFolder, action: A, args: unknown = {}) {
  const reply = hostReplySchema.parse(answerHost(folder, { action, args }));
  if (!reply.ok) throw new Error(`${action}: ${reply.error.message}`);
  return HOST_ACTIONS[action].result.parse(reply.result) as ReturnType<
    (typeof HOST_ACTIONS)[A]["result"]["parse"]
  >;
}
const refusal = (folder: DataFolder, action: string, args: unknown = {}) =>
  answerHost(folder, { action, args });

describe("the host app's API (APP-03 to APP-08)", () => {
  it("APP-03: lists, creates, renames and deletes workspaces", async () => {
    const folder = await newFolder();
    const { workspace } = ask(folder, "workspaces.create", { title: "Errands" });
    expect(
      ask(folder, "workspaces.rename", { id: workspace.id, title: "Chores" }).workspace,
    ).toMatchObject({
      title: "Chores",
    });
    expect(ask(folder, "workspaces.list").workspaces.map((w) => w.title)).toEqual(["Chores"]);
    expect(ask(folder, "workspaces.delete", { id: workspace.id }).entry).toMatchObject({
      kind: "workspace",
      name: "Chores",
    });
    expect(ask(folder, "workspaces.list").workspaces).toEqual([]);
    // A trashed workspace is refused in the trash module's own plain words.
    expect(refusal(folder, "workspaces.rename", { id: workspace.id, title: "x" })).toEqual({
      ok: false,
      error: { code: "refused", message: "The workspace is in the trash; restore it first." },
    });
    expect(ask(folder, "trash.restoreWorkspace", { id: workspace.id }).workspace.title).toBe(
      "Chores",
    );
    folder.close();
  });

  it("APP-03: opening a workspace counts as using it, even when nothing changes", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tessera-host-api-"));
    temps.push(dir);
    let now = Date.parse("2026-10-20T09:00:00Z");
    const folder = await openDataFolder(dir, { now: () => new Date(now) });
    const { workspace } = ask(folder, "workspaces.create", { title: "Old" });
    now += 3 * 86_400_000;
    const other = ask(folder, "workspaces.create", { title: "Newer" }).workspace;
    expect(ask(folder, "workspaces.list").lastUsed).toEqual({
      [workspace.id]: "2026-10-20T09:00:00.000Z",
      [other.id]: "2026-10-23T09:00:00.000Z",
    });
    // Days later the old one is opened, and nothing else: it was used now.
    now += 2 * 86_400_000;
    ask(folder, "workspaces.open", { id: workspace.id });
    const after = ask(folder, "workspaces.list");
    expect(after.lastUsed[workspace.id]).toBe("2026-10-25T09:00:00.000Z");
    expect(after.workspaces.find((w) => w.id === workspace.id)?.updatedAt).toBe(
      "2026-10-20T09:00:00.000Z",
    );
    folder.close();
  });

  it("APP-01, CAP-01: opening a workspace gives its tool's width and capabilities", async () => {
    const folder = await newFolder();
    const { workspace } = ask(folder, "workspaces.create", { title: "Clock" });
    expect(ask(folder, "workspaces.open", { id: workspace.id })).toEqual({
      workspace,
      capabilities: [],
      uiWidth: "comfortable",
    });
    const clock = saveVersion(folder.db, { ...tool, capabilities: ["clock"] });
    expect(activateVersion(folder, workspace.id, clock, 0).ok).toBe(true);
    expect(ask(folder, "workspaces.open", { id: workspace.id }).capabilities).toEqual(["clock"]);
    expect(ask(folder, "workspaces.open", { id: workspace.id }).uiWidth).toBe("comfortable");
    const wide = saveVersion(folder.db, { ...tool, ui: { ...tool.ui, width: "wide" } });
    expect(
      activateVersion(folder, workspace.id, wide, getWorkspace(folder, workspace.id)!.dataRevision)
        .ok,
    ).toBe(true);
    expect(ask(folder, "workspaces.open", { id: workspace.id }).uiWidth).toBe("wide");
    ask(folder, "workspaces.delete", { id: workspace.id });
    expect(refusal(folder, "workspaces.open", { id: workspace.id })).toEqual({
      ok: false,
      error: { code: "refused", message: "The workspace is in the trash; restore it first." },
    });
    folder.close();
  });

  it("APP-09 UX-06 OBS-01 GEN-10: the details give the tool's code, what it declares, the workspace's ledger newest first, and the requests that made no workspace", async () => {
    const folder = await newFolder();
    const { workspace } = ask(folder, "workspaces.create", { title: "Clock" });
    expect(ask(folder, "details.get", { workspaceId: workspace.id })).toEqual({
      source: null,
      capabilities: [],
      connections: [],
      connectionRequests: [],
      checks: [],
      profile: null,
      styleNotes: [],
      requests: [],
      unattached: [],
    });
    const clock = saveVersion(folder.db, { ...tool, capabilities: ["clock"] });
    expect(activateVersion(folder, workspace.id, clock, 0).ok).toBe(true);
    const ledger = new RequestLedger(folder);
    const older = ledger.start("generate", workspace.id);
    ledger.finish(older, { kind: "answer", answer: "clarify" });
    const newer = ledger.start("repair", workspace.id);
    ledger.finish(newer, {
      kind: "failed",
      failure: "smoke",
      message: "The tool didn't pass its checks.",
      findings: ["A button has no name."],
    });
    // A failed creation made no workspace; its reasons are listed with or without one (GEN-10).
    const failed = ledger.start("generate");
    ledger.finish(failed, {
      kind: "failed",
      failure: "static",
      message: "That didn't work.",
      findings: ["The tool reads the clock at startup."],
    });
    const details = ask(folder, "details.get", { workspaceId: workspace.id });
    expect(details.unattached.map((r) => [r.id, r.findings])).toEqual([
      [failed, ["The tool reads the clock at startup."]],
    ]);
    expect(ask(folder, "details.get", { workspaceId: null })).toEqual({
      source: null,
      capabilities: [],
      connections: [],
      connectionRequests: [],
      checks: [],
      profile: null,
      styleNotes: [],
      requests: [],
      unattached: details.unattached,
    });
    expect(details.source).toEqual(tool.code);
    expect(details.capabilities).toEqual(["clock"]);
    // Activated by hand, with no note: it passed none of the host's checks.
    expect([details.checks, details.profile]).toEqual([[], null]);
    expect(details.requests.map((r) => [r.id, r.kind, r.outcome, r.findings])).toEqual([
      [newer, "repair", "failed", ["A button has no name."]],
      [older, "generate", "answer:clarify", []],
    ]);
    ask(folder, "workspaces.delete", { id: workspace.id });
    expect(refusal(folder, "details.get", { workspaceId: workspace.id })).toEqual({
      ok: false,
      error: { code: "refused", message: "The workspace is in the trash; restore it first." },
    });
    folder.close();
  });

  it("CNX-07 A72: the details give the tool's connections by name, whether each is added, and whether its changes are allowed", async () => {
    const folder = await newFolder();
    const { workspace } = ask(folder, "workspaces.create", { title: "Movies" });
    const uses = saveVersion(folder.db, {
      ...tool,
      capabilities: ["connection"],
      connections: { movies: { samples: {} }, lists: { samples: {} }, gone: { samples: {} } },
    });
    expect(activateVersion(folder, workspace.id, uses, 0).ok).toBe(true);
    for (const name of ["movies", "lists"]) {
      ask(folder, "connections.add", {
        connection: {
          name,
          origins: ["https://api.example.com"],
          auth: { kind: "none" },
          key: null,
        },
      });
    }
    ask(folder, "connections.allowWrites", { workspaceId: workspace.id, connection: "lists" });
    expect(ask(folder, "details.get", { workspaceId: workspace.id }).connections).toEqual([
      { name: "gone", added: false, writesAllowed: false },
      { name: "lists", added: true, writesAllowed: true },
      { name: "movies", added: true, writesAllowed: false },
    ]);
    ask(folder, "connections.takeBackWrites", { workspaceId: workspace.id, connection: "lists" });
    expect(
      ask(folder, "details.get", { workspaceId: workspace.id }).connections.find(
        (each) => each.name === "lists",
      ),
    ).toEqual({ name: "lists", added: true, writesAllowed: false });
    // Nothing about a connection's key is in the details.
    expect(JSON.stringify(ask(folder, "details.get", { workspaceId: workspace.id }))).not.toMatch(
      /key|origin/i,
    );
    folder.close();
  });

  it("VER-08: the details give the checks the current version passed, and its profile", async () => {
    const folder = await newFolder();
    const { workspace } = ask(folder, "workspaces.create", { title: "List" });
    const checked = saveVersion(folder.db, tool);
    expect(
      activateVersion(folder, workspace.id, checked, 0, {
        note: { summary: "A list.", checks: ["code", "start", "behavior"], profile: "item-list" },
      }).ok,
    ).toBe(true);
    expect(ask(folder, "details.get", { workspaceId: workspace.id })).toMatchObject({
      checks: ["code", "start", "behavior"],
      profile: "item-list",
    });
    // The next version is the current one, and its note is what the details give.
    const next = saveVersion(folder.db, { ...tool, code: { ...tool.code, css: "p{color:#333}" } });
    const revision = getWorkspace(folder, workspace.id)!.dataRevision;
    activateVersion(folder, workspace.id, next, revision, {
      note: { summary: "Darker.", checks: ["code", "start"], profile: null },
    });
    // VER-06, A63: the details also say where the current version's look differs from the standard.
    expect(ask(folder, "details.get", { workspaceId: workspace.id })).toMatchObject({
      checks: ["code", "start"],
      profile: null,
      styleNotes: ["p: its own colour"],
    });
    folder.close();
  });

  it("APP-04, DATA-07: saves to the library, and continues or uses again from it", async () => {
    const folder = await newFolder();
    const { workspace } = ask(folder, "workspaces.create", { title: "This week" });
    expect(activateVersion(folder, workspace.id, saveVersion(folder.db, tool), 0).ok).toBe(true);
    const { savedTool } = ask(folder, "library.save", {
      workspaceId: workspace.id,
      name: "Errands",
    });
    expect(ask(folder, "library.list").savedTools).toEqual([savedTool]);
    expect(ask(folder, "library.continue", { id: savedTool.id }).workspace.id).toBe(workspace.id);
    const again = ask(folder, "library.useAgain", { id: savedTool.id, title: "Next week" });
    expect(again).toMatchObject({ ok: true, workspace: { title: "Next week" } });
    expect(ask(folder, "library.rename", { id: savedTool.id, name: "Chores" }).savedTool.name).toBe(
      "Chores",
    );
    expect(
      ask(folder, "library.describe", { id: savedTool.id, description: "Jobs for the week." })
        .savedTool.description,
    ).toBe("Jobs for the week.");
    expect(ask(folder, "library.delete", { id: savedTool.id }).entry.kind).toBe("savedTool");
    expect(ask(folder, "trash.restoreSavedTool", { id: savedTool.id }).savedTool.id).toBe(
      savedTool.id,
    );
    folder.close();
  });

  it("APP-05, DATA-04: lists versions, plans and restores one, and undoes a data change", async () => {
    const folder = await newFolder();
    const { workspace } = ask(folder, "workspaces.create", { title: "Errands" });
    const first = saveVersion(folder.db, tool);
    const second = saveVersion(folder.db, { ...tool, code: { ...tool.code, html: "<p>2</p>" } });
    expect(activateVersion(folder, workspace.id, first, 0).ok).toBe(true);
    expect(activateVersion(folder, workspace.id, second, 1).ok).toBe(true);
    expect(
      ask(folder, "versions.list", { workspaceId: workspace.id }).versions.map((v) => v.hash),
    ).toEqual([first, second]);
    expect(ask(folder, "versions.planRestore", { workspaceId: workspace.id, hash: first })).toEqual(
      {
        ok: true,
        keepsData: true,
      },
    );
    expect(
      ask(folder, "versions.restore", {
        workspaceId: workspace.id,
        hash: first,
        expectedDataRevision: 2,
      }),
    ).toMatchObject({ ok: true, workspace: { currentVersion: first } });
    expect(ask(folder, "snapshots.list", { workspaceId: workspace.id }).snapshots).toEqual([]);

    expect(
      patchWorkspaceData(folder, workspace.id, {
        operations: [{ op: "add", collection: "tasks", record: { title: "Buy milk" } }],
      }).ok,
    ).toBe(true);
    const [entry] = ask(folder, "undo.list", { workspaceId: workspace.id }).entries;
    expect(entry).toMatchObject({ kind: "records", recordCount: 1 });
    expect(
      ask(folder, "undo.undo", { workspaceId: workspace.id, number: entry!.number }),
    ).toMatchObject({
      ok: true,
      workspace: { data: { tasks: [] } },
    });
    folder.close();
  });

  it("DATA-09: lists the trash and empties it only with its confirmation", async () => {
    const folder = await newFolder();
    const { workspace } = ask(folder, "workspaces.create", { title: "Old" });
    ask(folder, "workspaces.delete", { id: workspace.id });
    const trash = ask(folder, "trash.list");
    expect(trash.entries).toHaveLength(1);
    expect(refusal(folder, "trash.empty", { confirmation: "not it" })).toMatchObject({
      ok: false,
      error: { code: "refused" },
    });
    expect(ask(folder, "trash.empty", { confirmation: trash.confirmation }).removed).toHaveLength(
      1,
    );
    folder.close();
  });

  it("CON-01: refuses an unknown action or arguments that don't fit, and keeps a database error's words to itself", async () => {
    const folder = await newFolder();
    for (const request of [
      { action: "workspaces.drop", args: {} },
      { action: "toString", args: {} },
      { action: "workspaces.rename", args: { id: "not an id", title: "x" } },
      { action: "workspaces.create", args: { title: "x", extra: true } },
      "not a request",
    ]) {
      expect(answerHost(folder, request)).toMatchObject({ ok: false, error: { code: "invalid" } });
    }
    expect(refusal(folder, "workspaces.create", { title: "" })).toMatchObject({
      ok: false,
      error: { code: "invalid" },
    });
    // A database error is the host's failure, in plain words, with nothing of the database's.
    folder.db.exec("DROP TABLE saved_tools");
    const failed = refusal(folder, "library.list");
    expect(failed).toEqual({
      ok: false,
      error: { code: "failed", message: "Tessera couldn't do that. Nothing was changed." },
    });
    folder.close();
  });
});

describe("the host route and the tools it serves (RUN-01, SEC-03)", () => {
  it("answers a same-origin POST, and refuses anything else plainly", async () => {
    const folder = await newFolder();
    const server = await startLocalServer({ port: 0, routes: hostRoutes(folder) });
    const created = await post(
      server.port,
      HOST_ROUTE,
      JSON.stringify({ action: "workspaces.create", args: { title: "Errands" } }),
    );
    expect(created.status).toBe(200);
    expect(JSON.parse(created.body)).toMatchObject({
      ok: true,
      result: { workspace: { title: "Errands" } },
    });
    expect((await post(server.port, HOST_ROUTE, "not json")).status).toBe(400);
    expect((await post(server.port, HOST_ROUTE, "", { "x-method": "GET" })).status).toBe(405);
    expect((await post(server.port, HOST_ROUTE, "x".repeat(70_000))).status).toBe(413);
    const foreign = await post(server.port, HOST_ROUTE, "{}", { origin: "http://example.com" });
    expect(foreign.status).toBeGreaterThanOrEqual(400);
    await server.close();
    folder.close();
  });

  it("A109, CNX-10: a workspace's tool may play media from its own connections' https addresses, a candidate's from none", async () => {
    const folder = await newFolder();
    ask(folder, "connections.add", {
      connection: {
        name: "videos",
        origins: [
          "https://images-api.nasa.gov",
          "https://images-assets.nasa.gov",
          "http://plain.example",
        ],
        auth: { kind: "none" },
        key: null,
      },
    });
    ask(folder, "connections.add", {
      connection: {
        name: "bank",
        origins: ["https://bank.example"],
        auth: { kind: "none" },
        key: null,
      },
    });
    const player = { ...tool, connections: { videos: { samples: {} } } } as Artifact;
    const hash = saveVersion(folder.db, player);
    const { workspace } = ask(folder, "workspaces.create", { title: "Player" });
    expect(activateVersion(folder, workspace.id, hash, 0).ok).toBe(true);
    const toolFor = workspaceTools(folder);
    // Its own connection's https addresses only: not http, not the bank it doesn't name.
    expect(toolFor(workspace.id)?.mediaOrigins).toEqual([
      "https://images-api.nasa.gov",
      "https://images-assets.nasa.gov",
    ]);
    // Being checked, from its candidate's mount: none.
    expect(toolFor(candidateMount(hash))).not.toHaveProperty("mediaOrigins");
    // Removed by the person: gone from the next mount.
    ask(folder, "connections.remove", { name: "videos" });
    expect(toolFor(workspace.id)?.mediaOrigins).toEqual([]);
    folder.close();
  });

  it("RUN-01: a workspace's mount shows its current tool, and nothing for one without a tool", async () => {
    const folder = await newFolder();
    const { workspace } = ask(folder, "workspaces.create", { title: "Errands" });
    const toolFor = workspaceTools(folder);
    expect(toolFor(workspace.id)).toBeUndefined();
    expect(activateVersion(folder, workspace.id, saveVersion(folder.db, tool), 0).ok).toBe(true);
    expect(toolFor(workspace.id)).toEqual({
      code: tool.code,
      ui: tool.ui,
      capabilities: tool.capabilities,
      mediaOrigins: [],
    });
    expect(toolFor("not-a-workspace")).toBeUndefined();
    ask(folder, "workspaces.delete", { id: workspace.id });
    expect(toolFor(workspace.id)).toBeUndefined();
    folder.close();
  });
});
