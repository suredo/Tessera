import {
  GENERATE_ROUTE,
  SMOKE_REPAIR_ROUTE,
  CONFIRM_DATA_ROUTE,
  FINISH_DATA_ROUTE,
  FOLLOW_UP_ROUTE,
  dataReplySchema,
  generateReplySchema,
  type GenerateReply,
  type GenerateRequest,
  type SmokeRepairRequest,
  type ConfirmDataRequest,
  type FinishDataRequest,
  type FollowUpRequest,
  type DataReply,
  type ConnectionOffer,
} from "@tessera/contracts";
import {
  acceptanceChecks,
  firstSightCheck,
  profileCheck,
  smokeCheck,
  stageCandidate,
  type StagingResult,
} from "@tessera/runtime";
import { HostError, isRefusal, problemText, type Send } from "./host-api.ts";
import { t } from "./i18n/translate.ts";
import type { RequestControl } from "./request-control.ts";

// The host app's side of a request (GEN-01): the server carries it out as far as a candidate, and
// the app stages the candidate behind the smoke check (RUN-03, VER-02), and the behavior check of
// the profile it fits (VER-03), before the server activates it (DATA-10). What the person reads is
// composed here from what happened, never claiming a step that didn't succeed (GEN-08).

/** Asks the server to carry out a request; resolves with what came of it. */
export async function askToGenerate(
  request: GenerateRequest,
  send: Send = (url, init) => fetch(url, init),
): Promise<GenerateReply> {
  return askForCandidate(GENERATE_ROUTE, request, send);
}

/** Reports the failed candidate to the server for its one smoke repair (GEN-09). */
export async function askToRepairSmoke(
  request: SmokeRepairRequest,
  send: Send = (url, init) => fetch(url, init),
): Promise<GenerateReply> {
  return askForCandidate(SMOKE_REPAIR_ROUTE, request, send);
}

export const askToConfirmData = (
  request: ConfirmDataRequest,
  send?: Send,
): Promise<GenerateReply> =>
  askForCandidate(CONFIRM_DATA_ROUTE, request, send ?? ((url, init) => fetch(url, init)));

export async function askToFinishData(request: FinishDataRequest, send?: Send): Promise<DataReply> {
  const reply = await askForCandidate(
    FINISH_DATA_ROUTE,
    request,
    send ?? ((url, init) => fetch(url, init)),
  );
  const checked = dataReplySchema.safeParse(reply);
  if (!checked.success) throw new HostError(t("app.unreadable"));
  return checked.data;
}

/** Asks for a big tool's next feature once the version before it is active (GEN-17). */
export const askToFollowUp = (request: FollowUpRequest, send?: Send): Promise<GenerateReply> =>
  askForCandidate(FOLLOW_UP_ROUTE, request, send ?? ((url, init) => fetch(url, init)));

async function askForCandidate(
  route: string,
  request:
    // A follow-up asks the way finishing data does: the same shape (GEN-17).
    GenerateRequest | SmokeRepairRequest | ConfirmDataRequest | FinishDataRequest,
  send: Send,
): Promise<GenerateReply> {
  const response = await send(route, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  if (!response.ok) {
    const said = await response.text().catch(() => "");
    throw new HostError(
      said && response.status < 500 ? said : t("request.failedPlain"),
      response.status,
    );
  }
  const reply = generateReplySchema.safeParse(await response.json().catch(() => undefined));
  if (!reply.success) throw new HostError(t("app.unreadable"));
  return reply.data;
}

/** What the app shows after a request, and what to open. */
export type RequestOutcome = {
  message: string;
  /** The workspace to open: the new tool's, once it is active. */
  openWorkspaceId?: string;
  /** A saved tool the request asked for: the person chooses Continue or Use again (GEN-18). */
  savedToolId?: string;
  dataChanged?: boolean;
  reloadData?: boolean;
  dataOffer?: Extract<GenerateReply, { kind: "data_confirmation" }> & { interfaceMessage?: string };
  /** A connection the request needs, for the person to add and go on, or not (A104). */
  connectionOffer?: ConnectionOffer;
  /**
   * The last version the request activated, and its workspace: what its reply keeps (A107). None
   * when it activated nothing, or when it can't be known, such as a lost activation answer.
   */
  madeVersion?: { workspaceId: string; number: number };
};

/** Keep verified interface facts when later entries are refused, cancelled or uncertain. */
export function withInterfaceOutcome(
  interfaceMessage: string | undefined,
  outcome: RequestOutcome,
  failure?: string,
): RequestOutcome {
  if (!interfaceMessage) return outcome;
  return {
    ...outcome,
    message: `${interfaceMessage}\n${failure ? t("request.mixedEntryFailed", { reason: failure }) : outcome.message}`,
    ...(outcome.dataOffer ? { dataOffer: { ...outcome.dataOffer, interfaceMessage } } : {}),
  };
}

/**
 * Sends the person's choice on reviewed entry changes, keeping the confirmed interface fact. A
 * refusal the server made itself applied nothing: after Cancel it says the request stopped, and
 * otherwise its own words say why. Only a lost reply leaves the entries uncertain, to be reloaded.
 */
export async function confirmDataChoice(
  token: string,
  approve: boolean,
  interfaceMessage: string | undefined,
  control?: RequestControl,
  send?: Send,
): Promise<RequestOutcome> {
  try {
    const pending = askToConfirmData({ token, approve }, send);
    const reply = await (control ? control.wait(pending) : pending);
    return withInterfaceOutcome(
      interfaceMessage,
      dataOutcome(reply),
      reply.kind === "failed" ? reply.message : undefined,
    );
  } catch (error) {
    if (isRefusal(error))
      return control?.stopped
        ? withInterfaceOutcome(interfaceMessage, { message: t("request.stopped") })
        : withInterfaceOutcome(interfaceMessage, { message: error.message }, error.message);
    return {
      message: interfaceMessage
        ? t("request.mixedUnknown", { interfaceMessage })
        : t("request.dataUnknown"),
      reloadData: true,
    };
  }
}

/**
 * A made or changed tool's message, with what it leaves out because no tool here can do it, as
 * the model said it (GEN-08): a smaller tool is never presented as the whole request.
 */
export const withLeftOut = (message: string, leftOut: readonly string[] | undefined) =>
  leftOut?.length
    ? t("request.leftOut", {
        message,
        parts: leftOut.map((part) => part.replace(/[.\s]+$/, "")).join("; "),
      })
    : message;

/** What a request needs from a service none of the person's connections reaches, in plain words (A104). */
export const connectionOfferText = (offer: ConnectionOffer): string =>
  t("request.connectionOffer", {
    purpose: offer.purpose.replace(/[.\s]+$/, ""),
    service: offer.service,
    address: offer.origins.join(", "),
  });

/** Data success is reported only after its transaction, never for a proposed patch. */
export function dataOutcome(reply: GenerateReply): RequestOutcome {
  if (reply.kind === "mixed_data") {
    const message =
      reply.interface.outcome === "updated"
        ? withLeftOut(
            t("request.edited", { name: reply.name, summary: reply.interface.summary }),
            reply.interface.leftOut,
          )
        : withLeftOut(t("request.unchanged"), reply.interface.leftOut);
    return {
      ...withInterfaceOutcome(
        message,
        dataOutcome(reply.data),
        reply.data.kind === "failed" ? reply.data.message : undefined,
      ),
      openWorkspaceId: reply.workspaceId,
    };
  }
  if (reply.kind === "data_changed")
    return {
      message: t(reply.count === 1 ? "request.dataChangedOne" : "request.dataChanged", {
        name: reply.name,
        count: reply.count,
        summary: reply.summary,
      }),
      openWorkspaceId: reply.workspaceId,
      dataChanged: true,
    };
  if (reply.kind === "data_confirmation")
    return { message: t("request.dataReview"), dataOffer: reply };
  if (reply.kind === "answer") {
    switch (reply.answer) {
      case "data_unchanged":
        return { message: t("request.dataUnchanged") };
      case "data_cancelled":
        return { message: t("request.dataCancelled") };
      case "data_stale":
        return { message: t("request.dataStale") };
      case "data_clarify":
        return { message: t("request.dataClarify") };
      case "data_cannot":
        return { message: t("request.dataCannot", { reason: reply.reason ?? "" }) };
    }
  }
  return {
    message:
      reply.kind === "failed"
        ? t("request.failed", { message: reply.message })
        : t("request.failedPlain"),
  };
}

export type RequestDeps = {
  generate: (request: GenerateRequest) => Promise<GenerateReply>;
  repairSmoke: (request: SmokeRepairRequest) => Promise<GenerateReply>;
  finishData: (request: FinishDataRequest) => Promise<DataReply>;
  followUp: (request: FollowUpRequest) => Promise<GenerateReply>;
  stage: (options: Parameters<typeof stageCandidate>[0]) => Promise<StagingResult>;
  /** Confirms or cancels reviewed entry changes, as the review's buttons do; `confirmDataChoice` by default. */
  confirm?: typeof confirmDataChoice;
};

const defaultDeps: RequestDeps = {
  generate: (r) => askToGenerate(r),
  repairSmoke: (r) => askToRepairSmoke(r),
  finishData: (r) => askToFinishData(r),
  followUp: (r) => askToFollowUp(r),
  stage: stageCandidate,
};

/**
 * The longest delay a browser timer keeps: a longer one overflows and fires at once (L-82). The
 * server still enforces the deadline, refusing activation after it, so a browser whose clock is
 * far behind the server's only waits longer, and never cancels at once.
 */
export const LONGEST_TIMER_MS = 2_147_483_647;

async function stageRequest(
  reply: Extract<GenerateReply, { kind: "candidate" }>,
  deps: RequestDeps,
  control?: RequestControl,
): Promise<StagingResult> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  control?.controller.signal.addEventListener("abort", stop, { once: true });
  if (control?.stopped || Date.now() >= reply.activation.expiresAt) controller.abort();
  const timer = setTimeout(
    () => controller.abort(),
    Math.min(LONGEST_TIMER_MS, Math.max(0, reply.activation.expiresAt - Date.now())),
  );
  try {
    return await deps.stage({
      candidate: {
        mountId: reply.mountId,
        hash: reply.hash,
        capabilities: reply.capabilities,
        connections: reply.connections,
        syntheticData: reply.syntheticData,
        ...(reply.startingData ? { startingData: reply.startingData } : {}),
      },
      workspaceId: reply.workspaceId,
      expectedDataRevision: reply.expectedDataRevision,
      activationToken: reply.activation.token,
      // The profile's behavior check after the smoke check, when the tool fits one (VER-03); or,
      // in the experiment, the checks the server wrote from the request, one each (VER-09).
      checks: [
        smokeCheck(),
        // A new tool, as the person will first see it (UX-01, A85).
        ...(reply.startingData ? [firstSightCheck(reply.syntheticData, reply.startingData)] : []),
        ...(reply.profile ? [profileCheck(reply.profile)] : []),
        ...(reply.acceptance ? acceptanceChecks(reply.acceptance) : []),
      ],
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    control?.controller.signal.removeEventListener("abort", stop);
  }
}

/** Entry changes waiting for review in the open workspace, which a request may answer in words. */
export type WaitingProposal = { token: string; interfaceMessage?: string };

/** Carries out a request from the chat, and says what happened in plain words (GEN-08). */
export async function carryOut(
  request: string,
  workspaceId: string | null,
  deps: RequestDeps = defaultDeps,
  onInterfaceApplied?: (workspaceId: string) => Promise<void>,
  control?: RequestControl,
  proposal?: WaitingProposal,
): Promise<RequestOutcome> {
  const stopped = (): RequestOutcome => ({ message: t("request.stopped") });
  const reviewed = (outcome: RequestOutcome): RequestOutcome =>
    control?.stopped && outcome.dataOffer
      ? {
          ...withInterfaceOutcome(outcome.dataOffer.interfaceMessage, stopped()),
          openWorkspaceId: outcome.openWorkspaceId,
        }
      : outcome;
  const wait = <T>(pending: Promise<T>) => (control ? control.wait(pending) : pending);
  let reply: GenerateReply;
  let controlToken: string | undefined;
  try {
    controlToken = control ? await control.wait(control.start()) : undefined;
  } catch (error) {
    if (control?.stopped) return stopped();
    if (isRefusal(error)) throw error;
    // Generation is never sent without a registered control.
    return { message: t("request.failedPlain") };
  }
  if (control?.stopped) return stopped();
  try {
    reply = await wait(
      deps.generate({
        request,
        ...(workspaceId ? { workspaceId } : {}),
        ...(controlToken ? { controlToken } : {}),
        ...(proposal && workspaceId ? { proposal: proposal.token } : {}),
      }),
    );
  } catch (error) {
    if (!control) throw error;
    if (isRefusal(error)) {
      if (control.stopped) return stopped();
      throw error;
    }
    return { message: t("request.requestUnknown"), reloadData: true };
  }
  // The checks whose one repair this candidate has had: the smoke check's and the behavior check's
  // are separate (GEN-09).
  let repaired = new Set<"smoke" | "behavior">();
  let mixed = false;
  // A big tool made in two passes (GEN-17): what has been said of the versions already active,
  // the feature being added now, and the tool's workspace.
  const said: string[] = [];
  let feature: string | undefined;
  let made: string | undefined;
  let addedLast = false;
  // A lost activation answer: the version may be active, so it is never said as not added.
  let uncertain = false;
  // The last version activated, whatever happens after it (A107).
  let madeVersion: RequestOutcome["madeVersion"];
  const looped = await loop();
  const outcome = madeVersion ? { ...looped, madeVersion } : looped;
  if (said.length === 0) return outcome;
  // The core and each feature already added stand; the one being added now is said as it went.
  const last = addedLast
    ? outcome.message
    : t(uncertain ? "request.followUpUncertain" : "request.followUpNotAdded", {
        feature: feature!,
        message: outcome.message,
      });
  return { ...outcome, message: [...said, last].join("\n"), openWorkspaceId: made };

  async function loop(): Promise<RequestOutcome> {
    for (;;) {
      switch (reply.kind) {
        // The request approved or declined the waiting changes: the same route as the review's
        // buttons, with its checks and revision guards (DATA-02).
        case "proposal_answer":
          if (reply.token !== proposal?.token) return { message: t("request.failedPlain") };
          return (deps.confirm ?? confirmDataChoice)(
            reply.token,
            reply.approve,
            proposal.interfaceMessage,
            control,
          );
        case "data_changed":
        case "data_confirmation":
        case "mixed_data":
          return reviewed(dataOutcome(reply));
        case "candidate": {
          if (control?.stopped) return stopped();
          mixed ||= reply.dataPending === true;
          let staged: StagingResult;
          try {
            staged = await wait(stageRequest(reply, deps, control));
          } catch {
            // Activation may have committed before its response was lost (GEN-08, DATA-10).
            uncertain = true;
            return { message: t("request.activationUnknown"), reloadData: true };
          }
          if (staged.outcome === "activated") {
            if (staged.version)
              madeVersion = { workspaceId: reply.workspaceId, number: staged.version };
            if (reply.dataPending) {
              const interfaceMessage = withLeftOut(
                t("request.edited", { name: reply.name, summary: reply.summary }),
                reply.leftOut,
              );
              try {
                await onInterfaceApplied?.(reply.workspaceId);
                if (control?.stopped)
                  return {
                    ...withInterfaceOutcome(interfaceMessage, stopped()),
                    openWorkspaceId: reply.workspaceId,
                  };
                return reviewed(
                  dataOutcome({
                    kind: "mixed_data",
                    workspaceId: reply.workspaceId,
                    name: reply.name,
                    interface: {
                      outcome: "updated",
                      summary: reply.summary,
                      ...(reply.leftOut ? { leftOut: reply.leftOut } : {}),
                    },
                    data: await wait(
                      deps.finishData({
                        workspaceId: reply.workspaceId,
                        hash: reply.hash,
                        token: reply.activation.token,
                      }),
                    ),
                  }),
                );
              } catch (error) {
                if (isRefusal(error))
                  return {
                    ...(control?.stopped
                      ? withInterfaceOutcome(interfaceMessage, stopped())
                      : withInterfaceOutcome(interfaceMessage, { message: "" }, error.message)),
                    openWorkspaceId: reply.workspaceId,
                  };
                return {
                  message: t("request.mixedUnknown", { interfaceMessage }),
                  openWorkspaceId: reply.workspaceId,
                  reloadData: true,
                };
              }
            }
            const message = withLeftOut(
              feature
                ? t("request.followUpAdded", { feature, summary: reply.summary })
                : t(reply.operation === "edit" ? "request.edited" : "request.made", {
                    name: reply.name,
                    summary: reply.summary,
                  }),
              reply.leftOut,
            );
            if (!reply.followUps?.length) {
              if (feature) addedLast = true;
              return { message, openWorkspaceId: reply.workspaceId };
            }
            // More to come: this version stands and is shown, and the next feature is asked for.
            said.push(message);
            made = reply.workspaceId;
            // The feature asked for next, named before anything can stop it (GEN-08).
            feature = reply.followUps[0]!;
            try {
              await onInterfaceApplied?.(reply.workspaceId);
            } catch (error) {
              // What stands is still said; the next feature wasn't asked for.
              return { message: problemText(error), reloadData: true };
            }
            if (control?.stopped) return stopped();
            try {
              reply = await wait(
                deps.followUp({
                  workspaceId: reply.workspaceId,
                  hash: reply.hash,
                  token: reply.activation.token,
                }),
              );
            } catch (error) {
              if (isRefusal(error))
                return control?.stopped ? stopped() : { message: error.message };
              return { message: t("request.requestUnknown"), reloadData: true };
            }
            repaired = new Set();
            continue;
          }
          if (control?.stopped) return stopped();
          if (Date.now() >= reply.activation.expiresAt) return { message: t("request.timedOut") };
          if (staged.outcome === "check-failed") {
            // A check from the request is repaired as a behavior check is: the tool doesn't do what
            // a check it was told about expects (VER-09, GEN-09).
            const behaves =
              staged.check === "behavior" ||
              staged.check === "acceptance" ||
              staged.check === "first-sight";
            const failure = behaves ? "behavior" : "smoke";
            if (
              !repaired.has(failure) &&
              (staged.check === "smoke" || staged.check === "start" || behaves)
            ) {
              repaired.add(failure);
              try {
                reply = await wait(
                  deps.repairSmoke({
                    workspaceId: reply.workspaceId,
                    hash: reply.hash,
                    token: reply.activation.token,
                    findings: [staged.reason],
                    failure,
                  }),
                );
              } catch (error) {
                if (isRefusal(error)) {
                  if (control?.stopped) return stopped();
                  // Past the core, what stands is still said, with this feature not added.
                  if (said.length > 0) return { message: error.message };
                  throw error;
                }
                return { message: t("request.requestUnknown"), reloadData: true };
              }
              continue;
            }
            // No repair is left for this candidate: the server can let its continuation go.
            void control?.release();
            return {
              message: t(
                reply.operation === "edit" ? "request.editCheckFailed" : "request.checkFailed",
              ),
            };
          }
          return { message: t("request.refused", { message: staged.message }) };
        }
        case "answer":
          switch (reply.answer) {
            case "clarify":
              return { message: t("request.clarify") };
            case "unsupported":
              return { message: t("request.unsupported") };
            case "cannot":
              return { message: t("request.cannot", { reason: reply.reason ?? "" }) };
            case "ask_to_split":
              return { message: t("request.split") };
            case "not_yet":
              return { message: t("request.notYet") };
            case "unchanged":
              // The model's own reason, such as that the tool already does it (GEN-08).
              return {
                message: withLeftOut(
                  !mixed && reply.reason
                    ? t("request.unchangedBecause", { reason: reply.reason })
                    : t(mixed ? "request.mixedKept" : "request.unchanged"),
                  reply.leftOut,
                ),
              };
            case "stale":
              return { message: t("request.stale") };
            case "data_unchanged":
            case "data_cancelled":
            case "data_stale":
            case "data_clarify":
            case "data_cannot":
              return dataOutcome(reply);
          }
          break;
        case "open_saved":
          return { message: "", savedToolId: reply.savedToolId };
        // A question or an idea, answered in words: nothing was built or changed (GEN-19).
        case "discussion":
          return { message: reply.answer };
        // The request needs a service none of the person's connections reaches: nothing was
        // built, and the connection it needs is said, for the person to add (A104).
        case "connection_offer":
          return { message: connectionOfferText(reply.offer), connectionOffer: reply.offer };
        case "failed":
          // A failed reply applied nothing; after Cancel it is the stop the person asked for, not
          // something that went wrong (GEN-08, GEN-12; the M2 live run's J6).
          if (control?.stopped) return stopped();
          return { message: t("request.failed", { message: reply.message }) };
      }
      return { message: t("request.failedPlain") };
    }
  }
}
