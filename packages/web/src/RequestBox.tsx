import { useState, type ReactNode } from "react";
import { HostIcon } from "./HostIcon.tsx";
import { t } from "./i18n/translate.ts";
import type { Progress } from "./progress.ts";

// Where the person says what they need (GEN-01): the ask bar, one rounded bar with the field, the
// way into the conversation and a send button (APP-01, the redesign's a-focus mockup), the start
// of the chat (#132). It is offered only once the setup check passes (PLAT-03). Whether a request
// is running is the app's to know, not this box's, so leaving the screen and coming back doesn't
// let a second one in while the first runs. The field keeps one line's height, so typing never
// changes the layout around it (APP-01); Shift+Enter still starts a new line, which scrolls.

type Props = {
  /** True while a request runs: the box says so and takes no other. */
  working: boolean;
  /**
   * The running request's stage and elapsed time (GEN-16). The stage is the status a screen
   * reader announces when it changes; the seconds sit beside it, outside the live region, so they
   * aren't read out every second.
   */
  progress?: Progress;
  /** Carries out the request; resolves when the app has said what happened. */
  onRequest: (request: string) => Promise<void>;
  /** The field's hint: an example tool by default, or asking for a change while a tool is open. */
  placeholder?: string;
  /** The control that opens the conversation, shown inside the bar before send. */
  conversation?: ReactNode;
  /**
   * `large` is the first-run screen's field: three lines, a hint and a named Send (A100). The
   * footer's bar is the default.
   */
  size?: "bar" | "large";
  /** Shown but off, such as before setup passes (A100); the field and Send take nothing. */
  disabled?: boolean;
  /** False where the screen shows the progress itself, as the first run's conversation (A100). */
  showProgress?: boolean;
  /**
   * Stops the running request: while one runs, Send's place holds Stop, a stop sign named
   * "Cancel request" (A108). Without it, Send stays, off.
   */
  onStop?: () => void;
  /** True once Stop was pressed and the request is stopping: Stop is off. */
  stopping?: boolean;
  /** False once the running request can no longer be stopped, such as once it was: Send shows, off. */
  stoppable?: boolean;
};

export function RequestBox({
  working,
  progress,
  onRequest,
  placeholder,
  conversation,
  size = "bar",
  disabled = false,
  showProgress = true,
  onStop,
  stopping = false,
  stoppable = true,
}: Props) {
  // While a request runs, Stop takes Send's place (A108).
  const stop = working && stoppable && onStop;
  const [request, setRequest] = useState("");
  const off = working || disabled;
  const send = async () => {
    const text = request.trim();
    if (!text || off) return;
    await onRequest(text);
    setRequest("");
  };
  const label = (
    <label htmlFor="request" className="visually-hidden">
      {t("request.label")}
    </label>
  );
  const field = (
    <textarea
      id="request"
      rows={size === "large" ? 3 : 1}
      value={request}
      placeholder={
        working && size === "large"
          ? t("request.workingPlaceholder")
          : (placeholder ?? t("request.placeholder"))
      }
      disabled={off}
      onChange={(event) => setRequest(event.target.value)}
      onKeyDown={(event) => {
        // Enter sends; Shift+Enter starts a new line.
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          void send();
        }
      }}
    />
  );
  return (
    <div className={size === "large" ? "request large" : "request"}>
      {size === "large" ? (
        <div className="ask-card">
          {label}
          {field}
          <div className="ask-card-foot">
            <p>{disabled || working ? "" : t("request.hint")}</p>
            {stop ? (
              <button
                type="button"
                className="primary ask-card-send ask-stop"
                disabled={stopping}
                onClick={onStop}
              >
                <HostIcon name="stop" />
                {t("request.cancel")}
              </button>
            ) : (
              <button
                type="button"
                className="primary ask-card-send"
                disabled={off}
                onClick={() => void send()}
              >
                <HostIcon name="send" />
                {t("request.send")}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="ask-bar">
          <HostIcon name="chat" />
          {label}
          {field}
          {conversation}
          {stop ? (
            <button
              type="button"
              className="primary icon-button ask-send ask-stop"
              aria-label={t("request.cancel")}
              title={t("request.cancel")}
              disabled={stopping}
              onClick={onStop}
            >
              <HostIcon name="stop" />
            </button>
          ) : (
            <button
              type="button"
              className="primary icon-button ask-send"
              aria-label={t("request.send")}
              title={t("request.send")}
              disabled={off}
              onClick={() => void send()}
            >
              <HostIcon name="send" />
            </button>
          )}
        </div>
      )}
      {showProgress && <RequestProgress working={working} progress={progress} />}
    </div>
  );
}

/** The running request's stage, a status a screen reader announces, and its seconds beside it. */
export function RequestProgress({ working, progress }: { working: boolean; progress?: Progress }) {
  return (
    <div className="request-progress">
      <p role="status">{working ? (progress?.status ?? t("request.working")) : ""}</p>
      {working && progress && <p className="request-elapsed">{progress.elapsed}</p>}
    </div>
  );
}
