import type { Trash as TrashList, TrashEntry } from "@tessera/contracts";
import { useState } from "react";
import { shortDate } from "./dates.ts";
import { HostIcon } from "./HostIcon.tsx";
import { t } from "./i18n/translate.ts";

// The trash (APP-08, DATA-09), as in the redesign's p-trash and q-trash-mobile (A102): deleted
// workspaces and saved tools in one list with a line between rows, each with its kind, when it
// was deleted and when it goes for good, and Restore on its right. Emptying it early first names
// everything it will remove, and is confirmed against exactly that list: if the trash changed
// meanwhile, the server refuses it.

const at = (time: string) => shortDate(new Date(time));

type Props = {
  trash: TrashList;
  onRestore: (entry: TrashEntry) => Promise<void>;
  /** Empties exactly the entries the confirmation names. */
  onEmpty: (confirmation: string) => Promise<void>;
};

const kindText = (entry: TrashEntry) =>
  entry.kind === "workspace"
    ? entry.savedTools.length > 0
      ? t("trash.workspaceWithTools", { tools: entry.savedTools.join(", ") })
      : t("trash.workspace")
    : t("trash.savedTool");

export function Trash({ trash, onRestore, onEmpty }: Props) {
  const [confirming, setConfirming] = useState(false);
  const { entries } = trash;

  return (
    // The page's own heading is Trash; the region keeps the name for screen readers' landmarks.
    <section aria-label={t("trash.heading")} className="trash list-page">
      <p className="list-intro">{t("trash.intro")}</p>
      {entries.length === 0 ? (
        <p className="list-empty">{t("trash.empty")}</p>
      ) : (
        <ul className="list-rows">
          {entries.map((entry) => (
            <li key={`${entry.kind}:${entry.id}`} className="trash-entry">
              <div>
                <h2>{entry.name}</h2>
                <p>{kindText(entry)}</p>
                <p className="list-meta">
                  {t("trash.dates", { deleted: at(entry.deletedAt), removed: at(entry.removedAt) })}
                </p>
              </div>
              <div className="list-actions">
                <button
                  type="button"
                  aria-label={t("trash.restoreLabel", { name: entry.name })}
                  onClick={() => void onRestore(entry)}
                >
                  <HostIcon name="restore" />
                  {t("trash.restore")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {entries.length > 0 && (
        <div className="list-foot">
          <p>
            {entries.length === 1
              ? t("trash.countOne")
              : t("trash.count", { count: entries.length })}
          </p>
          {!confirming && (
            <button type="button" className="danger" onClick={() => setConfirming(true)}>
              {t("trash.emptyNow")}
            </button>
          )}
        </div>
      )}
      {confirming && entries.length > 0 && (
        <div role="group" aria-labelledby="empty-heading" className="confirm">
          <h2 id="empty-heading">{t("trash.confirmHeading")}</h2>
          <p>{t("trash.confirmIntro")}</p>
          <ul>
            {entries.map((entry) => (
              <li key={`${entry.kind}:${entry.id}`}>
                {t("trash.confirmEntry", { name: entry.name, kind: kindText(entry) })}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="primary"
            onClick={() => void onEmpty(trash.confirmation).then(() => setConfirming(false))}
          >
            {t("trash.confirm")}
          </button>{" "}
          <button type="button" onClick={() => setConfirming(false)}>
            {t("trash.cancel")}
          </button>
        </div>
      )}
    </section>
  );
}
