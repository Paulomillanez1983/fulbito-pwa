"use client";

import { LoaderCircle } from "lucide-react";
import { SlideSubmitButton } from "@/components/slide-submit-button";

export function MercadoPagoBrandMark() {
  return (
    <span className="mp-brandmark">
      <img alt="" aria-hidden="true" src="/brands/mercado-pago.svg" />
      <span>Mercado Pago</span>
    </span>
  );
}

export function SubmitButton({
  pending,
  idle,
  disabled,
  sent,
  disabledLabel = "Completa los datos",
  mercadoPago = false
}: {
  pending: boolean;
  idle: string;
  disabled: boolean;
  sent: boolean;
  disabledLabel?: string;
  mercadoPago?: boolean;
}) {
  if (mercadoPago) {
    return (
      <button className="mercado-pago-submit" disabled={disabled || pending || sent} type="submit">
        <MercadoPagoBrandMark />
        <span>
          {pending ? (
            <>
              <LoaderCircle className="button-spinner" size={16} />
              Abriendo Mercado Pago
            </>
          ) : sent ? (
            "Pago iniciado"
          ) : disabled ? (
            disabledLabel
          ) : (
            idle
          )}
        </span>
        <small>Pago seguro</small>
      </button>
    );
  }
  return (
    <SlideSubmitButton complete={sent} disabled={disabled} disabledLabel={disabledLabel} idle={idle} pendingLabel="Enviando" submitting={pending} />
  );
}
