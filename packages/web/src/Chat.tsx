import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ShownMessage } from "./chat.ts";
import { HostIcon } from "./HostIcon.tsx";
import { t } from "./i18n/translate.ts";

// The chat (APP-01, APP-03): the open workspace's conversation, what the person asked and what
// Tessera answered. The workspace ask bar lives in the footer; the empty screen can add it here.
// A log, so a screen reader reads each new
// message as it comes, Tessera's replies included, once (GEN-08); the request's progress stays
// the request box's own status.

type Props = {
  messages: readonly ShownMessage[];
  /** The request box, and anything else under the conversation, such as Cancel. */
  children?: ReactNode;
  /** Opens History at a version a reply made, from the reply's link (A107). */
  onVersion?: (version: number) => void;
  /**
   * The message a version's link in History points to, highlighted, and when it was asked for:
   * each time it is asked for, it is scrolled into view and takes the focus (A107).
   */
  linked?: { number: number; asked: number };
};

export function Chat({ messages, children, onVersion, linked }: Props) {
  const end = useRef<HTMLDivElement>(null);
  // A conversation longer than its panel scrolls, and so takes the keyboard's focus too, so the
  // arrow keys can scroll it, such as in the phone's sheet (APP-11); one that fits adds no stop.
  const section = useRef<HTMLElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const node = section.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const measure = () => setScrolls(node.scrollHeight > node.clientHeight + 1);
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    for (const child of node.children) watch.observe(child);
    measure();
    return () => watch.disconnect();
  }, [messages.length]);
  const target = useRef<HTMLDivElement>(null);
  // The newest message in view, without moving the page around it.
  const newest = messages.at(-1);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "nearest" });
  }, [newest]);
  // Asked for from History: the message the version came from, in view and focused.
  useEffect(() => {
    if (!linked) return;
    target.current?.scrollIntoView?.({ block: "center" });
    target.current?.focus({ preventScroll: true });
    // Only when asked again, not as messages come.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked?.asked]);
  return (
    <section
      ref={section}
      className="chat"
      aria-label={t("chat.label")}
      tabIndex={scrolls ? 0 : undefined}
    >
      {messages.length === 0 && <p>{t("chat.empty")}</p>}
      <div className="chat-log" role="log" aria-label={t("chat.log")}>
        {messages.map((message, index) => {
          const isLinked = linked !== undefined && message.number === linked.number;
          return (
            <div
              key={message.number ?? `local-${index}`}
              ref={isLinked ? target : index === messages.length - 1 ? end : undefined}
              className={[
                message.from === "person" ? "from-person" : "from-tessera",
                isLinked && "chat-linked",
              ]
                .filter(Boolean)
                .join(" ")}
              tabIndex={isLinked ? -1 : undefined}
            >
              <span className="chat-speaker">
                {message.from === "person" ? t("chat.you") : t("chat.tessera")}
              </span>
              <p className="chat-text">
                {/* A blank line between paragraphs stays in the text, shown as the mockups' gap. */}
                {message.text.split(/(\n{2,})/).map((part, at) =>
                  at % 2 ? (
                    <span key={at} className="chat-gap">
                      {part}
                    </span>
                  ) : (
                    part
                  ),
                )}
              </p>
              {/* The version this reply made, opened in History (A107). */}
              {message.from === "tessera" && message.version !== undefined && onVersion && (
                <button
                  type="button"
                  className="chat-version"
                  aria-label={t("chat.versionLink", { index: message.version })}
                  onClick={() => onVersion(message.version!)}
                >
                  <HostIcon name="history" />
                  {t("history.version", { index: message.version })}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {children}
    </section>
  );
}
