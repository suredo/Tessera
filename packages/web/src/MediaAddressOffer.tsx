// Docs: docs/code/web/package.md
import { useId, useState } from "react";
import { t } from "./i18n/translate.ts";

// The address a running tool's player was blocked from (A110): Tessera offers to add it to the
// tool's own connection, on that connection's own site, which the host checked. Nothing is added
// until the person adds it; once added, the tool starts again and may play from there (A109).

type Props = {
  /** The tool's name. */
  tool: string;
  /** The connection the address would join. */
  connection: string;
  /** The address, an https origin. */
  origin: string;
  /** Adds it; resolves false when the host refused. */
  onAdd: () => Promise<boolean>;
  onDecline: () => void;
};

export function MediaAddressOffer({ tool, connection, origin, onAdd, onDecline }: Props) {
  const id = useId();
  const [adding, setAdding] = useState(false);
  const host = new URL(origin).host;
  return (
    <section aria-labelledby={`${id}-heading`} className="connection-offer media-address-offer">
      <h2 id={`${id}-heading`}>{t("mediaOffer.heading", { tool, host })}</h2>
      <p>{t("mediaOffer.intro", { tool, host, connection })}</p>
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={adding}
          onClick={() => {
            setAdding(true);
            void onAdd().finally(() => setAdding(false));
          }}
        >
          {t("mediaOffer.add")}
        </button>
        <button type="button" disabled={adding} onClick={onDecline}>
          {t("connectionOffer.decline")}
        </button>
      </div>
    </section>
  );
}
