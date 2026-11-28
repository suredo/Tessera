import type { SavedTool, Workspace } from "@tessera/contracts";
import { useState } from "react";
import { shortDate } from "./dates.ts";
import { HostIcon } from "./HostIcon.tsx";
import { t } from "./i18n/translate.ts";
import { NameForm } from "./NameForm.tsx";

// My tools, the saved-tools library (APP-04, DATA-07), as in the redesign's n-library and
// o-library-mobile (A102): one list with a line between rows, each saved tool with its name, its
// short description, when it or its workspace was last updated and, when that workspace is named
// otherwise, the workspace Continue opens, so the target is clear. Continue goes back to that
// workspace and Use again starts a new one from the tool's starting data, as text actions; More
// holds the rest: Rename, Describe in the person's own words, Save as a new tool (a new one in the
// library from the same starting data), Export and Move to trash. The list can be searched by name
// and description.

type Editing = { id: string; kind: "rename" | "describe" | "saveAsNew" } | null;

type Props = {
  savedTools: readonly SavedTool[];
  workspaces: readonly Workspace[];
  onContinue: (tool: SavedTool) => Promise<void>;
  onUseAgain: (tool: SavedTool) => Promise<void>;
  onSaveAsNew: (tool: SavedTool, name: string) => Promise<void>;
  onRename: (tool: SavedTool, name: string) => Promise<void>;
  onDescribe: (tool: SavedTool, description: string) => Promise<void>;
  onDelete: (tool: SavedTool) => Promise<void>;
  /** Exports the saved tool, with the workspace it follows, to a file (APP-06). */
  onExport: (tool: SavedTool) => Promise<void>;
};

/** "Updated today", or "Updated Nov 12" as the redesign's pages say a day. */
const updatedText = (when: Date, now = new Date()) =>
  when.toDateString() === now.toDateString()
    ? t("library.updatedToday")
    : t("library.updated", { when: shortDate(when, now) });

export function Library(props: Props) {
  const { savedTools, workspaces } = props;
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Editing>(null);
  const linked = new Map(workspaces.map((w) => [w.id, w]));
  const wanted = query.trim().toLocaleLowerCase();
  const shown = savedTools.filter((tool) =>
    [tool.name, tool.description].some((text) => text.toLocaleLowerCase().includes(wanted)),
  );

  return (
    // The page's own heading is My tools; the region keeps the name for screen readers.
    <section aria-label={t("library.heading")} className="library list-page">
      <div className="list-top">
        <p className="list-intro">{t("library.intro")}</p>
        <div className="list-search">
          <label htmlFor="library-search" className="visually-hidden">
            {t("library.search")}
          </label>
          <HostIcon name="search" />
          <input
            id="library-search"
            type="search"
            placeholder={t("library.search")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>
      {savedTools.length === 0 && <p className="list-empty">{t("library.empty")}</p>}
      {savedTools.length > 0 && shown.length === 0 && (
        <p className="list-empty">{t("library.noMatch", { query: query.trim() })}</p>
      )}
      {shown.length > 0 && (
        <ul className="list-rows">
          {shown.map((tool) => {
            const name = tool.name;
            const workspace = linked.get(tool.workspaceId)?.title ?? "";
            // A saved tool follows its workspace (A32), so it was updated when either changed last.
            const changed = linked.get(tool.workspaceId)?.updatedAt ?? tool.updatedAt;
            const updated = changed > tool.updatedAt ? changed : tool.updatedAt;
            const menu = `library-actions-${tool.id}`;
            const done = () => setEditing(null);
            // A menu item closes its menu, then acts.
            const item = (action: () => void) => () => {
              document.getElementById(menu)?.hidePopover();
              action();
            };
            return (
              <li key={tool.id} className="saved-tool">
                <div>
                  <h2>{name}</h2>
                  {tool.description && <p>{tool.description}</p>}
                  <p className="list-meta">
                    {updatedText(new Date(updated))}
                    {/* Said only when Continue opens a workspace named otherwise (A102). */}
                    {workspace !== name && ` · ${t("library.continues", { workspace })}`}
                  </p>
                </div>
                {editing?.id === tool.id ? (
                  <div className="list-form">
                    {editing.kind === "describe" ? (
                      <NameForm
                        description
                        label={t("library.describeLabel", { name })}
                        initial={tool.description}
                        onSubmit={(next) => props.onDescribe(tool, next).then(done)}
                        onCancel={done}
                      />
                    ) : (
                      <NameForm
                        label={
                          editing.kind === "rename"
                            ? t("library.renameLabel", { name })
                            : t("library.newName")
                        }
                        initial={name}
                        onSubmit={(next) =>
                          (editing.kind === "rename"
                            ? props.onRename(tool, next)
                            : props.onSaveAsNew(tool, next)
                          ).then(done)
                        }
                        onCancel={done}
                      />
                    )}
                  </div>
                ) : (
                  <div className="list-actions">
                    <button
                      type="button"
                      className="list-continue"
                      aria-label={t("library.continueLabel", { name, workspace })}
                      onClick={() => void props.onContinue(tool)}
                    >
                      {t("library.continue")}
                    </button>
                    <button
                      type="button"
                      aria-label={t("library.useAgainLabel", { name })}
                      onClick={() => void props.onUseAgain(tool)}
                    >
                      {t("library.useAgain")}
                    </button>
                    <button
                      type="button"
                      className="icon-button library-more"
                      aria-label={t("library.actions", { name })}
                      popoverTarget={menu}
                    >
                      <HostIcon name="more" />
                    </button>
                    <div id={menu} popover="auto" className="workspace-menu library-menu">
                      <button
                        type="button"
                        aria-label={t("library.rename", { name })}
                        onClick={item(() => setEditing({ id: tool.id, kind: "rename" }))}
                      >
                        {t("library.renameShort")}
                      </button>
                      <button
                        type="button"
                        aria-label={t("library.describe", { name })}
                        onClick={item(() => setEditing({ id: tool.id, kind: "describe" }))}
                      >
                        {t("library.describeShort")}
                      </button>
                      <button
                        type="button"
                        aria-label={t("library.saveAsNewLabel", { name })}
                        onClick={item(() => setEditing({ id: tool.id, kind: "saveAsNew" }))}
                      >
                        {t("library.saveAsNew")}
                      </button>
                      <button
                        type="button"
                        aria-label={t("library.export", { name })}
                        onClick={item(() => void props.onExport(tool))}
                      >
                        {t("library.exportShort")}
                      </button>
                      <hr />
                      <button
                        type="button"
                        className="danger"
                        aria-label={t("library.delete", { name })}
                        onClick={item(() => void props.onDelete(tool))}
                      >
                        {t("library.deleteShort")}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
