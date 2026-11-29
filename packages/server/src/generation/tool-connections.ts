import {
  REQUEST_CONNECTIONS_LIMIT,
  type Artifact,
  type ConnectionOffer,
  type Intent,
} from "@tessera/contracts";
import { listConnections } from "../connections/index.ts";
import type { Store } from "../workspaces/index.ts";

// The connections a request gives its tool (CAP-02, A66, A74): the ones it already uses, and those
// the intent stage chose that the person has, while it uses fewer than REQUEST_CONNECTIONS_LIMIT.
// The host decides this, never the model: the generation stage may use only these, and is told
// them by name with their addresses, never a key.

export type ToolConnections = {
  /** The names the tool may use, for the host's check of its answer. */
  allowed: string[];
  /** Those the person still has, with their addresses, for the prompt. */
  quoted: { name: string; origins: string[] }[];
};

/** The names of the person's connections, by name, as the intent stage is told them. */
export const connectionNames = (store: Store): string[] =>
  listConnections(store).map((each) => each.name);

/**
 * The connection a request needs (A104): none; one of the person's that already reaches one of its
 * addresses, by name, so the request uses it and it is never offered again under another name (the
 * intent stage is told connections by name only, so it can't see that one reaches the service); or
 * the offer itself, when none of theirs does.
 */
export function neededConnection(
  store: Store,
  intent: Pick<Intent, "neededConnection"> | undefined,
): { kind: "offer"; offer: ConnectionOffer } | { kind: "have"; name: string } | null {
  const offer = intent?.neededConnection ?? null;
  if (!offer) return null;
  const have = listConnections(store).find((each) =>
    each.origins.some((origin) => offer.origins.includes(origin)),
  );
  return have ? { kind: "have", name: have.name } : { kind: "offer", offer };
}

/** What `intent` gives a tool that uses `existing` now (none for a new tool). */
export function toolConnections(
  store: Store,
  intent: Pick<Intent, "connections"> | undefined,
  existing: Artifact["connections"] = {},
): ToolConnections {
  const person = new Map(listConnections(store).map((each) => [each.name, each.origins]));
  // The ones it uses stay, whatever their number (an imported tool may use more); new ones join
  // only while it uses fewer than the limit.
  const uses = Object.keys(existing);
  const chosen = [...new Set(intent?.connections ?? [])].filter(
    (name) => person.has(name) && !uses.includes(name),
  );
  const allowed = [
    ...uses,
    ...chosen.slice(0, Math.max(0, REQUEST_CONNECTIONS_LIMIT - uses.length)),
  ];
  return {
    allowed,
    quoted: allowed.flatMap((name) => {
      const origins = person.get(name);
      return origins ? [{ name, origins }] : [];
    }),
  };
}
