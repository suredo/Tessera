import type {
  Loss,
  RecoverySnapshot,
  RestoreResult,
  UndoEntry,
  Workspace,
  WorkspaceVersion,
} from "@tessera/contracts";
import { useEffect, useRef, useState } from "react";
import { HostIcon } from "./HostIcon.tsx";
import { shortDay } from "./Workspaces.tsx";
import { ask, problemText } from "./host-api.ts";
import { t } from "./i18n/translate.ts";

// The open workspace's history (APP-05): its tool versions, newest first, with restore; its last
// data change, which Undo in the header steps back (DATA-04); and the copies kept before a restore
// that lost data (DATA-10). It is a tab of the conversation panel (A105), as the redesign's
// s-history and u-docked-history draw it; in the tool header, Undo and the History button that
// opens that tab.
// A restore is planned first and runs only once the person confirms what the plan says: that the
// data stays, or exactly which values it would lose. Cancelling changes nothing.

const time = new Intl.DateTimeFormat("en", { timeStyle: "short" });
/** When, as the redesign's pages say it: "Today, 10:41 AM", or "Nov 12, 10:41 AM". */
const at = (value: string) => {
  const date = new Date(value);
  return `${shortDay(date)}, ${time.format(date)}`;
};

type Pending = {
  version: WorkspaceVersion;
  /** The data revision the plan was made against; the restore is refused if it moved. */
  revision: number;
  losses: readonly Loss[];
  confirmation?: string;
};

type Props = {
  workspace: Workspace;
  /** Moves on each time the running tool saves a change, so the history loads it. */
  changes: number;
  /** Called after a restore or an undo changed the workspace, so the app reloads it. */
  onChanged: (message: string) => Promise<void>;
  /** In the tool header, Undo and the History button; in the panel, the history itself. */
  place: "header" | "panel";
  /** Opens the conversation panel on its History tab, for the header's History button. */
  onOpen?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  /** Called when the history shown is out of date, so the header and the tab both load it again. */
  onStale?: () => void;
  /**
   * The version a reply's link points to, highlighted, and when it was asked for: each time it is
   * asked for, it is scrolled into view and takes the focus (A107).
   */
  linked?: { version: number; asked: number };
  /** Whether a kept reply made this version, so it can link back to it (A107). */
  hasMessage?: (version: number) => boolean;
  /** Shows the reply that made this version, in the conversation (A107). */
  onConversation?: (version: number) => void;
};

/** A lost value as the person reads it: where it was, and what it held. */
export const lossText = (loss: Loss) => {
  const value = JSON.stringify(loss.value);
  const steps = loss.steps ?? loss.path.map((field) => ({ field }));
  const last = steps.findLastIndex((step) => "item" in step);
  const field = steps
    .slice(last + 1)
    .map((step) => ("field" in step ? step.field : ""))
    .join(" › ");
  if (last === -1) return t("history.lossField", { field, value });
  // Where it was: items by their names, never their IDs (GEN-12). A list's name is left out
  // before an item that has a name, and kept, as "an item in", for one that has none.
  const where = steps
    .slice(0, last + 1)
    .flatMap((step, index, before) => {
      if ("field" in step) return "item" in (before[index + 1] ?? {}) ? [] : [step.field];
      if (step.item !== null) return [step.item];
      return [
        index === 0 || before.slice(0, index).every((s) => "field" in s)
          ? t("history.unnamedFirst", { list: step.in })
          : t("history.unnamed", { list: step.in }),
      ];
    })
    .join(" › ");
  return field ? t("history.loss", { where, field, value }) : t("history.lossItem", { where });
};

export function History({
  workspace,
  changes,
  onChanged,
  place,
  onOpen,
  onStale,
  linked,
  hasMessage,
  onConversation,
}: Props) {
  const id = workspace.id;
  const target = useRef<HTMLLIElement>(null);
  // Asked for from a reply: the version, in view and focused, once the versions are there.
  const shown = useRef<number | null>(null);
  useEffect(() => {
    if (!linked || shown.current === linked.asked || !target.current) return;
    shown.current = linked.asked;
    target.current.scrollIntoView?.({ block: "center" });
    target.current.focus({ preventScroll: true });
  });
  const [versions, setVersions] = useState<WorkspaceVersion[]>([]);
  const [entries, setEntries] = useState<UndoEntry[]>([]);
  const [snapshots, setSnapshots] = useState<RecoverySnapshot[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [message, setMessage] = useState("");

  // Loaded again whenever the tool or its data changes, including each change the tool saves.
  useEffect(() => {
    let current = true;
    Promise.all([
      ask("versions.list", { workspaceId: id }),
      ask("undo.list", { workspaceId: id }),
      ask("snapshots.list", { workspaceId: id }),
    ]).then(
      ([list, undo, kept]) => {
        if (!current) return;
        setVersions([...list.versions].reverse());
        setEntries(undo.entries);
        setSnapshots(kept.snapshots);
      },
      (error: unknown) => {
        if (current) setMessage(problemText(error));
      },
    );
    return () => {
      current = false;
    };
  }, [id, workspace.currentVersion, workspace.dataRevision, changes]);

  const problem = (error: unknown) => setMessage(t("app.problem", { message: problemText(error) }));
  // The data revision now: the tool may have changed the data since the list was loaded.
  const revisionNow = async () => {
    const { workspaces } = await ask("workspaces.list", {});
    return workspaces.find((w) => w.id === id)?.dataRevision ?? workspace.dataRevision;
  };
  const finish = async (result: RestoreResult, done: string) => {
    if (!result.ok) return setMessage(result.message);
    setMessage("");
    await onChanged(done);
  };

  const plan = async (version: WorkspaceVersion) => {
    try {
      const revision = await revisionNow();
      const planned = await ask("versions.planRestore", { workspaceId: id, hash: version.hash });
      if (!planned.ok) return setMessage(planned.message);
      setMessage("");
      setPending(
        planned.keepsData
          ? { version, revision, losses: [] }
          : { version, revision, losses: planned.losses, confirmation: planned.confirmation },
      );
    } catch (error) {
      problem(error);
    }
  };
  const restore = async ({ version, revision, confirmation }: Pending) => {
    setPending(null);
    try {
      const result = await ask("versions.restore", {
        workspaceId: id,
        hash: version.hash,
        expectedDataRevision: revision,
        ...(confirmation === undefined ? {} : { confirmation }),
      });
      await finish(result, t("history.restored", { index: version.index }));
    } catch (error) {
      problem(error);
    }
  };
  // Undoes the change the person sees, and only if it is still the newest: a tool may have
  // made another since, and that one would be the next to undo.
  const undo = async (entry: UndoEntry) => {
    try {
      const { entries: now } = await ask("undo.list", { workspaceId: id });
      if (now[0]?.number !== entry.number) {
        setEntries(now);
        onStale?.();
        return setMessage(t("history.changedSince"));
      }
      const result = await ask("undo.undo", { workspaceId: id, number: entry.number });
      if (!result.ok) return setMessage(result.message);
      setMessage("");
      await onChanged(t("history.undone"));
    } catch (error) {
      problem(error);
    }
  };
  const bringBack = async (snapshot: RecoverySnapshot) => {
    try {
      const result = await ask("snapshots.restore", {
        snapshotId: snapshot.id,
        expectedDataRevision: await revisionNow(),
      });
      await finish(result, t("history.broughtBack", { when: at(snapshot.createdAt) }));
    } catch (error) {
      problem(error);
    }
  };

  const latest = entries[0];
  if (place === "header") {
    return (
      <>
        {/* Labelled as in the redesign's header; the label hides on a narrow panel, and the
            accessible name, which contains it, stays. */}
        <button
          type="button"
          className="header-action"
          aria-label={t("history.undo")}
          title={latest ? t("history.undo") : t("history.nothingToUndo")}
          disabled={!latest}
          onClick={() => latest && void undo(latest)}
        >
          <HostIcon name="undo" />
          <span className="header-label">{t("history.undoLabel")}</span>
        </button>
        {/* Opens the conversation panel on its History tab (A105). */}
        <button
          type="button"
          className="header-action history-opener"
          aria-label={t("history.heading")}
          title={t("history.heading")}
          onClick={onOpen}
        >
          <HostIcon name="history" />
          <span className="header-label">{t("history.heading")}</span>
        </button>
        <p role="status" className="visually-hidden">
          {message}
        </p>
      </>
    );
  }
  return (
    <section aria-labelledby="history-heading" className="history">
      {/* The tab says History; the heading names the region for screen readers. */}
      <h2 id="history-heading" className="visually-hidden">
        {t("history.heading")}
      </h2>
      <p role="status">{message}</p>

      <h3>{t("history.lastChange")}</h3>
      <p className="detail">
        {!latest
          ? t("history.nothingToUndo")
          : latest.kind === "whole"
            ? t("history.changeWhole", { when: at(latest.createdAt) })
            : latest.recordCount === 1
              ? t("history.changeRecord", { when: at(latest.createdAt) })
              : t("history.changeRecords", {
                  count: latest.recordCount,
                  when: at(latest.createdAt),
                })}
      </p>

      <h3>{t("history.versionsHeading")}</h3>
      <ul className="history-versions">
        {versions.map((version, place) => (
          <li
            key={version.index}
            className={
              linked?.version === version.index
                ? "history-version history-linked"
                : "history-version"
            }
            ref={linked?.version === version.index ? target : undefined}
            tabIndex={linked?.version === version.index ? -1 : undefined}
          >
            <div className="history-version-head">
              <strong>{t("history.version", { index: version.index })}</strong>
              {place === 0 && <span className="badge">{t("history.current")}</span>}
              <span className="detail">{at(version.createdAt)}</span>
            </div>
            {/* What the version was made for and which of the host's checks it passed (APP-05). */}
            {version.summary && <p className="version-summary">{version.summary}</p>}
            {version.checks.length > 0 && (
              <p className="detail history-checked">
                <HostIcon name="check" />
                {t(
                  version.checks.includes("code") && version.checks.includes("start")
                    ? "history.checkedBoth"
                    : version.checks.includes("code")
                      ? "history.checkedCode"
                      : "history.checkedStart",
                )}
              </p>
            )}
            {/* Whether its behavior was tried out, and how, or said plainly that it wasn't (VER-08, UX-03). */}
            <p className="detail">
              {version.checks.includes("behavior") && version.profile
                ? t("history.triedOut", { what: t(`history.tried.${version.profile}`) })
                : version.checks.includes("acceptance")
                  ? t("history.checkedAgainstRequest")
                  : t("history.notTriedOut")}
            </p>
            {(place > 0 || (onConversation && hasMessage?.(version.index))) && (
              <div className="history-version-actions">
                {place > 0 && (
                  <button
                    type="button"
                    aria-label={t("history.restoreLabel", { index: version.index })}
                    disabled={pending !== null}
                    onClick={() => void plan(version)}
                  >
                    {t("history.restore")}
                  </button>
                )}
                {/* The reply that made it, in the conversation (A107). */}
                {onConversation && hasMessage?.(version.index) && (
                  <button
                    type="button"
                    aria-label={t("history.inConversationLabel", { index: version.index })}
                    onClick={() => onConversation(version.index)}
                  >
                    {t("history.inConversation")}
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

      {pending && (
        <div role="group" aria-labelledby="restore-heading" className="confirm">
          <h3 id="restore-heading">
            {t("history.confirmHeading", { index: pending.version.index })}
          </h3>
          {pending.confirmation === undefined ? (
            <p>{t("history.keepsData")}</p>
          ) : (
            <>
              <p>{t("history.losesData")}</p>
              <ul>
                {pending.losses.map((loss) => (
                  <li key={loss.path.join("\u0000")}>{lossText(loss)}</li>
                ))}
              </ul>
              <p>{t("history.keptCopy")}</p>
            </>
          )}
          <button type="button" className="primary" onClick={() => void restore(pending)}>
            {pending.confirmation === undefined ? t("history.confirm") : t("history.confirmLoss")}
          </button>{" "}
          <button type="button" onClick={() => setPending(null)}>
            {t("history.cancel")}
          </button>
        </div>
      )}

      {snapshots.length > 0 && (
        <>
          <h3>{t("history.snapshotsHeading")}</h3>
          <ul>
            {snapshots.map((snapshot) => (
              <li key={snapshot.id}>
                <span>{t("history.snapshot", { when: at(snapshot.createdAt) })}</span>{" "}
                <button
                  type="button"
                  aria-label={t("history.bringBackLabel", { when: at(snapshot.createdAt) })}
                  onClick={() => void bringBack(snapshot)}
                >
                  {t("history.bringBack")}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
