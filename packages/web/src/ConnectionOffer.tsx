import type { ConnectionInput, ConnectionOffer as Offer } from "@tessera/contracts";
import { useId, useState } from "react";
import { AddForm, offerFields } from "./Connections.tsx";
import { t } from "./i18n/translate.ts";

// A connection Tessera offers when a request needs a service none of the person's reaches (A104):
// what it is for, the service, its addresses and how a key would be sent, said before anything is
// added. Add and continue adds it as offered and asks the request again; a service that needs a
// key, or Change it first, opens the Settings form filled in, where the person types the key, which
// never reaches a model; Not now adds nothing. The host checks what is added as it checks the
// Settings form (CON-01).

type Props = {
  offer: Offer;
  /** True while a request runs: nothing can be added meanwhile. */
  working: boolean;
  /** Adds the connection and asks the request again; resolves false when the host refused it. */
  onAdd: (input: ConnectionInput) => Promise<boolean>;
  onDecline: () => void;
};

const keyWay = (offer: Offer) =>
  offer.auth.kind === "none"
    ? t("connectionOffer.keyNone")
    : offer.auth.kind === "header"
      ? t("connectionOffer.keyHeader", { header: offer.auth.name })
      : t("connectionOffer.keyQuery", { parameter: offer.auth.name });

export function ConnectionOffer({ offer, working, onAdd, onDecline }: Props) {
  const id = useId();
  // A key is the person's to type, so a service that needs one goes straight to the form.
  const [changing, setChanging] = useState(offer.auth.kind !== "none");
  const [adding, setAdding] = useState(false);
  const busy = working || adding;
  const add = async (input: ConnectionInput) => {
    setAdding(true);
    try {
      return await onAdd(input);
    } finally {
      setAdding(false);
    }
  };

  return (
    <section aria-labelledby={`${id}-heading`} className="connection-offer">
      <h2 id={`${id}-heading`}>{t("connectionOffer.heading", { service: offer.service })}</h2>
      <p>
        {t("connectionOffer.intro", {
          purpose: offer.purpose.replace(/[.\s]+$/, ""),
          service: offer.service,
        })}
      </p>
      <dl>
        <dt>{t("connections.name")}</dt>
        <dd>{offer.name}</dd>
        <dt>{t("connections.addresses")}</dt>
        <dd>{offer.origins.join(", ")}</dd>
        <dt>{t("connections.key")}</dt>
        <dd>{keyWay(offer)}</dd>
      </dl>
      {changing ? (
        <AddForm
          initial={offerFields(offer)}
          submit={t("connectionOffer.add")}
          locked={busy}
          onAdd={add}
          // Kept: the request goes on and says its own outcome, so nothing is declined here.
          onDone={() => undefined}
          onCancel={onDecline}
        />
      ) : (
        <div className="connection-offer-actions">
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() =>
              void add({ name: offer.name, origins: offer.origins, auth: offer.auth, key: null })
            }
          >
            {t("connectionOffer.add")}
          </button>
          <button type="button" disabled={busy} onClick={() => setChanging(true)}>
            {t("connectionOffer.change")}
          </button>
          <button type="button" disabled={busy} onClick={onDecline}>
            {t("connectionOffer.decline")}
          </button>
        </div>
      )}
    </section>
  );
}
