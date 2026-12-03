// Docs: docs/code/server/connections.md
import {
  CONNECTION_ORIGINS_LIMIT,
  connectionOriginSchema,
  type Connection,
} from "@tessera/contracts";
import { getDomain } from "tldts";
import { loadVersion } from "../versions/index.ts";
import { getWorkspace, type Store } from "../workspaces/index.ts";
import { listConnections } from "./connections.ts";

// The address a tool's player was blocked from (A110): Tessera may offer to add it to one of the
// tool's own connections (A66), for the person to confirm, only when it is an https origin on the
// same site as one of that connection's addresses: the same registrable domain under the public
// suffix list, its private part too, so one github.io page is never another's site. A tool chooses
// the address it tries, so nothing outside the connection's own site is ever offered (A76).

/** What Tessera offers: the address, and the tool's connection it would join. */
export type MediaAddressOffer = { connection: string; origin: string };

/** An https origin's registrable domain, or null for anything else, an IP or a name with none. */
function siteOf(origin: string): string | null {
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:") return null;
    return getDomain(url.hostname, { allowPrivateDomains: true });
  } catch {
    return null;
  }
}

/**
 * The offer for `origin`, blocked in the workspace's running tool, or null: none for an address
 * that isn't a plain https origin, on no site or on another site than every one of the tool's own
 * connections, already one of them, or for a connection already at its limit of addresses.
 */
export function mediaAddressOffer(
  store: Store,
  workspaceId: string,
  origin: string,
): MediaAddressOffer | null {
  if (!connectionOriginSchema.safeParse(origin).success) return null;
  const wanted = siteOf(origin);
  if (!wanted) return null;
  const workspace = getWorkspace(store, workspaceId);
  if (!workspace?.currentVersion) return null;
  const version = loadVersion(store.db, workspace.currentVersion);
  if (version?.kind !== "ok") return null;
  // Only names the version declares itself: never one an object inherits, such as "constructor".
  const own = listConnections(store).filter((c) =>
    Object.hasOwn(version.artifact.connections, c.name),
  );
  // Already one of its addresses: it was blocked for some other reason, and adding changes nothing.
  if (own.some((c) => c.origins.includes(origin))) return null;
  const match = own.find(
    (c) =>
      c.origins.length < CONNECTION_ORIGINS_LIMIT &&
      c.origins.some((have) => siteOf(have) === wanted),
  );
  return match ? { connection: match.name, origin } : null;
}

/**
 * Adds `origin` to `connection`, the one the person was shown, once they add it, and returns the
 * connection as kept. Refused, changing nothing, unless the same offer, for that connection,
 * stands now.
 */
export function addMediaAddress(
  store: Store,
  workspaceId: string,
  connection: string,
  origin: string,
): Connection {
  return store.db.transaction(() => {
    const offer = mediaAddressOffer(store, workspaceId, origin);
    if (offer?.connection !== connection)
      throw new Error("That address can't be added to this tool's connections.");
    const kept = listConnections(store).find((c) => c.name === connection)!;
    store.db.run(
      "UPDATE connections SET origins = ? WHERE name = ?",
      JSON.stringify([...kept.origins, origin]),
      connection,
    );
    return listConnections(store).find((c) => c.name === connection)!;
  });
}
