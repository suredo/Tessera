import { styleNotes } from "../checks/index.ts";
import {
  DETAILS_CONNECTION_REQUESTS,
  HOST_ACTIONS,
  HOST_REQUEST_LIMIT_BYTES,
  HOST_ROUTE,
  hostRequestSchema,
  type Artifact,
  type HostActionName,
  type HostArgs,
  type HostReply,
  type HostResult,
} from "@tessera/contracts";
import { ZodError } from "zod";
import { json, readJson, text, type Handler } from "../http/index.ts";
import type { ToolFor } from "../runtime/index.ts";
import {
  deleteSavedTool,
  deleteWorkspace,
  emptyTrash,
  listTrash,
  restoreSavedTool,
  restoreWorkspace,
} from "../trash/index.ts";
import {
  existingWorkspace,
  continueSavedTool,
  createWorkspace,
  listRecoverySnapshots,
  listSavedTools,
  listUndo,
  listWorkspaces,
  planRestore,
  renameSavedTool,
  describeSavedTool,
  renameWorkspace,
  restoreRecoverySnapshot,
  restoreVersion,
  saveTool,
  undoDataChange,
  getWorkspace,
  lastUsed,
  recordUse,
  useAgain,
  workspaceVersions,
  type Store,
} from "../workspaces/index.ts";
import { loadVersion } from "../versions/index.ts";
import { RequestLedger } from "../ledger/index.ts";
import { addToChat, listChat } from "../chat/index.ts";
import {
  addConnection,
  addMediaAddress,
  allowWrites,
  mediaAddressOffer,
  listConnections,
  recentRequests,
  removeConnection,
  takeBackWrites,
  writesAllowed,
} from "../connections/index.ts";

// The host app's API (APP-03 to APP-08): one route, HOST_ROUTE, answering every action the
// contracts list, each with its arguments checked before it runs and its result checked before it
// is sent (CON-01). The work is the existing modules'; this only connects them to the app.

const FAILED = "Tessera couldn't do that. Nothing was changed.";
/** How many of a workspace's newest requests the details view shows. */
const DETAILS_REQUESTS = 20;

/** A tool's connections, by name, as the details view shows them (ADR 0015 point 7, A72). */
function connectionsOf(store: Store, workspaceId: string, artifact: Artifact | undefined) {
  if (!artifact) return [];
  const added = new Set(listConnections(store).map((each) => each.name));
  return Object.keys(artifact.connections)
    .sort()
    .map((name) => ({
      name,
      added: added.has(name),
      writesAllowed: added.has(name) && writesAllowed(store, workspaceId, name),
    }));
}

// One handler per action in the contract: TypeScript refuses this object if one is missing.
const run: {
  [A in HostActionName]: (store: Store, args: HostArgs<A>) => HostResult<A>;
} = {
  "workspaces.list": (store) => ({ workspaces: listWorkspaces(store), lastUsed: lastUsed(store) }),
  "workspaces.open": (store, { id }) => {
    // Opening it is using it (APP-03); refused in the workspaces module's own words if it is
    // missing or in the trash.
    recordUse(store, id);
    const workspace = getWorkspace(store, id)!;
    const version = workspace.currentVersion && loadVersion(store.db, workspace.currentVersion);
    return {
      workspace,
      capabilities: version && version.kind === "ok" ? version.artifact.capabilities : [],
      uiWidth: version && version.kind === "ok" ? version.artifact.ui.width : "comfortable",
    };
  },
  "workspaces.create": (store, { title }) => ({ workspace: createWorkspace(store, title) }),
  "workspaces.rename": (store, { id, title }) => ({ workspace: renameWorkspace(store, id, title) }),
  "workspaces.delete": (store, { id }) => ({ entry: deleteWorkspace(store, id) }),
  // The details view (APP-09, UX-06, OBS-01): the current tool's code and what it declares, and
  // the workspace's newest requests from the call ledger, with their calls and failure reasons.
  // Requests that made no workspace, such as a failed first creation, are listed too, so their
  // reasons can be seen from any screen, the empty one included (GEN-10).
  "details.get": (store, { workspaceId }) => {
    const ledger = new RequestLedger(store);
    const unattached = ledger.unattached(DETAILS_REQUESTS);
    if (workspaceId === null) {
      return {
        source: null,
        capabilities: [],
        connections: [],
        connectionRequests: [],
        styleNotes: [],
        checks: [],
        profile: null,
        requests: [],
        unattached,
      };
    }
    const workspace = existingWorkspace(store, workspaceId);
    const version = workspace.currentVersion && loadVersion(store.db, workspace.currentVersion);
    const artifact = version && version.kind === "ok" ? version.artifact : undefined;
    // The current version is the last entry of the history; its note says what it passed.
    const current = artifact ? workspaceVersions(store, workspaceId).at(-1) : undefined;
    return {
      source: artifact ? artifact.code : null,
      capabilities: artifact ? artifact.capabilities : [],
      // The connections its version was made to use, by name, with whether the person still has
      // each and allowed its changes through it (ADR 0015 point 7, A72); never a key.
      connections: connectionsOf(store, workspaceId, artifact),
      // Its newest requests through them, whatever version made them (A73); never a key.
      connectionRequests: recentRequests(store, workspaceId, DETAILS_CONNECTION_REQUESTS),
      // Where its look differs from the standard, read from its code, never stored (VER-06, A63).
      styleNotes: artifact ? styleNotes(artifact.code, artifact.ui.mode) : [],
      checks: current?.checks ?? [],
      profile: current?.profile ?? null,
      requests: ledger.forWorkspace(workspaceId, DETAILS_REQUESTS),
      unattached,
    };
  },
  // The workspace's chat (APP-01, APP-03): kept with it, added to by the app after each request.
  "chat.list": (store, { workspaceId }) => ({ messages: listChat(store, workspaceId) }),
  "connections.list": (store) => ({ connections: listConnections(store) }),
  "connections.add": (store, { connection }) => ({ connection: addConnection(store, connection) }),
  "connections.remove": (store, { name }) => {
    removeConnection(store, name);
    return {};
  },
  "connections.allowWrites": (store, { workspaceId, connection }) => {
    allowWrites(store, workspaceId, connection);
    return {};
  },
  "connections.takeBackWrites": (store, { workspaceId, connection }) => {
    takeBackWrites(store, workspaceId, connection);
    return {};
  },
  "connections.mediaOffer": (store, { workspaceId, origin }) => ({
    offer: mediaAddressOffer(store, workspaceId, origin),
  }),
  "connections.addMediaAddress": (store, { workspaceId, connection, origin }) => ({
    connection: addMediaAddress(store, workspaceId, connection, origin),
  }),
  "chat.add": (store, { workspaceId, messages }) => ({
    messages: addToChat(store, workspaceId, messages),
  }),
  "versions.list": (store, { workspaceId }) => ({
    versions: workspaceVersions(store, workspaceId),
  }),
  "versions.planRestore": (store, { workspaceId, hash }) => planRestore(store, workspaceId, hash),
  "versions.restore": (store, { workspaceId, hash, expectedDataRevision, confirmation }) =>
    restoreVersion(store, workspaceId, hash, expectedDataRevision, confirmation),
  "snapshots.list": (store, { workspaceId }) => ({
    snapshots: listRecoverySnapshots(store, workspaceId),
  }),
  "snapshots.restore": (store, { snapshotId, expectedDataRevision }) =>
    restoreRecoverySnapshot(store, snapshotId, expectedDataRevision),
  "undo.list": (store, { workspaceId }) => ({ entries: listUndo(store, workspaceId) }),
  "undo.undo": (store, { workspaceId, number }) => undoDataChange(store, workspaceId, number),
  "library.list": (store) => ({ savedTools: listSavedTools(store) }),
  "library.save": (store, { workspaceId, name }) => ({
    savedTool: saveTool(store, workspaceId, name),
  }),
  "library.rename": (store, { id, name }) => ({ savedTool: renameSavedTool(store, id, name) }),
  "library.describe": (store, { id, description }) => ({
    savedTool: describeSavedTool(store, id, description),
  }),
  "library.delete": (store, { id }) => ({ entry: deleteSavedTool(store, id) }),
  "library.continue": (store, { id }) => continueSavedTool(store, id),
  "library.useAgain": (store, { id, title }) => useAgain(store, id, { title }),
  "trash.list": (store) => listTrash(store),
  "trash.restoreWorkspace": (store, { id }) => ({ workspace: restoreWorkspace(store, id) }),
  "trash.restoreSavedTool": (store, { id }) => ({ savedTool: restoreSavedTool(store, id) }),
  "trash.empty": (store, { confirmation }) => ({ removed: emptyTrash(store, confirmation) }),
};

const fail = (code: "invalid" | "refused" | "failed", message: string): HostReply => ({
  ok: false,
  error: { code, message },
});

const isAction = (action: string): action is HostActionName =>
  Object.prototype.hasOwnProperty.call(HOST_ACTIONS, action);

/**
 * Answers one request from the host app. An action the contracts don't list, or arguments that
 * don't fit it, are `invalid`. The modules' own refusals, plain errors written for the person
 * (such as a workspace in the trash), are `refused` with their words; anything else, such as a
 * database error, is `failed`, and none of its words reach the app.
 */
export function answerHost(store: Store, request: unknown): HostReply {
  const parsed = hostRequestSchema.safeParse(request);
  if (!parsed.success || !isAction(parsed.data.action)) {
    return fail("invalid", "Tessera doesn't know that request.");
  }
  const action = parsed.data.action;
  const args = HOST_ACTIONS[action].args.safeParse(parsed.data.args ?? {});
  if (!args.success) return fail("invalid", "That request isn't complete or isn't valid.");
  try {
    const result = (run[action] as (store: Store, args: unknown) => unknown)(store, args.data);
    const checked = HOST_ACTIONS[action].result.safeParse(result);
    if (!checked.success) return fail("failed", FAILED);
    return { ok: true, result: checked.data };
  } catch (error) {
    if (error instanceof ZodError) {
      return fail("invalid", "That name is empty or too long.");
    }
    // A module's refusal is a plain Error with words for the person; a database or system error
    // carries a code, and is the host's failure.
    if (error instanceof Error && error.constructor === Error && !("code" in error)) {
      return fail("refused", error.message);
    }
    return fail("failed", FAILED);
  }
}

/** The host app's route for the local server, answering from `store`. */
export function hostRoutes(store: Store): Record<string, Handler> {
  return {
    [HOST_ROUTE]: async (req, res) => {
      if (req.method !== "POST") return text(res, 405, "Send a request with POST.");
      const declared = Number(req.headers["content-length"] ?? 0);
      if (declared > HOST_REQUEST_LIMIT_BYTES) return text(res, 413, "The request is too large.");
      const body = await readJson(req, HOST_REQUEST_LIMIT_BYTES);
      if (body === "too-large") return text(res, 413, "The request is too large.");
      if (body === "invalid") return text(res, 400, "Send a request as JSON.");
      json(res, answerHost(store, body.json));
    },
  };
}

/** The mount a candidate version is staged on: `v-` and its hash (RUN-03). */
export const candidateMount = (hash: string): string => `v-${hash}`;

/**
 * The tool each mount shows in the host app: a mount is a workspace, by its ID, and shows that
 * workspace's current tool version, its code and UI mode (RUN-01, RUN-05). A workspace that is
 * missing, in the trash, without a tool or with a damaged version shows nothing. A candidate's
 * mount shows that stored version, for staging. A workspace's tool may also play video and audio
 * from the https addresses of the connections its version names that the person still has; a
 * candidate's, being checked, from none (A109).
 */
export const workspaceTools =
  (store: Store): ToolFor =>
  (mountId) => {
    const candidate = /^v-([0-9a-f]{64})$/.exec(mountId)?.[1];
    if (candidate) {
      const version = loadVersion(store.db, candidate);
      return version?.kind === "ok"
        ? {
            code: version.artifact.code,
            ui: version.artifact.ui,
            capabilities: version.artifact.capabilities,
          }
        : undefined;
    }
    const workspace = getWorkspace(store, mountId);
    if (!workspace?.currentVersion) return undefined;
    const version = loadVersion(store.db, workspace.currentVersion);
    if (version?.kind !== "ok") return undefined;
    const named = new Set(Object.keys(version.artifact.connections));
    return {
      code: version.artifact.code,
      ui: version.artifact.ui,
      capabilities: version.artifact.capabilities,
      mediaOrigins: listConnections(store)
        .filter((connection) => named.has(connection.name))
        .flatMap((connection) => connection.origins)
        .filter((origin) => origin.startsWith("https://")),
    };
  };
