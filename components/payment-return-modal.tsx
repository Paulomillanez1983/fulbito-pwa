"use client";

import { BadgeCheck, CheckCircle2, Clock3, Repeat2, X } from "lucide-react";
import { formatPaymentMoney } from "@/lib/payments";
import type { PaymentRequest } from "@/lib/types";

type MercadoPagoReturnTone = "approved" | "pending" | "error" | "login";

export type MercadoPagoReturnDetails = {
  tone: MercadoPagoReturnTone;
  eyebrow: string;
  title: string;
  body: string;
  primaryAction: string;
};

function compactPaymentTitle(title?: string | null) {
  const cleanTitle = String(title || "").replace(/\s+/g, " ").trim();
  if (!cleanTitle) return "Beneficio Fulbito";
  return cleanTitle.length > 54 ? `${cleanTitle.slice(0, 53).trimEnd()}...` : cleanTitle;
}

export function paymentReturnDetails(status?: string | null, latestRequest?: PaymentRequest | null): MercadoPagoReturnDetails | null {
  if (!status?.startsWith("mercadopago-")) return null;

  if (status === "mercadopago-activation-pending") {
    return {
      tone: "pending",
      eyebrow: "Mercado Pago aprobado",
      title: "Pago recibido",
      body: "Mercado Pago aprobo la operacion. Fulbito esta terminando de activar el beneficio; si no aparece en unos segundos, queda visible para revision inmediata del admin.",
      primaryAction: "Actualizar beneficios"
    };
  }

  const requestApproved = latestRequest?.payment_provider === "mercadopago" && latestRequest.status === "approved";
  const approved = status === "mercadopago-approved" || status === "mercadopago-subscription-approved" || status === "mercadopago-success" || requestApproved;
  if (approved) {
    return {
      tone: "approved",
      eyebrow: "Mercado Pago aprobado",
      title: "Pago aprobado",
      body: "Tu pago fue aprobado. Fulbito crea el alta correspondiente y activa el beneficio automaticamente; si no lo ves al instante, actualiza la app en unos segundos.",
      primaryAction: "Actualizar beneficios"
    };
  }

  if (status === "mercadopago-pending") {
    return {
      tone: "pending",
      eyebrow: "Mercado Pago en proceso",
      title: "Pago en confirmacion",
      body: "Mercado Pago todavia no aprobo la operacion. Fulbito no crea el equipo, torneo o cancha hasta recibir la aprobacion; si no se confirma, se cancela solo.",
      primaryAction: "Actualizar estado"
    };
  }

  if (status === "mercadopago-login-required") {
    return {
      tone: "login",
      eyebrow: "Sesion requerida",
      title: "Volve a entrar con Google",
      body: "Mercado Pago aprobo o proceso el pago, pero Fulbito necesita tu sesion para vincularlo con tu cuenta.",
      primaryAction: "Entrar y actualizar"
    };
  }

  return {
    tone: "error",
    eyebrow: "Mercado Pago",
    title: "No pudimos confirmar el pago",
    body: "La operacion puede haber quedado pendiente o rechazada. Revisamos el pedido desde el panel admin y, si corresponde, lo activamos manualmente.",
    primaryAction: "Revisar de nuevo"
  };
}

export function PaymentReturnModal({
  details,
  onClose,
  onRefresh,
  request
}: {
  details: MercadoPagoReturnDetails;
  onClose: () => void;
  onRefresh: () => void;
  request?: PaymentRequest | null;
}) {
  const Icon = details.tone === "approved" ? CheckCircle2 : details.tone === "pending" ? Clock3 : details.tone === "login" ? BadgeCheck : X;
  return (
    <div className="support-modal payment-return-modal" role="dialog" aria-modal="true" aria-label={details.title} onClick={onClose}>
      <div className={`support-modal__card payment-return-card payment-return-card--${details.tone}`} onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <span>{details.eyebrow}</span>
            <h2>{details.title}</h2>
            <small>Operacion segura con Mercado Pago.</small>
          </div>
          <button aria-label="Cerrar aviso de pago" onClick={onClose} type="button">
            <X size={16} />
          </button>
        </header>
        <div className="payment-return-card__body">
          <span className="payment-return-card__icon" aria-hidden="true">
            <Icon size={28} />
          </span>
          <p>{details.body}</p>
          {request ? (
            <div className="payment-return-card__request">
              <span>Beneficio Pro</span>
              <strong>{compactPaymentTitle(request.title)}</strong>
              <small>{formatPaymentMoney(request.amount)} / {request.status === "approved" ? "activada" : request.status === "checkout_pending" ? "pago iniciado" : request.status === "pending_review" ? "en revision" : request.status}</small>
            </div>
          ) : null}
          <div className="payment-return-card__actions">
            <button className="payment-return-card__primary" onClick={onRefresh} type="button">
              <Repeat2 size={16} />
              {details.primaryAction}
            </button>
            <button onClick={onClose} type="button">Cerrar</button>
          </div>
        </div>
      </div>
    </div>
  );
}
