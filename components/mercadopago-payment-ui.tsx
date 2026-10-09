"use client";

import { LoaderCircle } from "lucide-react";

export function MercadoPagoBrandMark() {
  return (
    <span className="mp-brandmark">
      <img alt="" aria-hidden="true" src="/brands/mercado-pago.svg" />
      <span>Mercado Pago</span>
    </span>
  );
}

/*
 * EL BOTON PRINCIPAL DE PAGO ES UN BOTON COMUN, NO EL DESLIZABLE CON LA PELOTA (09/10/2026).
 *
 * El dueño lo pidio con estas palabras: "Tiene un boton que ya dijimos que vamos a sacar: el boton con la
 * cancha y la pelota". Ese boton era `SlideSubmitButton`: para confirmar habia que ARRASTRAR una pelota
 * por una cancha dibujada, un gesto que no existe en ninguna otra pantalla de la app.
 *
 * NO ES UNA DECISION NUEVA NI UN GUSTO: el mismo pedido ya se habia aplicado en dos lugares con la misma
 * frase ("necesitamos un boton convencional, un boton como los que tenemos en toda la aplicacion"), y esta
 * pieza es la que quedaba. Ver `components/torneo/alta-de-torneo.tsx` (el pie del alta, linea ~237) y
 * `components/arena-actions.tsx` (el guardado del equipo, linea ~143). Se usa el MISMO lenguaje: el
 * degradado dorado, el radio de 11 y el alto de 44-46 que ya tiene `.creator-form > button`, para que la
 * pantalla de pago no invente un control que el resto de la app no tiene.
 *
 * Y NO HAY ETIQUETA QUE ROTA. Antes el boton cambiaba de texto segun lo que faltaba -"Elegí cómo pagar",
 * "Completa los datos", "Adjunta comprobante"- y quedaba GRIS E INMOVIL con el motivo escrito ADENTRO del
 * propio boton. La regla que ya rige en el wizard de aceptacion es la contraria: el boton se lee siempre
 * como la ACCION ("Transferir y activar Equipo Pro"), y lo que falta se dice EN UNA LINEA AL LADO, no
 * dentro del boton. Por eso `disabledLabel` sigue aceptandose -para no romper a quien todavia lo pasa- pero
 * ya no se dibuja.
 *
 * EL UNICO MOTIVO PARA APAGAR EL BOTON ES EL ENVIO. `pending` (un submit en vuelo) y `sent` (ya enviado)
 * siguen apagandolo: es el guardia de doble envio, y ese se queda.
 */
export function SubmitButton({
  pending,
  idle,
  disabled = false,
  sent,
  mercadoPago = false
}: {
  pending: boolean;
  idle: string;
  /**
   * Se conserva por compatibilidad con los formularios que todavia lo pasan. Ya NO define una etiqueta que
   * rota: si esta prendido, el boton se apaga pero sigue mostrando la accion, no el motivo.
   */
  disabled?: boolean;
  sent: boolean;
  /** Sin uso: la razon de lo que falta se dice afuera del boton. Se mantiene en el tipo para no romper. */
  disabledLabel?: string;
  mercadoPago?: boolean;
}) {
  const bloqueado = pending || disabled || sent;
  if (mercadoPago) {
    return (
      <button className="mercado-pago-submit" disabled={bloqueado} type="submit">
        <MercadoPagoBrandMark />
        <span>
          {pending ? (
            <>
              <LoaderCircle className="button-spinner" size={16} />
              Abriendo Mercado Pago
            </>
          ) : sent ? (
            "Pago iniciado"
          ) : (
            idle
          )}
        </span>
      </button>
    );
  }
  return (
    <button className="payment-submit" disabled={bloqueado} type="submit">
      {pending ? (
        <>
          <LoaderCircle className="button-spinner" size={16} />
          Enviando
        </>
      ) : sent ? (
        "Enviado"
      ) : (
        idle
      )}
    </button>
  );
}
