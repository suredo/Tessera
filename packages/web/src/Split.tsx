import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { HostIcon } from "./HostIcon.tsx";
import { t } from "./i18n/translate.ts";

// Stable panes (APP-01, RUN-02): hiding or moving chat never reparents the sandbox.
// Docked, the conversation opens `initial` px wide (decision A97); the rest are shares in percent.
export const SPLIT = { initial: 380, min: 25, max: 60, step: 5 } as const;
/** The opening width as a share of this room, so the divider can say where it is. */
export const initialShare = (width: number): number =>
  Math.min(SPLIT.max, Math.round((SPLIT.initial / width) * 100));
/** The narrowest share: never wider than the conversation opens, as in a very wide window. */
export const minShare = (width: number): number => Math.min(SPLIT.min, initialShare(width));
export const clampShare = (share: number, min: number = SPLIT.min): number =>
  Math.round(Math.min(SPLIT.max, Math.max(min, share)));
export function keyShare(key: string, share: number, min: number = SPLIT.min): number | undefined {
  if (key === "ArrowLeft" || key === "ArrowUp") return clampShare(share + SPLIT.step, min);
  if (key === "ArrowRight" || key === "ArrowDown") return clampShare(share - SPLIT.step, min);
  if (key === "Home") return min;
  if (key === "End") return SPLIT.max;
  return undefined;
}
/**
 * Where the floating panel sits (A106): how far across and down the space it can move in, each
 * from 0 to 1, so it stays inside the window however the window changes.
 */
export type Place = { x: number; y: number };
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
// The four corners it had before, as places: the top ones 5.5rem down, as they were.
const TOP = 0.76;
const CORNER_PLACES: Readonly<Record<string, Place>> = {
  "top-right": { x: 1, y: TOP },
  "top-left": { x: 0, y: TOP },
  "bottom-right": { x: 1, y: 1 },
  "bottom-left": { x: 0, y: 1 },
};
/** The place kept, or the corner kept before free movement, or the top right. */
export function placeFrom(kept: string | null, corner: string | null): Place {
  try {
    const value = JSON.parse(kept ?? "null") as unknown;
    if (
      value !== null &&
      typeof value === "object" &&
      typeof (value as Place).x === "number" &&
      typeof (value as Place).y === "number" &&
      Number.isFinite((value as Place).x) &&
      Number.isFinite((value as Place).y)
    ) {
      return { x: clamp01((value as Place).x), y: clamp01((value as Place).y) };
    }
  } catch {
    // Not a place: the corner kept before, if any.
  }
  return CORNER_PLACES[corner ?? ""] ?? CORNER_PLACES["top-right"]!;
}
/** How far one arrow key moves the panel, as a share of the space it moves in. */
const STEP = 0.05;
// The space the panel moves in: 1.5rem in from the sides, and 6.25rem down, as tall as it is.
const SIDE = 24;
const DOWN_REM = 6.25;
const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const keep = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be disabled; controls still work for this visit.
  }
};
// A phone, or any window this narrow (f-mobile-chat): the conversation opens as a modal sheet
// above the ask bar. The workspace has no side padding here, so the window is its width.
const PHONE = "(max-width: 44rem)";
const onPhoneChange = (changed: () => void) => {
  if (typeof matchMedia !== "function") return () => {};
  const query = matchMedia(PHONE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
const onPhone = () => typeof matchMedia === "function" && matchMedia(PHONE).matches;
const onResize = (changed: () => void) => {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
};
const FOCUSABLE =
  "button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select, [tabindex]";

type Props = {
  first: ReactNode;
  second: ReactNode;
  /** The ask bar, given the control that opens the conversation to place inside it. */
  footer: (opener: ReactNode) => ReactNode;
  open: boolean;
  onOpen: (open: boolean) => void;
  expanded?: boolean;
  /** The open tool's history, the panel's second tab beside the conversation (A105); none without a tool. */
  history?: ReactNode;
  /** The tab shown, and choosing another. */
  tab?: PanelTab;
  onTab?: (tab: PanelTab) => void;
  /** Moves on each time another control opens the panel on a tab, which then takes the focus. */
  focusTab?: number;
  /** The control that opened the panel, such as the header's History, to take the focus back. */
  returnFocus?: () => HTMLElement | null;
};

export type PanelTab = "conversation" | "history";
const TABS: readonly PanelTab[] = ["conversation", "history"];

export function Split({
  first,
  second,
  footer,
  open,
  onOpen,
  expanded = false,
  history,
  tab = "conversation",
  onTab,
  focusTab = 0,
  returnFocus,
}: Props) {
  const [position, setPosition] = useState(() =>
    read("tessera.chatPosition") === "docked" ? "docked" : "floating",
  );
  const [place, setPlace] = useState<Place>(() =>
    placeFrom(read("tessera.chatPlace"), read("tessera.chatCorner")),
  );
  // While the panel is dragged: where the pointer and the panel started, and the space it has.
  const moving = useRef<{
    px: number;
    py: number;
    from: Place;
    across: number;
    down: number;
    /** Set once the pointer has moved far enough to be a drag, not a click on a tab. */
    started: boolean;
  } | null>(null);
  const [lifted, setLifted] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [moved, setMoved] = useState("");
  // The share the person chose, if any; until then the conversation opens at SPLIT.initial px.
  const [chosen, setChosen] = useState(() => {
    const value = Number(read("tessera.chatWidth"));
    return Number.isFinite(value) && value > 0 ? value : null;
  });
  const width = useSyncExternalStore(onResize, () => window.innerWidth);
  const min = minShare(width);
  const share = chosen === null ? initialShare(width) : clampShare(chosen, min);
  const resize = (next: number) => {
    setChosen(next);
    keep("tessera.chatWidth", String(next));
  };
  const [dragging, setDragging] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const focusOnOpen = useRef(false);
  const id = useId();
  const menuId = `${id}-menu`;
  const visible = open && !expanded;
  const phone = useSyncExternalStore(onPhoneChange, onPhone, () => false);
  // The sheet is modal: everything but the sheet, the ask bar under it and the app's notices
  // (Cancel, a request's choices) is inert, focus stays in those, and Escape or the scrim closes
  // it, focus returning to Open conversation. Inert, not aria-modal, makes the boundary, so the
  // ask bar and its progress stay inside it for screen readers too.
  const sheet = visible && phone;
  useEffect(() => {
    if (!sheet) return;
    const app = box.current?.closest(".app");
    const outside = [
      ...(app?.querySelectorAll<HTMLElement>(
        ":scope > header, :scope > .setup-banner, :scope > main > :not(.split)",
      ) ?? []),
    ];
    for (const element of outside) element.inert = true;
    return () => {
      for (const element of outside) element.inert = false;
    };
  }, [sheet]);
  useLayoutEffect(() => {
    if (visible && focusOnOpen.current) {
      closer.current?.focus();
      focusOnOpen.current = false;
    }
  }, [visible]);
  const move = (next: Place) => {
    const kept = { x: clamp01(next.x), y: clamp01(next.y) };
    setPlace(kept);
    keep("tessera.chatPlace", JSON.stringify(kept));
    return kept;
  };
  // Where the pointer has taken the panel, from where it started.
  const followed = (event: { clientX: number; clientY: number }, from = moving.current!) => {
    return {
      x:
        from.across > 0
          ? clamp01(from.from.x + (event.clientX - from.px) / from.across)
          : from.from.x,
      y: from.down > 0 ? clamp01(from.from.y + (event.clientY - from.py) / from.down) : from.from.y,
    };
  };
  // Dragged by its header, the grip and tabs included but not Position or Close: once the pointer
  // has moved a few pixels it follows it, and stays where it is dropped; a click on a tab without
  // moving still chooses the tab (A106).
  const startMoving = (event: React.PointerEvent<HTMLElement>) => {
    if (position !== "floating" || sheet || event.button !== 0) return;
    if (
      (event.target as Element).closest(
        "button:not(.conversation-drag):not([role='tab']), [popover]",
      )
    )
      return;
    const panel = event.currentTarget.closest<HTMLElement>(".split-first");
    const area = box.current;
    if (!panel || !area) return;
    const outer = area.getBoundingClientRect();
    const inner = panel.getBoundingClientRect();
    moving.current = {
      px: event.clientX,
      py: event.clientY,
      from: place,
      across: outer.width - 2 * SIDE - inner.width,
      down: DOWN_REM * parseFloat(getComputedStyle(document.documentElement).fontSize),
      started: false,
    };
    // The page follows the pointer until it is let go, wherever it goes; meanwhile the tool
    // ignores it, so a quick move over the tool's frame isn't lost.
    setPressed(true);
    // Still a floating panel on view: closed, docked or turned into a sheet, it stops moving.
    const movable = () =>
      !panel.hidden && area.classList.contains("floating") && !area.classList.contains("sheet");
    const follow = (next: PointerEvent) => {
      const now = moving.current;
      if (!now) return;
      if (!movable()) {
        cancel();
        return;
      }
      if (!now.started) {
        if (Math.hypot(next.clientX - now.px, next.clientY - now.py) < 4) return;
        now.started = true;
        setLifted(true);
      }
      setPlace(followed(next, now));
    };
    const stop = () => {
      document.removeEventListener("pointermove", follow);
      document.removeEventListener("pointerup", drop);
      document.removeEventListener("pointercancel", drop);
      cancelMoving.current = null;
      moving.current = null;
      setPressed(false);
      setLifted(false);
    };
    // Ended without a drop: back where it started, nothing kept.
    const cancel = () => {
      const now = moving.current;
      stop();
      if (now?.started) setPlace(now.from);
    };
    const drop = (next: PointerEvent) => {
      const now = moving.current;
      if (!now?.started || next.type !== "pointerup" || !movable()) {
        cancel();
        return;
      }
      stop();
      move(followed(next, now));
      // A drag that ends over a tab doesn't choose it: the click that follows this release, in
      // the same task, is dropped.
      const swallow = (click: MouseEvent) => {
        click.preventDefault();
        click.stopPropagation();
      };
      document.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => document.removeEventListener("click", swallow, { capture: true }), 0);
    };
    document.addEventListener("pointermove", follow);
    document.addEventListener("pointerup", drop);
    document.addEventListener("pointercancel", drop);
    cancelMoving.current = cancel;
  };
  // A panel closed, docked or unmounted mid-drag stops following the pointer, and its place is
  // not kept.
  const cancelMoving = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelMoving.current?.(), []);
  // Where the focus goes once the panel has closed: the control that opened it, such as History,
  // or Open conversation. Given after it closes, as a sheet leaves the tool inert until then.
  const returnTo = useRef<HTMLElement | null>(null);
  const close = () => {
    cancelMoving.current?.();
    returnTo.current = returnFocus?.() ?? opener.current;
    onOpen(false);
  };
  useLayoutEffect(() => {
    if (visible || !returnTo.current) return;
    returnTo.current.focus();
    returnTo.current = null;
  }, [visible]);
  // Opened on a tab by another control, such as History: the chosen tab takes the focus.
  useLayoutEffect(() => {
    if (focusTab && visible) document.getElementById(`${id}-${tab}-tab`)?.focus();
    // Only when asked again, never on each tab or visibility change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTab]);
  // Keys while the sheet is open, wherever focus is in what stays usable, notices included:
  // Escape closes it, and Tab wraps through the sheet, the ask bar and the notices.
  const sheetKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.defaultPrevented) {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== "Tab") return;
    const app = box.current?.closest(".app") ?? box.current;
    if (!app) return;
    const controls = [
      ...app.querySelectorAll<HTMLElement>(
        `.split-first :is(${FOCUSABLE}), .ask-footer :is(${FOCUSABLE}), :scope > .notice :is(${FOCUSABLE})`,
      ),
    ].filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0);
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  });
  useEffect(() => {
    if (!sheet) return;
    document.addEventListener("keydown", sheetKey);
    return () => document.removeEventListener("keydown", sheetKey);
  }, [sheet]);
  return (
    <div
      ref={box}
      className={[
        "split",
        position,
        visible && "conversation-open",
        sheet && "sheet",
        dragging && "dragging",
        lifted && "moving",
        pressed && "pressed",
        // Which side the floating panel is on, so what is beside it keeps clear of it (A108).
        place.x < 0.5 ? "panel-left" : "panel-right",
      ]
        .filter(Boolean)
        .join(" ")}
      style={
        {
          "--chat-share": chosen === null ? SPLIT.initial + "px" : share + "%",
          "--chat-x": place.x,
          "--chat-y": place.y,
        } as React.CSSProperties
      }
    >
      <div className="split-second" inert={sheet}>
        {second}
      </div>
      {sheet && <div className="sheet-scrim" aria-hidden="true" onClick={close} />}
      <div
        className="split-divider"
        hidden={!visible || position !== "docked"}
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={t("split.label")}
        aria-valuemin={min}
        aria-valuemax={SPLIT.max}
        aria-valuenow={share}
        aria-valuetext={t("split.value", { share: String(share) })}
        onKeyDown={(event) => {
          const next = keyShare(event.key, share, min);
          if (next === undefined) return;
          event.preventDefault();
          resize(next);
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const rect = box.current!.getBoundingClientRect();
          resize(clampShare(((rect.right - event.clientX) / rect.width) * 100, min));
        }}
        onLostPointerCapture={() => setDragging(false)}
      />
      <div
        id={id}
        className="split-first"
        hidden={!visible}
        role={sheet ? "dialog" : undefined}
        aria-label={sheet ? t(history ? "chat.panelLabel" : "chat.label") : undefined}
        onKeyDown={(event) => {
          // Escape first closes an open position menu, wherever focus is; then the conversation.
          const menuOpen = event.currentTarget.querySelector(":popover-open");
          if (event.key === "Escape" && !event.defaultPrevented && !menuOpen) {
            event.preventDefault();
            close();
          }
        }}
      >
        <header className="conversation-head" onPointerDown={startMoving}>
          {position === "floating" && !sheet && (
            <button
              type="button"
              className="icon-button conversation-drag"
              aria-label={t("chat.move")}
              title={t("chat.move")}
              onKeyDown={(event) => {
                // Arrow keys move it in steps, and say where it is now (APP-11).
                const step =
                  event.key === "ArrowLeft"
                    ? { x: -STEP, y: 0 }
                    : event.key === "ArrowRight"
                      ? { x: STEP, y: 0 }
                      : event.key === "ArrowUp"
                        ? { x: 0, y: -STEP }
                        : event.key === "ArrowDown"
                          ? { x: 0, y: STEP }
                          : null;
                if (!step) return;
                event.preventDefault();
                const now = move({ x: place.x + step.x, y: place.y + step.y });
                setMoved(
                  t("chat.moved", {
                    across: Math.round(now.x * 100),
                    down: Math.round(now.y * 100),
                  }),
                );
              }}
            >
              <HostIcon name="grip" />
            </button>
          )}
          {history ? (
            // Conversation and History, as tabs (A105): arrow keys, Home and End move between
            // them, and only the chosen one is in the tab order.
            <div role="tablist" aria-label={t("chat.panelLabel")} className="conversation-tabs">
              {TABS.map((item) => (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  id={`${id}-${item}-tab`}
                  aria-selected={tab === item}
                  aria-controls={`${id}-${item}`}
                  tabIndex={tab === item ? 0 : -1}
                  onClick={() => onTab?.(item)}
                  onKeyDown={(event) => {
                    const next =
                      event.key === "ArrowLeft" || event.key === "Home"
                        ? "conversation"
                        : event.key === "ArrowRight" || event.key === "End"
                          ? "history"
                          : null;
                    if (!next) return;
                    event.preventDefault();
                    onTab?.(next);
                    document.getElementById(`${id}-${next}-tab`)?.focus();
                  }}
                >
                  {t(item === "conversation" ? "chat.label" : "history.heading")}
                </button>
              ))}
            </div>
          ) : (
            <h2>{t("chat.label")}</h2>
          )}
          <button
            type="button"
            className="conversation-position"
            popoverTarget={menuId}
            aria-label={t("chat.position")}
          >
            <HostIcon name="panel" />
            {t("chat.positionShort")}
            <span aria-hidden="true">⌄</span>
          </button>
          {/* Float or dock, a radio group, so arrow keys move between them; then, while floating,
              how to move it (A106). */}
          <div id={menuId} popover="auto" className="conversation-menu">
            <fieldset>
              <legend className="visually-hidden">{t("chat.position")}</legend>
              {(["floating", "docked"] as const).map((value) => (
                <label key={value}>
                  <input
                    type="radio"
                    name={`${id}-position`}
                    value={value}
                    checked={position === value}
                    onChange={() => {
                      cancelMoving.current?.();
                      setPosition(value);
                      keep("tessera.chatPosition", value);
                    }}
                  />
                  {t(value === "floating" ? "chat.float" : "chat.dock")}
                </label>
              ))}
            </fieldset>
            {position === "floating" && (
              <p className="conversation-move-hint">{t("chat.corner")}</p>
            )}
          </div>
          <button
            ref={closer}
            type="button"
            className="icon-button"
            aria-label={t("chat.close")}
            title={t("chat.close")}
            onClick={close}
          >
            <HostIcon name="close" />
          </button>
        </header>
        {/* Where the keyboard moved it, said once. */}
        <p role="status" className="visually-hidden">
          {moved}
        </p>
        {history ? (
          <>
            {/* Both stay mounted, so each keeps its scroll while the other is shown. */}
            <div
              role="tabpanel"
              id={`${id}-conversation`}
              aria-labelledby={`${id}-conversation-tab`}
              className="conversation-tab"
              hidden={tab !== "conversation"}
            >
              {first}
              <p className="conversation-hint">{t("chat.hint")}</p>
            </div>
            <div
              role="tabpanel"
              id={`${id}-history`}
              aria-labelledby={`${id}-history-tab`}
              className="history-tab"
              hidden={tab !== "history"}
            >
              {history}
            </div>
          </>
        ) : (
          <>
            {first}
            <p className="conversation-hint">{t("chat.hint")}</p>
          </>
        )}
      </div>
      <footer className="ask-footer">
        {footer(
          <button
            ref={opener}
            type="button"
            className="ask-open"
            aria-expanded={visible}
            aria-controls={id}
            onClick={() => {
              if (visible) closer.current?.focus();
              else {
                focusOnOpen.current = true;
                onOpen(true);
              }
            }}
          >
            <HostIcon name="chat" />
            <span>{t("chat.open")}</span>
          </button>,
        )}
      </footer>
    </div>
  );
}
