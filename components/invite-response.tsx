"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { BellRing, Check, LoaderCircle, X } from "lucide-react";

import { responderInvitacion } from "@/app/i/actions";
import { PushPermissionButton } from "@/components/push-permission-button";

/**
 * Aceptar o no una invitacion, y el pedido de permiso en el momento correcto.
 *
 * EL PERMISO SE PIDE ACA, DESPUES DE ACEPTAR, Y NO ANTES
 * El permiso de notificaciones es de una sola vez: si se pide al abrir la app, la
 * respuesta por defecto es "no", el navegador NO vuelve a preguntar, y el canal se
 * pierde para siempre sin haberlo tenido nunca. Aca la persona acaba de entrar en algo
 * que se mueve: el aviso tiene un motivo evidente, y aceptar es el momento en el que
 * mas sentido tiene pedirlo.
 *
 * Ademas, el canal base no depende de esto: la campanita dentro de la app funciona
 * igual. Un "no" al push no deja a nadie incomunicado, y por eso pedirlo no es una
 * apuesta.
 */

export function InviteResponse({ code, destino, kind }: { code: string; destino: string; kind?: string }) {
  const [pendiente, startTransition] = useTransition();
  const [resultado, setResultado] = useState<{ ok: boolean; message: string; status?: string } | null>(null);
  const [eleccion, setEleccion] = useState<"accepted" | "declined" | null>(null);

  function responder(accept: boolean) {
    startTransition(async () => {
      const respuesta = await responderInvitacion(code, accept);
      setResultado(respuesta);
      if (respuesta.ok) setEleccion(accept ? "accepted" : "declined");
    });
  }

  if (eleccion === "accepted" || (resultado?.ok && resultado.status === "accepted")) {
    return (
      <div className="invite-accepted">
        <p className="invite-ok">
          <Check size={16} />
          {resultado?.message || "Listo, quedaste dentro."}
        </p>

        {kind === "team_player" ? (
          <p className="invite-next">
            Falta un paso: entrar al equipo y cargar tu ficha en el plantel.
            <Link className="primary-button" href="/app?tab=squad">
              Ir al plantel
            </Link>
          </p>
        ) : (
          <Link className="primary-button" href="/app">
            Entrar a Fulbito
          </Link>
        )}

        <div className="invite-push">
          <strong>
            <BellRing size={16} />
            Que no se te pase
          </strong>
          <p>
            Activa los avisos y te enteramos cuando {destino ? `se mueva ${destino}` : "pase algo"} aunque tengas la app
            cerrada.
          </p>
          <PushPermissionButton />
        </div>
      </div>
    );
  }

  if (eleccion === "declined" || (resultado?.ok && resultado.status === "declined")) {
    return (
      <div className="invite-declined">
        <p className="invite-ok">
          <X size={16} />
          {resultado?.message || "Le avisamos a quien te invito."}
        </p>
        <Link className="button" href="/">
          Ir a Fulbito
        </Link>
      </div>
    );
  }

  return (
    <div className="invite-actions">
      <button className="primary-button" disabled={pendiente} onClick={() => responder(true)} type="button">
        {pendiente ? <LoaderCircle className="button-spinner" size={16} /> : <Check size={16} />}
        Aceptar
      </button>
      <button className="ghost-button" disabled={pendiente} onClick={() => responder(false)} type="button">
        <X size={16} />
        Ahora no
      </button>
      {resultado && !resultado.ok ? <p className="invite-error">{resultado.message}</p> : null}
    </div>
  );
}
