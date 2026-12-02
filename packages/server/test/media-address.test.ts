import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Artifact } from "@tessera/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { addConnection, listConnections, mediaAddressOffer } from "../src/connections/index.ts";
import { answerHost } from "../src/host/index.ts";
import { openDataFolder, type DataFolder } from "../src/storage/index.ts";
import { saveVersion } from "../src/versions/index.ts";
import { activateVersion, createWorkspace } from "../src/workspaces/index.ts";

// The address a tool's player was blocked from (A110, CNX-11): offered to add to one of the tool's
// own connections only on that connection's own site, and added only when the same offer stands.

const clean: (() => void)[] = [];
afterEach(() => {
  for (const close of clean.splice(0).reverse()) close();
});

async function folder(): Promise<DataFolder> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tessera-media-address-"));
  const store = await openDataFolder(dir);
  clean.push(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return store;
}

/** A player whose version names `connections`, active in a workspace of its own. */
function player(store: DataFolder, connections: readonly string[]): string {
  const artifact: Artifact = {
    contractVersion: 5,
    connections: Object.fromEntries(connections.map((name) => [name, { samples: {} }])),
    code: { html: "<video></video>", css: "", js: "" },
    data: { schemaVersion: 1, schema: { type: "object" }, defaults: {}, migrations: [] },
    capabilities: ["connection"],
    pins: [],
    ui: { standardVersion: 1, mode: "standard", width: "comfortable" },
  };
  const { id } = createWorkspace(store, "Player");
  const done = activateVersion(store, id, saveVersion(store.db, artifact), 0);
  if (!done.ok) throw new Error(done.message);
  return id;
}

const connect = (store: DataFolder, name: string, origins: string[]) =>
  addConnection(store, { name, origins, auth: { kind: "none" }, key: null });

const FILES = "https://images-assets.nasa.gov";

describe("offering the address a player was blocked from (A110, CNX-11)", () => {
  it("A110, CNX-11: offers an https address on the same site as one of the tool's own connections", async () => {
    const store = await folder();
    connect(store, "nasa", ["https://images-api.nasa.gov"]);
    const id = player(store, ["nasa"]);
    expect(mediaAddressOffer(store, id, FILES)).toEqual({ connection: "nasa", origin: FILES });
    // The archive's file servers are its own site too.
    connect(store, "archive", ["https://archive.org"]);
    const archive = player(store, ["archive"]);
    expect(mediaAddressOffer(store, archive, "https://ia800.us.archive.org")).toEqual({
      connection: "archive",
      origin: "https://ia800.us.archive.org",
    });
  });

  it("CNX-11: offers nothing on another site, nothing but an https origin, and nothing for a connection the tool doesn't use", async () => {
    const store = await folder();
    connect(store, "nasa", ["https://images-api.nasa.gov"]);
    connect(store, "other", ["https://files.nasa.gov"]);
    connect(store, "pages", ["https://a.github.io"]);
    const id = player(store, ["nasa", "pages"]);
    for (const origin of [
      "https://images-assets.example.com",
      "http://images-assets.nasa.gov",
      "https://images-assets.nasa.gov/video",
      "https://127.0.0.1:8443",
      "https://localhost",
      "not an address",
      // Another github.io page is another site, under the public suffix list's private part.
      "https://b.github.io",
    ]) {
      expect(mediaAddressOffer(store, id, origin), origin).toBeNull();
    }
    // The person's other connection on nasa.gov isn't the tool's: it is never offered for it.
    const onlyOther = player(store, ["pages"]);
    expect(mediaAddressOffer(store, onlyOther, FILES)).toBeNull();
    // Nor one whose name an object inherits, which the version never declared (#479 review).
    connect(store, "constructor", ["https://api.nasa.gov"]);
    expect(mediaAddressOffer(store, onlyOther, FILES)).toBeNull();
    expect(
      answerHost(store, {
        action: "connections.addMediaAddress",
        args: { workspaceId: onlyOther, connection: "constructor", origin: FILES },
      }),
    ).toMatchObject({ ok: false, error: { code: "refused" } });
    expect(listConnections(store).find((c) => c.name === "constructor")?.origins).toEqual([
      "https://api.nasa.gov",
    ]);
  });

  it("CNX-11: offers nothing already on the connection, past its limit of addresses, or for a workspace with no tool", async () => {
    const store = await folder();
    connect(store, "nasa", ["https://images-api.nasa.gov", FILES]);
    const id = player(store, ["nasa"]);
    expect(mediaAddressOffer(store, id, FILES)).toBeNull();
    connect(store, "full", [
      "https://a.example.org",
      "https://b.example.org",
      "https://c.example.org",
      "https://d.example.org",
      "https://e.example.org",
    ]);
    const full = player(store, ["full"]);
    expect(mediaAddressOffer(store, full, "https://f.example.org")).toBeNull();
    const { id: empty } = createWorkspace(store, "Empty");
    expect(mediaAddressOffer(store, empty, FILES)).toBeNull();
  });

  it("CNX-11: adds the address only when the person adds it and the same offer stands, through the host API", async () => {
    const store = await folder();
    connect(store, "nasa", ["https://images-api.nasa.gov"]);
    const id = player(store, ["nasa"]);
    expect(
      answerHost(store, {
        action: "connections.mediaOffer",
        args: { workspaceId: id, origin: FILES },
      }),
    ).toMatchObject({ ok: true, result: { offer: { connection: "nasa", origin: FILES } } });
    // Bound to the connection shown: one the offer doesn't name is refused (#479 review).
    connect(store, "nasa-two", ["https://www.nasa.gov"]);
    expect(
      answerHost(store, {
        action: "connections.addMediaAddress",
        args: { workspaceId: id, connection: "nasa-two", origin: FILES },
      }),
    ).toMatchObject({ ok: false, error: { code: "refused" } });
    expect(
      answerHost(store, {
        action: "connections.addMediaAddress",
        args: { workspaceId: id, connection: "nasa", origin: FILES },
      }),
    ).toMatchObject({ ok: true, result: { connection: { name: "nasa" } } });
    expect(listConnections(store).find((c) => c.name === "nasa")?.origins).toEqual([
      "https://images-api.nasa.gov",
      FILES,
    ]);
    // Asked straight, for another site or again, the host refuses and changes nothing.
    for (const origin of ["https://evil.example.com", FILES]) {
      expect(
        answerHost(store, {
          action: "connections.addMediaAddress",
          args: { workspaceId: id, connection: "nasa", origin },
        }),
        origin,
      ).toMatchObject({ ok: false, error: { code: "refused" } });
    }
    expect(listConnections(store).find((c) => c.name === "nasa")?.origins).toHaveLength(2);
  });
});
