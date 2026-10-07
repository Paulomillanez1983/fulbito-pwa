"use client";

/*
 * LA ZONA DELICADA DE UN TORNEO: ARCHIVAR Y ELIMINAR, AL FINAL Y CON EL MOTIVO A LA VISTA.
 *
 * LO QUE FALTABA
 *
 * El dueno lo reporto dos veces, 07/10/2026: "tampoco veo la posibilidad de eliminar un torneo" y despues,
 * buscandolo en la pantalla, "el boton eliminar torneo no existe". Tenia razon: la ruta del servidor existia
 * y estaba probada, pero NINGUNA PANTALLA LA LLAMABA. Un boton que no esta no se encuentra buscando mejor.
 *
 * POR QUE ARCHIVAR ES LA ACCION GRANDE Y ELIMINAR LA CHICA
 *
 * Su torneo tiene 31 partidos y 16 equipos cargados. Con ese contenido, "eliminar" casi nunca es lo que se
 * quiere: lo que se quiere es que deje de estorbar en la lista, y eso es archivar -que ademas se deshace-.
 * Las dos acciones dicen QUE PASA, no solo como se llaman: "Sale de la lista. El historial queda." contra
 * "Se borra para siempre.". Es el encuadre de perdida: la persona decide sabiendo que pierde.
 *
 * APAGADO CON MOTIVO, NO ESCONDIDO
 *
 * Cuando el torneo tiene contenido, el boton de eliminar queda apagado y DEBAJO dice por que, con los
 * numeros. Esconder el motivo deja al usuario buscando un boton que no existe, que es exactamente el reporte.
 * El motivo sale de `lib/tarjeta-de-torneo.ts`, LA MISMA funcion que usa el servidor para rechazar el borrado:
 * lo que se lee en pantalla y lo que aplica el servidor no pueden decir cosas distintas.
 *
 * DOS TOQUES PARA BORRAR, UNO PARA ARCHIVAR
 *
 * Borrar es lo unico que no se puede deshacer, asi que el primer toque no borra: cambia el boton por la
 * pregunta. Archivar se deshace con el boton de al lado, asi que no necesita confirmacion.
 *
 * Nace en su propio archivo por la regla del 07/10/2026: la pantalla grande tiene tope de 270.000 bytes y
 * una prueba de seguridad lo vigila.
 */

import { useState } from "react";
import type { ArenaTournament } from "@/lib/types";
import { resumenDeTorneo } from "@/lib/tarjeta-de-torneo";

export function ZonaDelicadaDelTorneo({
  equiposAnotados,
  esOrganizador,
  onCambio,
  partidosCargados,
  tournament
}: {
  equiposAnotados: number;
  /** Solo quien organiza puede archivar o eliminar. Al resto no se le muestra una puerta que no abre. */
  esOrganizador: boolean;
  /** Se llama cuando el servidor acepto el cambio, para que la pantalla se vuelva a pedir. */
  onCambio?: () => void;
  partidosCargados: number;
  tournament: ArenaTournament;
}) {
  const [confirmandoBorrado, setConfirmandoBorrado] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState("");

  const resumen = resumenDeTorneo({ equiposAnotados, partidosCargados, tournament });
  const archivado = tournament.status === "archived";
  if (!esOrganizador) return null;

  async function archivar() {
    if (trabajando) return;
    setTrabajando(true);
    setAviso("");
    try {
      const response = await fetch(`/api/tournaments/${tournament.id}`, {
        body: JSON.stringify({ archived: !archivado }),
        headers: { "Content-Type": "application/json" },
        method: "PATCH"
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "No se pudo cambiar el estado del torneo.");
      setAviso(archivado ? "El torneo volvio a la lista." : "El torneo quedo archivado. El historial sigue ahi.");
      onCambio?.();
    } catch (error) {
      setAviso(error instanceof Error ? error.message : "No se pudo cambiar el estado del torneo.");
    } finally {
      setTrabajando(false);
    }
  }

  async function eliminar() {
    if (trabajando) return;
    setTrabajando(true);
    setAviso("");
    try {
      const response = await fetch(`/api/tournaments/${tournament.id}`, { method: "DELETE" });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "No se pudo eliminar el torneo.");
      setAviso("El torneo se elimino.");
      onCambio?.();
    } catch (error) {
      setAviso(error instanceof Error ? error.message : "No se pudo eliminar el torneo.");
      setConfirmandoBorrado(false);
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <section className="zona-delicada" aria-label={`Archivar o eliminar ${tournament.name}`}>
      <p className="zona-delicada__titulo">Zona delicada</p>

      <div className="zona-delicada__fila">
        <button className="zona-delicada__accion zona-delicada__accion--archivar" disabled={trabajando} onClick={archivar} type="button">
          {archivado ? "Volver a la lista" : "Archivar"}
        </button>
        <small className="zona-delicada__nota">
          {archivado ? "Vuelve a aparecer entre tus torneos." : "Sale de la lista. El historial queda, y se puede deshacer."}
        </small>
      </div>

      <div className="zona-delicada__fila">
        {confirmandoBorrado ? (
          <>
            <button className="zona-delicada__accion zona-delicada__accion--borrar" disabled={trabajando} onClick={eliminar} type="button">
              {trabajando ? "Borrando" : "Si, borrar para siempre"}
            </button>
            <button className="zona-delicada__accion zona-delicada__accion--cancelar" disabled={trabajando} onClick={() => setConfirmandoBorrado(false)} type="button">
              Me arrepenti
            </button>
          </>
        ) : (
          <button
            className="zona-delicada__accion zona-delicada__accion--borrar"
            disabled={trabajando || !resumen.puedeEliminar}
            onClick={() => setConfirmandoBorrado(true)}
            type="button"
          >
            Eliminar torneo
          </button>
        )}
        {/*
          La nota del borrado es el motivo cuando esta apagado, y la advertencia cuando esta disponible.
          Nunca las dos: seria repetir la misma linea dos veces.
        */}
        <small className="zona-delicada__nota">
          {resumen.puedeEliminar
            ? "Se borra para siempre. No se puede deshacer."
            : resumen.motivoDeBloqueo}
        </small>
      </div>

      {aviso ? <p className="zona-delicada__aviso">{aviso}</p> : null}
    </section>
  );
}
