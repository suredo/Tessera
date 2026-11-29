import type { AcceptanceChecks, GenerateRequest } from "@tessera/contracts";
import type { GenerationResult } from "./result.ts";
import { candidateMount } from "../host/index.ts";
import { decideIntent, recordLists, type IntentDecision } from "../intent/index.ts";
import type { OpenTool, RepairClass } from "../prompts/index.ts";
import { ProviderError, type Provider, type Routes } from "../providers/index.ts";
import { saveVersion, loadVersion } from "../versions/index.ts";
import {
  createWorkspace,
  getWorkspace,
  recentSavedTools,
  renameWorkspace,
  describeWorkspace,
  replaceData,
  type Store,
} from "../workspaces/index.ts";
import { createTool } from "./create.ts";
import { answerDiscussion } from "./discuss.ts";
import { writeAcceptance } from "./acceptance.ts";
import { generateEdit } from "./edit-pipeline.ts";
import type { SmokeRepairContext } from "./smoke.ts";
import { changeData, type OfferData } from "./data-action.ts";
import { twoPassPlan, type TwoPassOptions } from "./two-pass.ts";
import { connectionNames, neededConnection, toolConnections } from "./tool-connections.ts";
import { DEFAULT_STAGE_TIME_LIMITS, type StageTimeLimits } from "./time-limits.ts";

// A request, carried out as far as the server goes (GEN-01, GEN-04): the intent stage decides
// what it is, the create stage makes a candidate, and the candidate is stored with its workspace
// and starting data, ready for the host app to stage behind the smoke check (RUN-03) and activate
// (DATA-10). Nothing is activated here. Edits retain the current workspace; data actions follow.

/** The decisions a missing connection is offered for: those that build or change a tool, or found it impossible without one. */
const OFFERS_CONNECTIONS: ReadonlySet<string> = new Set([
  "create",
  "new_tool",
  "edit",
  "mixed",
  "unsupported",
]);

/**
 * A decision given one of the person's connections the intent didn't name: the intent lists it, so
 * the request's tool may use it within the usual limit (A74), and an unsupported request, which
 * the connection now makes possible, is built: a new tool, or a change to the open one when it is
 * about that tool.
 */
function withConnection(
  decision: IntentDecision,
  name: string,
  toolOpen: boolean,
  request: string,
): IntentDecision {
  const intent = {
    ...decision.intent,
    connections: [...new Set([...(decision.intent.connections ?? []), name])],
  };
  if (decision.action !== "unsupported") return { ...decision, intent };
  const action = !toolOpen ? "create" : intent.targetsCurrentTool ? "edit" : "new_tool";
  return { action, interfacePart: request, intent };
}

/** The plain sentence for a candidate still failing the host's checks after its repairs (GEN-09). */
const CHECKS_FAILED = "The tool Tessera made didn't pass its checks, so nothing was changed.";

/** The open tool as the intent stage is told of it: its name and the lists of records it keeps. */
function openTool(store: Store, workspaceId: string | undefined): OpenTool {
  const workspace = workspaceId ? getWorkspace(store, workspaceId) : undefined;
  if (!workspace?.currentVersion) return null;
  const version = loadVersion(store.db, workspace.currentVersion);
  if (version?.kind !== "ok") return null;
  return { name: workspace.title, lists: recordLists(version.artifact.data.schema) };
}

export async function generate(
  store: Store,
  provider: Provider,
  routes: Routes,
  input: GenerateRequest,
  signal?: AbortSignal,
  remember?: (context: SmokeRepairContext) => void,
  beforeStore: () => void = () => signal?.throwIfAborted(),
  offerData?: OfferData,
  twoPass?: TwoPassOptions,
  limits: StageTimeLimits = DEFAULT_STAGE_TIME_LIMITS,
  /** The acceptance-check experiment (VER-09, A49): off unless the server is told. */
  acceptanceChecks = false,
  /**
   * What the entry changes waiting for review in this workspace do, when `input.proposal` names
   * changes the server still holds for it; the request may then approve or decline them.
   */
  proposal?: string,
  /**
   * The conversation before this request in its subject, as `requestConversation` quotes it (A62).
   * The intent, creation, edits and entry changes are told it; not while a review waits, whose
   * summary takes its room.
   */
  told?: string,
): Promise<GenerationResult> {
  const baseline = input.workspaceId ? getWorkspace(store, input.workspaceId) : undefined;
  const open = openTool(store, input.workspaceId);
  const waiting = proposal && input.proposal ? proposal : undefined;
  const conversation = waiting ? undefined : told;
  let decision;
  try {
    decision = await decideIntent(provider, routes, {
      request: input.request,
      open,
      saved: recentSavedTools(store),
      ...(waiting ? { proposal: waiting } : {}),
      ...(conversation ? { conversation } : {}),
      // The person's connections by name, for the stage to choose from (A74).
      connections: connectionNames(store),
      signal,
      timeLimitMs: limits.intent,
    });
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error;
    return { kind: "failed", failure: "provider", message: error.message, findings: [] };
  }
  // A request that needs a service none of the person's connections reaches gets that connection
  // offered first, whether it builds, changes or was found impossible without one; nothing is built
  // until the person adds it, and nothing is added without them (A104).
  // When one of the person's connections already reaches it, the request uses that one, by its own
  // name, and what was unsupported without it is built (A104, #454 review).
  const needed = neededConnection(store, decision.intent);
  if (needed?.kind === "offer" && OFFERS_CONNECTIONS.has(decision.action)) {
    return { kind: "connection_offer", offer: needed.offer };
  }
  if (needed?.kind === "have" && OFFERS_CONNECTIONS.has(decision.action)) {
    decision = withConnection(decision, needed.name, open !== null, input.request);
  }
  switch (decision.action) {
    case "open_saved":
      return { kind: "open_saved", savedToolId: decision.savedToolId };
    case "clarify":
    case "unsupported":
    case "ask_to_split":
      return { kind: "answer", answer: decision.action };
    // A question or an idea: answered in words, with nothing built, changed or stored (GEN-19).
    case "discuss":
      try {
        const answer = await answerDiscussion(provider, routes, {
          request: input.request,
          open,
          language: decision.intent.language,
          ...(signal ? { signal } : {}),
          timeLimitMs: limits.intent,
        });
        return { kind: "discussion", answer };
      } catch (error) {
        if (!(error instanceof ProviderError)) throw error;
        return { kind: "failed", failure: "provider", message: error.message, findings: [] };
      }
    // The app confirms or cancels them through the review's own route, with its checks (DATA-02).
    case "approve_proposal":
    case "decline_proposal":
      return input.proposal
        ? {
            kind: "proposal_answer",
            token: input.proposal,
            approve: decision.action === "approve_proposal",
          }
        : { kind: "answer", answer: "clarify" };
    case "edit":
      return generateEdit(
        store,
        provider,
        routes,
        baseline,
        decision.interfacePart,
        decision.intent,
        signal,
        remember,
        beforeStore,
        undefined,
        limits,
        conversation,
      );
    case "data":
      return changeData(
        store,
        provider,
        routes,
        input.workspaceId,
        decision.dataPart,
        decision.intent.language,
        signal,
        beforeStore,
        offerData,
        undefined,
        limits,
        conversation,
      );
    case "mixed": {
      const repairUsage: Partial<Record<RepairClass, number>> = {};
      const edited = await generateEdit(
        store,
        provider,
        routes,
        baseline,
        decision.interfacePart,
        decision.intent,
        signal,
        (context) =>
          remember?.({
            ...context,
            dataPart: decision.dataPart,
            ...(conversation ? { conversation } : {}),
            reply: { ...context.reply, dataPending: true },
          }),
        beforeStore,
        repairUsage,
        limits,
        conversation,
      );
      if (edited.kind === "candidate") return { ...edited, dataPending: true };
      if (edited.kind !== "answer" || edited.answer !== "unchanged") return edited;
      return {
        kind: "mixed_data",
        workspaceId: baseline!.id,
        name: baseline!.title,
        interface: {
          outcome: "unchanged",
          ...(edited.leftOut ? { leftOut: edited.leftOut } : {}),
        },
        data: await changeData(
          store,
          provider,
          routes,
          baseline!.id,
          decision.dataPart,
          decision.intent.language,
          signal,
          beforeStore,
          offerData,
          repairUsage,
          limits,
          conversation,
        ),
      };
    }
  }
  const repairUsage: Partial<Record<RepairClass, number>> = {};
  // A big new tool is made in two passes when the server is told to: its core first (GEN-17).
  const plan = twoPassPlan(decision.intent, twoPass);
  // In the experiment, a new tool that fits no profile, made in one pass, gets checks written from
  // the request by a separate stage before it is made (VER-09). The stage never blocks the tool:
  // with none, or an answer it can't use, the tool is made as it would be without them.
  let acceptance: AcceptanceChecks | undefined;
  if (acceptanceChecks && !decision.intent.profile && !plan) {
    try {
      const written = await writeAcceptance(provider, routes, {
        request: decision.interfacePart,
        language: decision.intent.language,
        timeLimitMs: limits.intent,
        ...(signal ? { signal } : {}),
      });
      if (written.kind === "checks") acceptance = written.acceptance;
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      return { kind: "failed", failure: "provider", message: error.message, findings: [] };
    }
  }
  // The connections the request gives the new tool: the host's choice from the intent (A66, A74).
  const given = toolConnections(store, decision.intent);
  const created = await createTool(provider, routes, {
    request: decision.interfacePart,
    intent: decision.intent,
    allowedConnections: given.allowed,
    connections: given.quoted,
    signal,
    repairUsage,
    ...(plan ? { core: plan } : {}),
    ...(acceptance ? { acceptance } : {}),
    ...(conversation ? { conversation } : {}),
    timeLimits: limits,
  });
  if (created.kind === "cannot")
    // The model's own words, when the plain reason replaced them, stay for the details (GEN-10).
    return {
      kind: "answer",
      answer: "cannot",
      reason: created.reason,
      ...(created.detail ? { findings: [created.detail] } : {}),
    };
  if (created.kind === "failed") {
    return {
      kind: "failed",
      failure: created.failure,
      message: created.failure === "provider" ? created.findings[0]! : CHECKS_FAILED,
      findings: created.findings,
    };
  }
  // A workspace the person opened that has no tool yet becomes this tool's; otherwise a new one.
  beforeStore();
  const hash = saveVersion(store.db, created.artifact);
  const empty = input.workspaceId ? getWorkspace(store, input.workspaceId) : undefined;
  const workspace = store.db.transaction(() => {
    if (empty && empty.currentVersion === null && empty.data === null) {
      renameWorkspace(store, empty.id, created.name);
      describeWorkspace(store, empty.id, created.summary);
      replaceData(store, getWorkspace(store, empty.id)!, created.startingData);
      return getWorkspace(store, empty.id)!;
    }
    return createWorkspace(store, created.name, {
      data: created.startingData,
      description: created.summary,
    });
  });
  const reply = {
    kind: "candidate" as const,
    operation: "create" as const,
    workspaceId: workspace.id,
    hash,
    mountId: candidateMount(hash),
    capabilities: created.artifact.capabilities,
    connections: created.artifact.connections,
    syntheticData: created.artifact.data.defaults,
    // What the person will see when it opens, for the first-sight check (UX-01, A85).
    startingData: created.startingData,
    profile: decision.intent.profile ?? null,
    acceptance: acceptance ?? null,
    expectedDataRevision: workspace.dataRevision,
    name: created.name,
    summary: created.summary,
    ...(created.leftOut ? { leftOut: created.leftOut } : {}),
    ...(plan ? { followUps: plan.later.map((feature) => feature.name) } : {}),
  };
  remember?.({
    reply,
    request: decision.interfacePart,
    intent: decision.intent,
    repairUsage,
    baseVersion: null,
    ...(plan ? { plan } : {}),
  });
  return reply;
}
