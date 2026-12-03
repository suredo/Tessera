import type {
  Connection,
  ConnectionInput,
  SavedTool,
  SetupReport,
  Trash as TrashList,
  Workspace,
} from "@tessera/contracts";
import { useEffect, useRef, useState } from "react";
import { exportArchive, importArchive, saveFile } from "./archives.ts";
import { Chat } from "./Chat.tsx";
import { Connections } from "./Connections.tsx";
import { useChat, type ShownMessage } from "./chat.ts";
import { ask, HostError, problemText } from "./host-api.ts";
import { t } from "./i18n/translate.ts";
import { History } from "./History.tsx";
import { ImportFile } from "./ImportFile.tsx";
import { Library } from "./Library.tsx";
import { checkSetup, chooseProvider, runProbe } from "./setup.ts";
import { SetupNotice, Status, ThisComputer } from "./Status.tsx";
import {
  carryOut,
  confirmDataChoice,
  withInterfaceOutcome,
  type RequestOutcome,
} from "./generate.ts";
import { DataChangeOffer } from "./DataChangeOffer.tsx";
import { Details } from "./Details.tsx";
import { RequestControl, settleWithin } from "./request-control.ts";
import { RequestBox, RequestProgress } from "./RequestBox.tsx";
import { Split, type PanelTab } from "./Split.tsx";
import { useRequestProgress, type Progress } from "./progress.ts";
import { ToolPanel } from "./ToolPanel.tsx";
import { Trash } from "./Trash.tsx";
import { Workspaces } from "./Workspaces.tsx";
import { WorkspaceActions } from "./WorkspaceActions.tsx";
import { WorkspaceDrawer } from "./WorkspaceDrawer.tsx";
import { HostIcon } from "./HostIcon.tsx";
import { ConnectionOffer } from "./ConnectionOffer.tsx";
import { MediaAddressOffer } from "./MediaAddressOffer.tsx";

// The host's main screen (APP-01, APP-02, APP-03): workspaces in a modal drawer over the open
// workspace's chat and tool. With no workspaces it invites the person to describe what they need, with no
// example tools (A12). A request's reply is said in the chat, kept with its workspace (ADR 0011);
// the notice says what the person's other actions did.

/** The first-run screen, shown while there are no workspaces (APP-02). */
type EmptyProps = {
  notice?: string;
  onTrash?: () => void;
  /** Imports a file, such as work brought from another computer (APP-06). */
  onImport?: (file: File) => Promise<void>;
  /** The setup check, and opening the status screen (PLAT-03, APP-07). */
  setup?: SetupReport | null;
  /** Why the check couldn't be made, or "". */
  setupProblem?: string;
  /** Opens Settings: the setup check and the connections, which can be added before any tool (CAP-02, A101). */
  onSettings?: () => void;
  /** Carries out a request; offered only once the setup check passes (PLAT-03). */
  onRequest?: (request: string) => Promise<void>;
  /** True while a request runs. */
  requesting?: boolean;
  /** The running request's stage and elapsed time (GEN-16). */
  progress?: Progress;
  /** Stops the running request, from Stop in Send's place (A108). */
  onStop?: () => void;
  stopping?: boolean;
  stoppable?: boolean;
  cancelControl?: React.ReactNode;
  /** A connection the request needs, offered to add and go on (A104). */
  connectionOffer?: React.ReactNode;
  /** The details view, for requests that made no tool (APP-09, GEN-10). */
  details?: React.ReactNode;
  /** What was asked and answered here, with no workspace to keep it in (APP-01). */
  chat?: readonly ShownMessage[];
};

export function EmptyState({
  notice = "",
  onTrash,
  onImport,
  setup = null,
  setupProblem = "",
  onSettings,
  onRequest,
  requesting = false,
  progress,
  onStop,
  stopping = false,
  stoppable = true,
  cancelControl,
  connectionOffer,
  details,
  chat = [],
}: EmptyProps) {
  // Before setup passes the field shows but takes nothing, and the notice says what is missing
  // (A100); while the check runs, it is only off.
  const notReady = (setup !== null && !setup.ready) || (setup === null && setupProblem !== "");
  // Once something was asked here, the screen is that conversation, the field at the bottom
  // (i-start-working, A100); the invitation and the other places step aside, as the drawer has them.
  const talking = chat.length > 0 || requesting;
  const field = onRequest && (
    <RequestBox
      size="large"
      working={requesting}
      disabled={!setup?.ready}
      progress={progress}
      onRequest={onRequest}
      {...(onStop ? { onStop } : {})}
      stopping={stopping}
      stoppable={stoppable}
      showProgress={!talking}
    />
  );
  if (talking) {
    return (
      <main className="first-run talking">
        <div className="first-run-column">
          <h1 className="visually-hidden">{t("home.heading")}</h1>
          <Chat messages={chat}>
            {requesting && (
              <div className="first-run-working">
                <span className="chat-speaker">{t("chat.tessera")}</span>
                <RequestProgress working progress={progress} />
              </div>
            )}
            {cancelControl}
            {connectionOffer}
            {/* Its details, such as why a request failed, as a quiet link (APP-09, A103). */}
            {details}
          </Chat>
          <p role="status" className="first-run-notice">
            {notice}
          </p>
          <div className="first-run-dock">
            {onSettings && notReady && (
              <SetupNotice report={setup} problem={setupProblem} onOpen={onSettings} />
            )}
            {field}
          </div>
        </div>
      </main>
    );
  }
  return (
    <main className="first-run">
      <div className="first-run-column">
        <div className="first-run-welcome">
          <span className="first-run-mark">
            <HostIcon name="leaf" />
          </span>
          <h1>{t("home.heading")}</h1>
          <p>{t("home.intro")}</p>
        </div>
        {onSettings && notReady && (
          <SetupNotice report={setup} problem={setupProblem} onOpen={onSettings} />
        )}
        {field}
        {/* Such as the trash notice after the last workspace is deleted. */}
        <p role="status" className="first-run-notice">
          {notice}
        </p>
        {cancelControl}
        <nav className="first-run-places" aria-label={t("home.places")}>
          {onImport && <ImportFile onImport={onImport} icon={<HostIcon name="import" />} />}
          {/* What was deleted can still come back from here (DATA-09). */}
          {onTrash && (
            <button type="button" onClick={onTrash}>
              <HostIcon name="trash" />
              {t("home.trash")}
            </button>
          )}
          {onSettings && (
            <button type="button" onClick={onSettings}>
              <HostIcon name="settings" />
              {t("nav.settings")}
            </button>
          )}
        </nav>
      </div>
    </main>
  );
}

/**
 * The sections shown in place of the first-run screen when there are no workspaces: its chat is
 * not on screen there, so a reply is said in the notice. One list for both, so they can't drift.
 */
const outsideChat = (view: string) => view === "trash" || view === "settings" || view === "library";

/** How long a request waits for the turn before it to be kept in the chat, at most (A62). */
const KEEP_WAIT_MS = 3_000;

// The conversation panel's tab is kept for this browser tab too (A105).
const TAB_KEY = "tessera.panelTab";
const readTab = () => {
  try {
    return sessionStorage.getItem(TAB_KEY);
  } catch {
    return null;
  }
};
const rememberTab = (tab: PanelTab) => {
  try {
    sessionStorage.setItem(TAB_KEY, tab);
  } catch {
    // Storage can be off; the tab still works, it just isn't remembered.
  }
};

// Which workspace is open is kept for this tab, so a reload opens it again (UX-07).
const OPEN_KEY = "tessera.openWorkspace";
const remembered = () => {
  try {
    return sessionStorage.getItem(OPEN_KEY);
  } catch {
    return null;
  }
};
const remember = (id: string | null) => {
  try {
    if (id) sessionStorage.setItem(OPEN_KEY, id);
    else sessionStorage.removeItem(OPEN_KEY);
  } catch {
    // Storage can be off; the app still works, it just doesn't remember.
  }
};

// The most recently used first: opened or changed, whichever is later (APP-03).
const byUse = (list: readonly Workspace[], used: Record<string, string>) =>
  [...list].sort((a, b) => (used[b.id] ?? b.updatedAt).localeCompare(used[a.id] ?? a.updatedAt));

// A list from the server, in the order already shown: rows keep their place while the person
// works, so nothing moves under a click or takes the keyboard focus with it. New ones come first.
const inPlace = (shown: readonly Workspace[] | null, list: readonly Workspace[]) => {
  const place = new Map((shown ?? []).map((w, index) => [w.id, index]));
  return [...list].sort((a, b) => (place.get(a.id) ?? -1) - (place.get(b.id) ?? -1));
};

export function App() {
  const drawer = useRef<HTMLDialogElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = () => {
    drawer.current?.close();
    setDrawerOpen(false);
  };
  const openDrawer = () => {
    if (!drawer.current?.open) drawer.current?.showModal();
    setDrawerOpen(true);
  };
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  const [savedTools, setSavedTools] = useState<SavedTool[]>([]);
  const [lastUsed, setLastUsed] = useState<Record<string, string>>({});
  const [openId, setOpenId] = useState<string | null>(remembered);
  const [notice, setNotice] = useState("");
  // The open workspace's chat, and what was said with none open (APP-01, APP-03).
  const chat = useChat(openId);
  const [view, showView] = useState<"workspaces" | "library" | "trash" | "settings">("workspaces");
  // The connections, loaded each time their section opens (CAP-02); null until they are.
  const [connections, setConnections] = useState<Connection[] | null>(null);
  // The tool taking the chat's place too (APP-01); only an open tool can, and only beside a chat.
  const [expanded, setExpanded] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  // History's panel, which a narrow header opens from More instead of its own button.
  // The conversation panel's tab (A105), kept for the tab, so a reload shows the same one.
  const [panelTab, setPanelTabState] = useState<PanelTab>(() =>
    readTab() === "history" ? "history" : "conversation",
  );
  const setPanelTab = (next: PanelTab) => {
    setPanelTabState(next);
    rememberTab(next);
  };
  // The header's History, and More's on a narrow panel: the conversation panel, on History, which
  // takes the focus; closing it gives the focus back to what opened it.
  const historyOpener = useRef<HTMLElement | null>(null);
  const [focusTab, setFocusTab] = useState(0);
  const openHistory = (from: HTMLElement | null) => {
    historyOpener.current = from;
    setPanelTab("history");
    setExpanded(false);
    setChatOpen(true);
    setFocusTab((n) => n + 1);
  };
  // The setup check (PLAT-03): until it passes, nothing that needs the model is offered.
  const [setup, setSetup] = useState<SetupReport | null>(null);
  // A request running, and a saved tool a request matched, waiting for the person's choice.
  const [requesting, setRequesting] = useState(false);
  const control = useRef<RequestControl | null>(null);
  const [stopping, setStopping] = useState(false);
  // A stopped request's outcome is shown while the lists still refresh; Cancel has nothing left to do.
  const [settled, setSettled] = useState(false);
  const [cancelProblem, setCancelProblem] = useState("");
  const [dataOffer, setDataOffer] = useState<RequestOutcome["dataOffer"]>();
  // Where a link between a reply and its version points, in which workspace, and when it was
  // followed, so following it again shows it again (A107).
  const [linkedVersion, setLinkedVersion] = useState<{
    workspaceId: string;
    version: number;
    asked: number;
  }>();
  const [linkedMessage, setLinkedMessage] = useState<{
    workspaceId: string;
    number: number;
    asked: number;
  }>();
  // A connection the last request needs, with that request and the workspace it was asked in (none
  // on the first run), to ask again there once it is added (A104). It is offered only while that
  // workspace is open, and goes when the person opens another (#455 review).
  // The address a running tool's player was blocked from, offered for its own connection (A110),
  // and those the person said Not now to, by workspace, so the tool's next try isn't asked again.
  const [mediaOffer, setMediaOffer] = useState<{
    workspaceId: string;
    connection: string;
    origin: string;
  } | null>(null);
  const declinedMedia = useRef(new Set<string>());
  const [connectionOffer, setConnectionOffer] = useState<{
    offer: NonNullable<RequestOutcome["connectionOffer"]>;
    request: string;
    workspaceId: string | null;
  } | null>(null);
  // The last turn on its way to being kept: the next request waits for it, so the server reads it
  // as the conversation before that request (A62).
  const keeping = useRef<Promise<void>>(Promise.resolve());
  // Stage and elapsed time while the request runs, until a cancel has settled it (GEN-16).
  const progress = useRequestProgress(control, requesting && !settled);
  // Whose chat is on screen: the open workspace's on the workspaces, the first-run screen's (null)
  // in their place, and none (undefined) on the other screens or behind an expanded tool.
  // A host control, so it needs no model: an open tool beside its chat can expand, setup or not.
  const toolExpanded = expanded && !!workspaces?.find((w) => w.id === openId)?.currentVersion;
  // An expanded tool takes the chat's place, so its chat is not on screen then.
  const chatShown: string | null | undefined =
    workspaces?.length === 0
      ? outsideChat(view)
        ? undefined
        : null
      : view === "workspaces" && chatOpen && !toolExpanded
        ? openId
        : undefined;
  // A reply is said in its workspace's chat, and in the notice too, so it reaches the person
  // wherever they are. The notice leaves it out while that chat is on screen, and drops it when
  // the person moves on from that chat, so it is never on the page twice (APP-01, GEN-08).
  const [replyNotice, setReplyNotice] = useState<{ text: string; target: string | null } | null>(
    null,
  );
  const replyInView =
    replyNotice !== null && chatShown !== undefined && replyNotice.target === chatShown;
  const shownNotice = replyInView && notice === replyNotice.text ? "" : notice;
  // Moving on from the chat that showed the reply: it has been read there, so the notice drops it.
  const movingOn = () => {
    if (!replyInView || !replyNotice) return;
    setNotice((shown) => (shown === replyNotice.text ? "" : shown));
    setReplyNotice(null);
  };
  const setView = (next: typeof view) => {
    movingOn();
    showView(next);
    // The connections are loaded each time Settings opens; adding and removing reload them.
    if (next === "settings") void loadConnections();
  };
  const tellReply = (text: string, target: string | null) => {
    setNotice(text);
    setReplyNotice({ text, target });
  };
  const cancelRequest = async () => {
    const owner = control.current;
    if (!owner || stopping) return;
    setStopping(true);
    setCancelProblem("");
    // A waiting review has no active carryOut to settle it; discard its local proposal now.
    if (!requesting) {
      setDataOffer(undefined);
      const said = withInterfaceOutcome(dataOffer?.interfaceMessage, {
        message: t("request.stopped"),
      }).message;
      // The review's own workspace, wherever the person is now (APP-03).
      const reviewed = dataOffer?.workspaceId ?? openId;
      void chat.said(reviewed, said);
      tellReply(said, reviewed);
    }
    try {
      const confirmed = await owner.cancel();
      if (control.current === owner && !confirmed && requesting)
        setCancelProblem(t("request.cancelUnknown"));
    } catch {
      if (control.current === owner) setCancelProblem(t("request.cancelUnknown"));
    }
  };
  // A running request is stopped from Stop, in Send's place, on a screen with the ask bar (A108).
  // Settings, the trash and My tools have none, so Cancel stays here; and so it does for changes
  // waiting for review, with no request running, as Send is still how the person answers them.
  const stoppable = requesting && !settled;
  const askBarShown =
    !outsideChat(view) && (workspaces?.length === 0 || (view === "workspaces" && !!setup?.ready));
  const cancelControl = (stoppable || dataOffer) && (
    <div className="request-control">
      {(!stoppable || !askBarShown) && (
        <button type="button" disabled={stopping} onClick={() => void cancelRequest()}>
          {t("request.cancel")}
        </button>
      )}
      <p role="status">{cancelProblem || (stopping ? t("request.stopping") : "")}</p>
    </div>
  );
  const [offer, setOffer] = useState<{ id: string; name: string } | null>(null);

  // Why the last check couldn't be made, such as the server not answering; "" when it was.
  const [setupProblem, setSetupProblem] = useState("");
  const message = problemText;
  const [trash, setTrash] = useState<TrashList | null>(null);
  // Moved on after a restore or an undo, so the tool starts again with the changed data.
  const [reloads, setReloads] = useState(0);
  // Moved on by each change the running tool saves, so the history shows it at once (APP-05).
  const [toolChanges, setToolChanges] = useState(0);
  // Moved on by every request that settles, whatever it changed, so open details load again.
  const [settledRequests, setSettledRequests] = useState(0);
  // Moved on when the person allows a tool's changes through a connection, so open details show
  // the permission and its Take back at once (A72).
  const [connectionUses, setConnectionUses] = useState(0);

  const refresh = async () => {
    const [list, library, deleted] = await Promise.all([
      ask("workspaces.list", {}),
      ask("library.list", {}),
      ask("trash.list", {}),
    ]);
    setTrash(deleted);
    const ordered = inPlace(workspaces, list.workspaces);
    setWorkspaces(ordered);
    setLastUsed(list.lastUsed);
    setSavedTools(library.savedTools);
    return ordered;
  };
  const report = (error: unknown) => setNotice(t("app.problem", { message: problemText(error) }));
  const loadConnections = async () => {
    try {
      setConnections((await ask("connections.list", {})).connections);
    } catch (error) {
      report(error);
    }
  };
  // Why the first load of the lists failed, "" while none has; trying again moves `opening` on.
  const [openProblem, setOpenProblem] = useState("");
  const [opening, setOpening] = useState(0);

  // Each setup answer is numbered when asked for, and only the newest asked is shown: a check
  // still running when the person chooses another program must never put the old program back
  // on the screen (CLI-01, PLAT-03).
  const setupAsked = useRef(0);
  const newestSetup = async (load: () => Promise<SetupReport>): Promise<void> => {
    const asked = ++setupAsked.current;
    const loaded = await load();
    if (asked === setupAsked.current) {
      setSetup(loaded);
      setSetupProblem("");
    }
  };

  // The setup check on start (PLAT-03); the status screen runs it again on request.
  useEffect(() => {
    let current = true;
    const asked = ++setupAsked.current;
    checkSetup().then(
      (report) => current && asked === setupAsked.current && setSetup(report),
      (error: unknown) =>
        current && asked === setupAsked.current && setSetupProblem(message(error)),
    );
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;
    Promise.all([ask("workspaces.list", {}), ask("library.list", {}), ask("trash.list", {})]).then(
      ([list, library, deleted]) => {
        if (!current) return;
        setTrash(deleted);
        const ordered = byUse(list.workspaces, list.lastUsed);
        setWorkspaces(ordered);
        setLastUsed(list.lastUsed);
        setSavedTools(library.savedTools);
        // Open the remembered workspace if it is still there, or else the most recently used one.
        const start = ordered.find((w) => w.id === remembered()) ?? ordered[0];
        setOpenId(start?.id ?? null);
      },
      // Not a dead end: the person is told plainly and can try again (#217).
      (error: unknown) => {
        if (current) setOpenProblem(problemText(error));
      },
    );
    return () => {
      current = false;
    };
  }, [opening]);

  // Opening a workspace is using it (APP-03), whether the person picked it or it opened by
  // itself, and whether or not its tool starts: the server records it, and the list shows it.
  const usedId = workspaces?.find((w) => w.id === openId)?.id;
  useEffect(() => {
    if (!usedId) return;
    let current = true;
    ask("workspaces.open", { id: usedId })
      .then(() => ask("workspaces.list", {}))
      .then(
        (list) => {
          if (!current) return;
          setLastUsed(list.lastUsed);
          setWorkspaces((shown) => inPlace(shown, list.workspaces));
        },
        (error: unknown) => {
          if (current) report(error);
        },
      );
    return () => {
      current = false;
    };
  }, [usedId]);

  const open = (id: string | null) => {
    movingOn();
    if (id !== openId) {
      setChatOpen(false);
      setExpanded(false);
      setConnectionOffer(null);
    }
    setOpenId(id);
    remember(id);
  };

  // A refusal is the server's plain words; anything else says something went wrong.
  const say = (error: unknown) =>
    error instanceof HostError ? setNotice(error.message) : report(error);
  const exportFile = async (
    request: { exported: "workspace" | "savedTool"; id: string },
    name: string,
  ) => {
    try {
      const { name: file, file: bytes } = await exportArchive(request);
      saveFile(file, bytes);
      setNotice(t("archive.exported", { name, file }));
    } catch (error) {
      say(error);
    }
  };
  const importFile = async (file: File) => {
    try {
      const reply = await importArchive(file);
      if (!reply.ok) return setNotice(reply.message);
      await refresh();
      const workspace = reply.workspaces.map((w) => w.title).join(", ");
      const tools = reply.savedTools.map((s) => s.name).join(", ");
      const said = tools
        ? t("archive.importedWithTools", { workspace, tools })
        : t("archive.imported", { workspace });
      setNotice(reply.asCopy ? `${said} ${t("archive.asCopy")}` : said);
      // What came in opens, so the person sees it.
      open(reply.workspaces[0]!.id);
      setView("workspaces");
    } catch (error) {
      say(error);
    }
  };

  // A request from the chat (GEN-01): one at a time, whatever screen is shown; then the lists are
  // read again and what was made opens. A saved tool the request matched is offered, to continue
  // or to use again, and nothing opens until the person chooses (GEN-18).
  const request = async (text: string) => {
    if (requesting) return;
    setExpanded(false);
    setChatOpen(true);
    // A request is answered in the conversation, so that is the tab shown.
    setPanelTab("conversation");
    historyOpener.current = null;
    // The request shows in the chat at once; its reply goes with it, once, into the workspace the
    // request made or opened, such as a new tool's staged before its checks end, or else the one
    // open when it was sent (APP-03).
    const askedIn = openId;
    // Asked from the first run: its tool opens in Focus once it is ready (A100).
    const firstRun = askedIn === null && workspaces?.length === 0;
    let madeIn: string | null = null;
    const asked = chat.asking(askedIn, text);
    let replied = false;
    // The reply keeps the version its request activated, in the workspace it is kept in (A107).
    const reply = (
      message: string,
      target: string | null = madeIn ?? askedIn,
      made?: RequestOutcome["madeVersion"],
    ) => {
      if (replied) return;
      replied = true;
      const version = made && made.workspaceId === target ? made.number : undefined;
      keeping.current = chat.answered(asked, target, message, version).catch(() => undefined);
      tellReply(message, target);
    };
    const owner = new RequestControl();
    control.current = owner;
    setStopping(false);
    setSettled(false);
    setCancelProblem("");
    setRequesting(true);
    setOffer(null);
    setConnectionOffer(null);
    // Changes waiting for review in this chat's workspace: the request may answer them in words.
    const waiting = dataOffer && dataOffer.workspaceId === openId ? dataOffer : undefined;
    setDataOffer(undefined);
    try {
      // The turn before this one is kept first, so it is part of this request's conversation; but
      // not for long, nor past Cancel (A62, GEN-16).
      await settleWithin(keeping.current, KEEP_WAIT_MS, owner.controller.signal);
      const outcome = await carryOut(
        text,
        openId,
        undefined,
        async (id) => {
          madeIn = id;
          await refresh();
          open(id);
          setChatOpen(true);
          setView("workspaces");
        },
        owner,
        waiting && {
          token: waiting.token,
          ...(waiting.interfaceMessage ? { interfaceMessage: waiting.interfaceMessage } : {}),
        },
      );
      setDataOffer(owner.stopped ? undefined : outcome.dataOffer);
      if (outcome.connectionOffer && !owner.stopped) {
        setConnectionOffer({ offer: outcome.connectionOffer, request: text, workspaceId: askedIn });
      }
      // After Cancel the outcome is already known: say it now, not after the bounded refresh.
      if (owner.stopped && !outcome.savedToolId) {
        reply(
          outcome.message || t("request.failedPlain"),
          outcome.openWorkspaceId ?? madeIn ?? askedIn,
          outcome.madeVersion,
        );
        setSettled(true);
      }
      const { savedTools: saved } = await owner
        .wait(refresh().then(() => ask("library.list", {})))
        .catch(() => ({ savedTools: [] }));
      if (outcome.savedToolId) {
        const tool = saved.find((s) => s.id === outcome.savedToolId);
        if (tool) {
          setOffer({ id: tool.id, name: tool.name });
          reply(t("request.offerSaved", { name: tool.name }));
          return;
        }
      }
      if (outcome.openWorkspaceId) {
        open(outcome.openWorkspaceId);
        // The first run's tool opens in Focus, the conversation closed; its reply is kept there and
        // said in the notice. Changes waiting for review keep the conversation open (A100).
        setChatOpen(!(firstRun && !owner.stopped && !outcome.dataOffer));
        setView("workspaces");
      }
      if (outcome.dataChanged || outcome.reloadData) {
        setReloads((n) => n + 1);
        setToolChanges((n) => n + 1);
      }
      reply(
        outcome.message || t("request.failedPlain"),
        outcome.openWorkspaceId ?? madeIn ?? askedIn,
        outcome.madeVersion,
      );
    } catch (error) {
      reply(
        error instanceof HostError
          ? error.message
          : t("app.problem", { message: problemText(error) }),
      );
    } finally {
      setRequesting(false);
      setSettledRequests((n) => n + 1);
    }
  };
  const takeOffer = async (choice: "continue" | "useAgain") => {
    if (!offer) return;
    try {
      const workspaceId =
        choice === "continue"
          ? (await ask("library.continue", { id: offer.id })).workspace.id
          : await ask("library.useAgain", { id: offer.id }).then((result) => {
              if (!result.ok) throw new HostError(result.message);
              return result.workspace.id;
            });
      setOffer(null);
      await refresh();
      showWorkspace(workspaceId);
      setNotice(
        t(choice === "continue" ? "request.continued" : "library.usedAgain", { name: offer.name }),
      );
    } catch (error) {
      say(error);
    }
  };
  // The person agreed to the connection the request needs: it is added, checked by the host as the
  // Settings form's is, and the request is asked again (A104). A refusal is said, and the offer
  // stays for them to change.
  const addOfferedConnection = async (connection: ConnectionInput): Promise<boolean> => {
    // Only where it was asked: a request is never carried out against another workspace (APP-03).
    if (!connectionOffer || connectionOffer.workspaceId !== openId) return false;
    try {
      await ask("connections.add", { connection });
    } catch (error) {
      if (error instanceof HostError) setNotice(error.message);
      else report(error);
      return false;
    }
    const { request: again } = connectionOffer;
    setConnectionOffer(null);
    setNotice(t("connections.addedNotice", { name: connection.name }));
    await loadConnections();
    await request(again);
    return true;
  };
  const declineConnectionOffer = () => {
    setConnectionOffer(null);
    setNotice(t("connectionOffer.declined"));
  };
  // Asks the host what, if anything, to offer for an address the tool's media was blocked from:
  // only one on its own connection's site (A110).
  const offerMediaAddress = (workspaceId: string, origin: string) => {
    if (declinedMedia.current.has(`${workspaceId} ${origin}`)) return;
    ask("connections.mediaOffer", { workspaceId, origin }).then(
      ({ offer }) => {
        if (offer) setMediaOffer({ workspaceId, ...offer });
      },
      // Nothing to offer then; the tool still says it couldn't play.
      () => undefined,
    );
  };
  const mediaTool = mediaOffer && workspaces?.find((w) => w.id === mediaOffer.workspaceId);
  const mediaOfferCard = mediaOffer && mediaOffer.workspaceId === openId && mediaTool && (
    <MediaAddressOffer
      key={mediaOffer.origin}
      tool={mediaTool.title}
      connection={mediaOffer.connection}
      origin={mediaOffer.origin}
      onAdd={async () => {
        try {
          await ask("connections.addMediaAddress", {
            workspaceId: mediaOffer.workspaceId,
            connection: mediaOffer.connection,
            origin: mediaOffer.origin,
          });
        } catch (error) {
          if (error instanceof HostError) setNotice(error.message);
          else report(error);
          return false;
        }
        setMediaOffer(null);
        setNotice(
          t("mediaOffer.added", {
            host: new URL(mediaOffer.origin).host,
            connection: mediaOffer.connection,
          }),
        );
        // The tool starts again, allowed to play from there now (A109).
        setReloads((n) => n + 1);
        return true;
      }}
      onDecline={() => {
        declinedMedia.current.add(`${mediaOffer.workspaceId} ${mediaOffer.origin}`);
        setMediaOffer(null);
      }}
    />
  );
  const connectionOfferCard = connectionOffer && connectionOffer.workspaceId === openId && (
    <ConnectionOffer
      key={connectionOffer.offer.name + connectionOffer.request}
      offer={connectionOffer.offer}
      working={requesting}
      onAdd={addOfferedConnection}
      onDecline={declineConnectionOffer}
    />
  );
  const takeDataOffer = async (approve: boolean) => {
    if (!dataOffer || requesting) return;
    const owner = control.current;
    if (owner?.stopped) return;
    setRequesting(true);
    setStopping(false);
    setCancelProblem("");
    const { token, interfaceMessage, workspaceId: reviewed } = dataOffer;
    setDataOffer(undefined);
    try {
      const outcome = await confirmDataChoice(token, approve, interfaceMessage, owner ?? undefined);
      await (owner ? owner.wait(refresh()) : refresh()).catch(report);
      if (outcome.openWorkspaceId) {
        open(outcome.openWorkspaceId);
        setView("workspaces");
      }
      if (outcome.dataChanged || outcome.reloadData) {
        setReloads((n) => n + 1);
        setToolChanges((n) => n + 1);
      }
      // The reviewed workspace's chat, though the person may have opened another meanwhile.
      void chat.said(outcome.openWorkspaceId ?? reviewed, outcome.message);
      tellReply(outcome.message, outcome.openWorkspaceId ?? reviewed);
    } finally {
      setRequesting(false);
      setSettledRequests((n) => n + 1);
    }
  };

  if (workspaces === null) {
    if (openProblem) {
      return (
        <main>
          <p role="alert">{t("app.openFailed", { message: openProblem })}</p>
          <button
            type="button"
            onClick={() => {
              setOpenProblem("");
              setOpening((n) => n + 1);
            }}
          >
            {t("app.retry")}
          </button>
        </main>
      );
    }
    return (
      <main>
        <p role="status">{notice || t("app.loading")}</p>
      </main>
    );
  }
  const current = workspaces.find((w) => w.id === openId) ?? null;

  // Runs an action, then reloads the lists; says `done` when it worked, or why it didn't.
  const act = async (work: () => Promise<unknown>, done?: string) => {
    try {
      await work();
      await refresh();
      setNotice(done ?? "");
    } catch (error) {
      report(error);
    }
  };
  const showWorkspace = (id: string) => {
    setChatOpen(false);
    setExpanded(false);
    open(id);
    setView("workspaces");
  };
  const deleteWorkspace = async (id: string) => {
    const name = workspaces.find((w) => w.id === id)?.title ?? "";
    try {
      await ask("workspaces.delete", { id });
      setNotice(t("workspaces.deleted", { name }));
      const left = await refresh();
      if (id === openId) open(left[0]?.id ?? null);
    } catch (error) {
      report(error);
    }
  };
  const saveAsNew = async (tool: SavedTool, name: string) => {
    try {
      const result = await ask("library.useAgain", { id: tool.id, title: name });
      if (!result.ok) return report(new Error(result.message));
      await ask("library.save", { workspaceId: result.workspace.id, name });
      await refresh();
      setNotice(t("library.savedAsNew", { name }));
    } catch (error) {
      report(error);
    }
  };
  const workspaceActions = (workspace: Workspace, kind: "save" | "menu") => (
    <WorkspaceActions
      workspace={workspace}
      kind={kind}
      savedTool={savedTools.find((tool) => tool.workspaceId === workspace.id)}
      onRename={(title) => act(() => ask("workspaces.rename", { id: workspace.id, title }))}
      onSave={(name) =>
        act(
          () => ask("library.save", { workspaceId: workspace.id, name }),
          t("workspaces.savedAs", { name }),
        )
      }
      onSaveAsNew={saveAsNew}
      onExport={() => exportFile({ exported: "workspace", id: workspace.id }, workspace.title)}
      onTrash={() => deleteWorkspace(workspace.id)}
    />
  );
  const drawerOpener = (
    <button
      type="button"
      className="drawer-opener"
      onClick={openDrawer}
      aria-label={t("workspaces.heading")}
      aria-haspopup="dialog"
      aria-expanded={drawerOpen}
    >
      <HostIcon name="workspaces" />
      <span>{t("workspaces.heading")}</span>
    </button>
  );

  const workspaceDrawer = (
    <WorkspaceDrawer
      dialog={drawer}
      view={view}
      onClose={closeDrawer}
      onNew={() => {
        closeDrawer();
        open(null);
        setView("workspaces");
      }}
      onNavigate={(next) => {
        closeDrawer();
        setView(next);
      }}
      notice={drawerOpen ? shownNotice : ""}
      footer={
        <ImportFile
          onImport={async (file) => {
            closeDrawer();
            await importFile(file);
          }}
        />
      }
    >
      <Workspaces
        workspaces={workspaces}
        savedTools={savedTools}
        lastUsed={lastUsed}
        openId={openId}
        onOpen={(id) => {
          closeDrawer();
          showWorkspace(id);
        }}
        onRename={(id, title) => act(() => ask("workspaces.rename", { id, title }))}
        onSave={(id, name) =>
          act(
            () => ask("library.save", { workspaceId: id, name }),
            t("workspaces.savedAs", { name }),
          )
        }
        onDelete={async (id) => {
          closeDrawer();
          await deleteWorkspace(id);
        }}
        onExport={(id) =>
          exportFile(
            { exported: "workspace", id },
            workspaces.find((w) => w.id === id)?.title ?? "",
          )
        }
      />
    </WorkspaceDrawer>
  );
  // The first run, with no workspaces (APP-02): the header and drawer as on every screen, and the
  // invitation where the tool would be (A100).
  if (workspaces.length === 0 && !outsideChat(view)) {
    return (
      <div className="app first-run-app">
        <header className="tool-header page-header">
          {drawerOpener}
          <div className="tool-heading">
            <p className="page-title">{t("app.title")}</p>
            <p>{t("tool.kept")}</p>
          </div>
        </header>
        {workspaceDrawer}
        <EmptyState
          notice={shownNotice}
          onTrash={() => setView("trash")}
          onImport={importFile}
          setup={setup}
          setupProblem={setupProblem}
          onSettings={() => setView("settings")}
          onRequest={request}
          requesting={requesting}
          progress={progress}
          onStop={() => void cancelRequest()}
          stopping={stopping}
          stoppable={stoppable}
          cancelControl={cancelControl}
          connectionOffer={connectionOfferCard}
          details={<Details workspace={null} changes={settledRequests} />}
          chat={chat.messages(null)}
        />
      </div>
    );
  }
  return (
    <div className={view === "workspaces" ? "app" : "app one-section"}>
      {outsideChat(view) ? (
        // Settings, the trash and My tools have the header of the redesign's pages: Workspaces,
        // then the page's name (l-settings, p-trash, n-library).
        <header className="tool-header page-header">
          {drawerOpener}
          <div className="tool-heading">
            <h1 className="page-title">
              {t(
                view === "settings"
                  ? "nav.settings"
                  : view === "trash"
                    ? "trash.heading"
                    : "library.heading",
              )}
            </h1>
            <p>{t("tool.kept")}</p>
          </div>
        </header>
      ) : (
        !(view === "workspaces" && current) && (
          <header>
            <h1>{t("app.title")}</h1>
            {drawerOpener}
          </header>
        )
      )}
      {view !== "settings" && (
        <div className="setup-banner">
          <SetupNotice report={setup} problem={setupProblem} onOpen={() => setView("settings")} />
        </div>
      )}
      {workspaceDrawer}
      {view === "workspaces" ? (
        <>
          <main>
            {(() => {
              // Kept conversation remains available whatever the setup; asking needs it (PLAT-03).
              // Stable pane positions preserve the running tool through conversation changes.
              const chatPane = (setup?.ready || chat.messages(openId).length > 0) && (
                <Chat
                  messages={chat.messages(openId)}
                  {...(openId
                    ? {
                        // A reply's link opens History at its version, highlighted (A107).
                        onVersion: (version: number) => {
                          setLinkedVersion({ workspaceId: openId, version, asked: Date.now() });
                          setPanelTab("history");
                        },
                      }
                    : {})}
                  {...(linkedMessage && linkedMessage.workspaceId === openId
                    ? { linked: linkedMessage }
                    : {})}
                />
              );
              const toolPane = current && (
                <ToolPanel
                  key={current.id}
                  reload={reloads}
                  leaveFullScreen={focusTab}
                  workspace={current}
                  navigation={drawerOpener}
                  onDataChanged={() => setToolChanges((n) => n + 1)}
                  onMediaBlocked={(origin) => offerMediaAddress(current.id, origin)}
                  onConnectionUsed={() => setConnectionUses((n) => n + 1)}
                  expanded={toolExpanded}
                  onExpand={chatPane ? setExpanded : undefined}
                  saved={savedTools.some((tool) => tool.workspaceId === current.id)}
                  headerActions={
                    <>
                      {current.currentVersion && (
                        <History
                          key={current.id}
                          workspace={current}
                          changes={toolChanges}
                          place="header"
                          onOpen={(event) => openHistory(event.currentTarget)}
                          onStale={() => setToolChanges((n) => n + 1)}
                          onChanged={async (done) => {
                            await refresh().catch(report);
                            setReloads((n) => n + 1);
                            setNotice(done);
                          }}
                        />
                      )}
                      {workspaceActions(current, "save")}
                    </>
                  }
                  menuActions={
                    <>
                      {current.currentVersion && (
                        <button
                          type="button"
                          className="menu-history"
                          onClick={(event) => {
                            // Opened from More, whose menu closes, so More takes the focus back.
                            const more = event.currentTarget
                              .closest(".tool-panel")
                              ?.querySelector<HTMLElement>(".tool-more");
                            event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
                            openHistory(more ?? null);
                          }}
                        >
                          {t("history.heading")}
                        </button>
                      )}
                      {workspaceActions(current, "menu")}
                    </>
                  }
                  details={
                    <Details
                      key={`details-${current.id}`}
                      workspace={current}
                      changes={toolChanges + settledRequests + connectionUses}
                      embedded
                    />
                  }
                />
              );
              return (
                <Split
                  first={chatPane}
                  second={
                    toolPane || (
                      // No tool open: the invitation, centred in the space the panel leaves (A108).
                      <div className="split-empty">
                        <div>
                          <h2>{t("home.heading")}</h2>
                          <p>{t("home.intro")}</p>
                        </div>
                      </div>
                    )
                  }
                  history={
                    current?.currentVersion ? (
                      <History
                        key={current.id}
                        workspace={current}
                        changes={toolChanges}
                        place="panel"
                        {...(linkedVersion && linkedVersion.workspaceId === current.id
                          ? { linked: linkedVersion }
                          : {})}
                        hasMessage={(version) =>
                          chat
                            .messages(current.id)
                            .some((message) => message.version === version && message.number)
                        }
                        onConversation={(version) => {
                          // The reply that made it, if the conversation still has it (A107).
                          const reply = chat
                            .messages(current.id)
                            .findLast((message) => message.version === version && message.number);
                          if (!reply?.number) {
                            setNotice(t("history.messageGone", { index: version }));
                            return;
                          }
                          setLinkedMessage({
                            workspaceId: current.id,
                            number: reply.number,
                            asked: Date.now(),
                          });
                          setPanelTab("conversation");
                        }}
                        onChanged={async (done) => {
                          await refresh().catch(report);
                          setReloads((n) => n + 1);
                          setNotice(done);
                        }}
                      />
                    ) : undefined
                  }
                  tab={panelTab}
                  onTab={setPanelTab}
                  focusTab={focusTab}
                  returnFocus={() =>
                    historyOpener.current?.isConnected ? historyOpener.current : null
                  }
                  expanded={toolExpanded}
                  open={chatOpen}
                  onOpen={(shown) => {
                    if (shown) setExpanded(false);
                    setChatOpen(shown);
                  }}
                  footer={(opener) =>
                    setup?.ready ? (
                      <RequestBox
                        working={requesting}
                        progress={progress}
                        onRequest={request}
                        onStop={() => void cancelRequest()}
                        stopping={stopping}
                        stoppable={stoppable}
                        placeholder={current ? t("request.placeholderChange") : undefined}
                        conversation={opener}
                      />
                    ) : (
                      // Kept conversation can still be read before the setup check passes.
                      <div className="ask-bar">{opener}</div>
                    )
                  }
                />
              );
            })()}
          </main>
        </>
      ) : view === "settings" ? (
        <main className="settings">
          <Status
            report={setup}
            problem={setupProblem}
            onRecheck={async () => {
              try {
                await newestSetup(() => checkSetup());
              } catch (error) {
                setSetupProblem(message(error));
              }
            }}
            onProbe={() => runProbe()}
            onChoose={(provider) => newestSetup(() => chooseProvider(provider))}
          />
          <Connections
            connections={connections}
            onAdd={async (connection) => {
              try {
                await ask("connections.add", { connection });
                setNotice(t("connections.addedNotice", { name: connection.name }));
                await loadConnections();
                return true;
              } catch (error) {
                // Such as a name already taken: the server says so in plain words.
                if (error instanceof HostError) setNotice(error.message);
                else report(error);
                return false;
              }
            }}
            onRemove={async (name) => {
              try {
                await ask("connections.remove", { name });
                setNotice(t("connections.removed", { name }));
              } catch (error) {
                if (error instanceof HostError) setNotice(error.message);
                else report(error);
              }
              await loadConnections();
            }}
          />
          <ThisComputer report={setup} />
        </main>
      ) : view === "trash" ? (
        <main className="list-main">
          {trash && (
            <Trash
              trash={trash}
              onRestore={async (entry) => {
                try {
                  if (entry.kind === "workspace") {
                    await ask("trash.restoreWorkspace", { id: entry.id });
                  } else {
                    await ask("trash.restoreSavedTool", { id: entry.id });
                  }
                  await refresh();
                  // A restored workspace opens when none is open, as after the last one went.
                  if (entry.kind === "workspace" && !current) open(entry.id);
                  setNotice(t("trash.restored", { name: entry.name }));
                } catch (error) {
                  report(error);
                }
              }}
              onEmpty={async (confirmation) => {
                try {
                  const { removed } = await ask("trash.empty", { confirmation });
                  setNotice(t("trash.emptied", { count: removed.length }));
                } catch (error) {
                  // Such as the trash having changed since it was shown: the server says so in
                  // plain words, and the trash shows what it holds now.
                  if (error instanceof HostError) setNotice(error.message);
                  else report(error);
                }
                await refresh().catch(report);
              }}
            />
          )}
        </main>
      ) : (
        <main className="list-main">
          <Library
            savedTools={savedTools}
            workspaces={workspaces}
            onContinue={async (tool) => {
              try {
                // Continue opens exactly the linked workspace (DATA-07).
                const { workspace } = await ask("library.continue", { id: tool.id });
                showWorkspace(workspace.id);
                // Its own message, so an earlier one (such as Use again's) never stays on
                // screen and says something untrue about this workspace (GEN-08).
                setNotice(t("request.continued", { name: tool.name }));
              } catch (error) {
                report(error);
              }
            }}
            onUseAgain={async (tool) => {
              try {
                const result = await ask("library.useAgain", { id: tool.id });
                if (!result.ok) return report(new Error(result.message));
                await refresh();
                setNotice(t("library.usedAgain", { name: tool.name }));
                showWorkspace(result.workspace.id);
              } catch (error) {
                report(error);
              }
            }}
            onSaveAsNew={saveAsNew}
            onRename={(tool, name) => act(() => ask("library.rename", { id: tool.id, name }))}
            onDescribe={(tool, description) =>
              act(() => ask("library.describe", { id: tool.id, description }))
            }
            onDelete={(tool) =>
              act(
                () => ask("library.delete", { id: tool.id }),
                t("library.deleted", { name: tool.name }),
              )
            }
            onExport={(tool) => exportFile({ exported: "savedTool", id: tool.id }, tool.name)}
          />
        </main>
      )}
      <div className="notice">
        {/* The outcome notice stays the first status; Cancel's own status follows it. */}
        <p role="status">{drawerOpen ? "" : shownNotice}</p>
        {cancelControl}
        {dataOffer && (
          <DataChangeOffer offer={dataOffer} working={requesting} onChoose={takeDataOffer} />
        )}
        {connectionOfferCard}
        {mediaOfferCard}
        {/* A saved tool the request matched: the person chooses (GEN-18). */}
        {offer && (
          <p className="offer">
            <button type="button" onClick={() => void takeOffer("continue")}>
              {t("request.continue", { name: offer.name })}
            </button>{" "}
            <button type="button" onClick={() => void takeOffer("useAgain")}>
              {t("request.useAgain", { name: offer.name })}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
