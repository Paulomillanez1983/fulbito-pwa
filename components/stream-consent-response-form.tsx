"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, LoaderCircle, ShieldCheck, XCircle } from "lucide-react";

type ConsentView = {
  targetType: "live_event" | "friendly_match";
  participantLabel: string;
  guardianName: string | null;
  isMinor: boolean;
  consentScope: string[];
  status: "pending" | "approved" | "rejected" | "revoked" | "expired";
  expiresAt: string;
  approvedAt: string | null;
  rejectedAt: string | null;
  revokedAt: string | null;
  targetTitle: string | null;
};

type Props = {
  consent: ConsentView;
  token: string;
};

function statusCopy(status: ConsentView["status"]) {
  if (status === "approved") return "Autorizacion registrada";
  if (status === "rejected") return "Autorizacion rechazada";
  if (status === "revoked") return "Autorizacion revocada";
  if (status === "expired") return "Link vencido";
  return "Pendiente de respuesta";
}

function scopeLabel(scope: string) {
  const labels: Record<string, string> = {
    live: "transmitir en vivo",
    replay: "dejar repeticion",
    clips: "crear clips",
    photo: "usar imagen/foto del partido"
  };
  return labels[scope] ?? scope;
}

export function StreamConsentResponseForm({ consent: initialConsent, token }: Props) {
  const [consent, setConsent] = useState(initialConsent);
  const [decision, setDecision] = useState<"approved" | "rejected" | "revoked">("approved");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const canRespond = consent.status === "pending";
  const canRevoke = consent.status === "approved";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch(`/api/stream-consents/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          decision,
          responderName: String(form.get("responderName") || ""),
          responderDocumentLast4: String(form.get("responderDocumentLast4") || ""),
          responderRelation: String(form.get("responderRelation") || ""),
          responderContact: String(form.get("responderContact") || ""),
          responseNote: String(form.get("responseNote") || "")
        })
      });
      const result = await response.json() as { consent?: ConsentView; message?: string; error?: string };
      if (!response.ok || !result.consent) throw new Error(result.error || "No se pudo registrar la respuesta.");
      setConsent(result.consent);
      setMessage(result.message || "Respuesta registrada.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo registrar la respuesta.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stream-consent-shell">
      <article className="stream-consent-card">
        <header>
          <span><ShieldCheck size={16} /> Fulbito Arena</span>
          <h1>Autorizacion de imagen y voz</h1>
          <p>{consent.targetTitle ?? "Partido Fulbito"} / {consent.targetType === "friendly_match" ? "amistoso" : "torneo"}</p>
        </header>

        <div className={`stream-consent-status is-${consent.status}`}>
          {consent.status === "approved" ? <CheckCircle2 size={18} /> : consent.status === "pending" ? <ShieldCheck size={18} /> : <XCircle size={18} />}
          <strong>{statusCopy(consent.status)}</strong>
        </div>

        <dl className="stream-consent-summary">
          <div>
            <dt>Participante</dt>
            <dd>{consent.participantLabel}</dd>
          </div>
          <div>
            <dt>Uso solicitado</dt>
            <dd>{consent.consentScope.map(scopeLabel).join(", ")}</dd>
          </div>
          <div>
            <dt>Vence</dt>
            <dd>{new Date(consent.expiresAt).toLocaleDateString("es-AR")}</dd>
          </div>
        </dl>

        {canRespond || canRevoke ? (
          <form className="stream-consent-form" onSubmit={submit}>
            <div className="stream-consent-form__decision">
              {canRespond ? (
                <>
                  <button className={decision === "approved" ? "is-active" : ""} onClick={() => setDecision("approved")} type="button">Autorizar</button>
                  <button className={decision === "rejected" ? "is-active" : ""} onClick={() => setDecision("rejected")} type="button">No autorizar</button>
                </>
              ) : null}
              {canRevoke ? (
                <button className={decision === "revoked" ? "is-active" : ""} onClick={() => setDecision("revoked")} type="button">Revocar</button>
              ) : null}
            </div>
            <input name="responderName" placeholder="Nombre y apellido del responsable" required={decision !== "revoked"} />
            <input name="responderRelation" placeholder="Relacion: madre, padre, tutor, responsable" required={decision === "approved"} />
            <input inputMode="numeric" maxLength={4} name="responderDocumentLast4" placeholder="Ultimos 4 del DNI (opcional)" />
            <input name="responderContact" placeholder="Telefono o email de contacto" />
            <textarea name="responseNote" placeholder="Nota opcional" rows={3} />
            <button disabled={busy} type="submit">
              {busy ? <LoaderCircle className="button-spinner" size={16} /> : <ShieldCheck size={16} />}
              Registrar respuesta
            </button>
          </form>
        ) : (
          <p className="stream-consent-closed">Este link ya no admite nuevas respuestas. Si necesitás cambiar algo, pedí a Fulbito un nuevo enlace o usá revocación si figura disponible.</p>
        )}

        {message ? <p className="stream-consent-message">{message}</p> : null}
        <footer>
          Fulbito registra esta respuesta para operar vivos, replays y clips con control. La publicacion final queda sujeta a revision administrativa.
        </footer>
      </article>
    </section>
  );
}
