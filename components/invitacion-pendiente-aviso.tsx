"use client";

import { useEffect, useState } from "react";

import { destinoDeLaPantalla } from "@/lib/destino-actual";
import {
  CLAVE_INVITACION_PENDIENTE,
  convieneOfrecerContinuar,
  leerInvitacionPendiente,
  olvidarInvitacionPendiente,
  type Almacen,
  type ContextoDeInvitacion
} from "@/lib/invitacion-pendiente";

/**
 * EL AVISO DE "TENES UNA INVITACION ESPERANDO".
 *
 * Para quien entro desde un mensaje de WhatsApp, se fue a Google a entrar, y en el medio instalo la app
 * y la abrio DESDE EL ICONO. En ese caso el telefono abre la direccion de arranque y **el enlace de la
 * invitacion no viaja**: sin este aviso, esa persona tendria que volver al chat, buscar el mensaje y
 * empezar de nuevo. Con este aviso, la invitacion la estaba esperando.
 *
 * POR QUE ES DELIBERADAMENTE DISCRETO. No es un cartel ni un modal: es una franja fina arriba, con dos
 * salidas ("Continuar" y "Ahora no"). La persona pudo haber venido a hacer otra cosa —mirar su partido,
 * cargar un resultado— y una invitacion no puede secuestrarle la pantalla.
 *
 * POR QUE NO SE MUESTRA SI YA LA ESTA VIENDO. Ofrecer "continuar" con la invitacion que ya tiene abierta
 * delante es la clase de aviso que molesta y no informa.
 */
export function InvitacionPendienteAviso({
  contextoActual,
  className
}: {
  contextoActual: ContextoDeInvitacion;
  className?: string;
}) {
  const [pendiente, setPendiente] = useState<ContextoDeInvitacion | null>(null);

  useEffect(() => {
    /* `window.localStorage` puede tirar (Safari en modo privado, permisos del navegador). Nunca puede
       voltear la pantalla: si no se puede leer, simplemente no hay aviso. */
    try {
      const almacen = window.localStorage as unknown as Almacen;
      setPendiente(leerInvitacionPendiente(almacen));
    } catch {
      setPendiente(null);
    }
  }, []);

  const ofrecer = convieneOfrecerContinuar(pendiente, contextoActual);
  if (!pendiente || !ofrecer) return null;

  const destino = destinoDeLaPantalla({
    inviteCode: pendiente.invite,
    joinCode: pendiente.join,
    inviteTeamCode: pendiente.team,
    friendlyCode: pendiente.friendly
  });

  function descartar() {
    try {
      olvidarInvitacionPendiente(window.localStorage as unknown as Almacen);
    } catch {
      /* Si no se puede borrar, se esconde igual: la persona ya dijo que no. */
    }
    setPendiente(null);
  }

  return (
    <div className={["invitacion-pendiente", className].filter(Boolean).join(" ")} role="status">
      <span className="invitacion-pendiente__texto">
        <strong>Tenés una invitación esperando.</strong> Podés retomarla donde la dejaste.
      </span>
      <span className="invitacion-pendiente__acciones">
        <a className="invitacion-pendiente__continuar" href={destino}>
          Continuar
        </a>
        <button className="invitacion-pendiente__descartar" onClick={descartar} type="button">
          Ahora no
        </button>
      </span>
      {/* Se deja la clave a la vista para poder revisar el dato desde el telefono si algo no cuadra. */}
      <span hidden data-clave={CLAVE_INVITACION_PENDIENTE} />
    </div>
  );
}
