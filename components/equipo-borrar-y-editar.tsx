"use client";

/**
 * EDITAR UN EQUIPO Y BORRARLO, DESDE LA PANTALLA "EQUIPO".
 *
 * POR QUE ESTE ARCHIVO APARTE
 *
 * La regla del proyecto (TOPE-DE-PESO.md) es que cada pieza nueva entra en su propio archivo y se exporta
 * a la pantalla grande. `arena-experience.tsx` esta contra el tope de 270.000 bytes, asi que esta pieza
 * vive aca y la pantalla grande solo la monta con una linea. El estado y la dependencia van en una sola
 * direccion: la pieza recibe `data` y `team`, no toca la pantalla.
 *
 * POR QUE ESTA PIEZA HACE FALTA
 *
 * Hasta hoy un equipo se podia crear y no se podia ni editar su nombre ni borrarlo: el dueño quedaba con
 * un club duplicado o con el nombre mal escrito para siempre. Editar la identidad se resuelve con
 * `PATCH /api/teams` y borrar con `DELETE /api/teams`; las dos rutas comprueban el dueño y distinguen un
 * rechazo de la base de un guardado real (con RLS, un update/delete que no pasa la politica afecta CERO
 * filas y NO da error).
 *
 * LA BAJA ES EN DOS PASOS, Y EL PRIMER PASO DICE QUE SE LLEVA PUESTO
 *
 * Borrar un equipo no se deshace, asi que no puede salir de un roce (es la misma regla que la baja de un
 * jugador del plantel). Y la lista de consecuencias se calcula con los DATOS REALES de esa pantalla -los
 * jugadores, las inscripciones y los amistosos que ese equipo tiene hoy- en vez de con una frase generica
 * que prometa algo que no pasa. La promesa y el borrado salen del mismo lugar.
 */

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, ShieldPlus, Trash2 } from "lucide-react";
import type { ArenaData, ArenaTeam } from "@/lib/types";

export function EquipoBorrarYEditar({ data, team }: { data: ArenaData; team: ArenaTeam }) {
  /*
   * LA LISTA TIENE QUE REFLEJAR EL BORRADO SIN QUE EL USUARIO RECARGUE A MANO.
   *
   * El 08/10/2026, en la prueba del telefono, el equipo se borro en la base y la pantalla SIGUIO
   * MOSTRANDOLO: hubo que recargar para ver la verdad. La causa no era la base -que estaba bien- sino
   * el mecanismo de refresco: se usaba `window.location.reload()`. En una app INSTALADA en el celular
   * esa recarga la contesta el service worker con la copia que ya tenia, asi que la pantalla vuelve a
   * dibujar los datos viejos. El mismo archivo hermano de esta pantalla (el borrado de un jugador, en
   * `arena-experience.tsx`) ya usa `router.refresh()` por el mismo motivo: vuelve a pedir los datos al
   * servidor SIN recargar la pagina, conserva la seccion abierta y la posicion de scroll, y no pasa por
   * la copia del service worker. Es el mecanismo que el repo ya eligio; aca se usa el mismo.
   */
  const router = useRouter();
  const [guardando, setGuardando] = useState(false);
  const [guardarMessage, setGuardarMessage] = useState("");
  const [confirmandoBaja, setConfirmandoBaja] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const [bajaMessage, setBajaMessage] = useState("");

  const jugadores = data.players.filter((player) => player.team_id === team.id).length;
  const inscripciones = data.tournamentTeams.filter((row) => row.team_id === team.id).length;
  const amistosos = data.friendlyMatches.filter((match) => match.home_team_id === team.id).length;

  /*
   * La lista de lo que se lleva puesto, con numeros reales. Se arma una sola vez por dibujado y se usa
   * tanto en el texto como -a traves de los numeros- en el criterio: lo que la pantalla promete es
   * exactamente lo que la base borra por las claves foraneas en cascada.
   */
  const consecuencias = [
    `El plantel: ${jugadores} ${jugadores === 1 ? "jugador" : "jugadores"}.`,
    `Las inscripciones a torneos: ${inscripciones}.`,
    `Los amistosos que organizaste: ${amistosos}.`,
    "El cuerpo tecnico, la formacion guardada y los enlaces de invitacion.",
    "Los links publicos del equipo (/e/...) dejan de abrir."
  ];

  async function guardarIdentidad(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGuardando(true);
    setGuardarMessage("");
    const formData = new FormData(event.currentTarget);
    try {
      const respuesta = await fetch("/api/teams", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          teamId: team.id,
          name: String(formData.get("name") ?? "").trim(),
          shortName: String(formData.get("shortName") ?? "").trim(),
          neighborhood: String(formData.get("neighborhood") ?? "").trim(),
          primaryColor: String(formData.get("primaryColor") ?? "").trim()
        })
      });
      const json = (await respuesta.json().catch(() => ({}))) as { error?: string };
      if (!respuesta.ok) throw new Error(json.error || "No se pudo guardar el equipo.");
      /* Se vuelve a pedir el dato al servidor: el nombre y el color se ven de verdad, sin recargar a mano. */
      setGuardando(false);
      router.refresh();
    } catch (fallo) {
      setGuardarMessage(fallo instanceof Error ? fallo.message : "No se pudo guardar el equipo.");
      setGuardando(false);
    }
  }

  async function borrarEquipo() {
    setBorrando(true);
    setBajaMessage("");
    try {
      const respuesta = await fetch("/api/teams", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ teamId: team.id })
      });
      const json = (await respuesta.json().catch(() => ({}))) as { error?: string };
      if (!respuesta.ok) throw new Error(json.error || "No se pudo borrar el equipo.");
      /*
       * El equipo ya no existe: se vuelve a pedir la lista y DESAPARECE de la pantalla. Si era el
       * equipo elegido, el paso siguiente cae solo en "no hay equipo propio". Nada de `reload()`: en el
       * telefono lo contesta la copia del service worker y la pantalla miente.
       */
      setBorrando(false);
      router.refresh();
    } catch (fallo) {
      setBajaMessage(fallo instanceof Error ? fallo.message : "No se pudo borrar el equipo.");
      setBorrando(false);
    }
  }

  return (
    <section className="equipo-borrar-editar">
      <form className="action-card equipo-identidad" onSubmit={guardarIdentidad}>
        <ShieldPlus />
        <h3>Editar equipo</h3>
        <p>
          Cambia el nombre, la sigla, el barrio y el color. El escudo, el icono y la carta se editan mas
          arriba, con Equipo Pro.
        </p>
        <label className="equipo-identidad__campo">
          <span>Nombre</span>
          <input defaultValue={team.name} maxLength={60} name="name" required />
        </label>
        <label className="equipo-identidad__campo">
          <span>Sigla</span>
          <input defaultValue={team.short_name} maxLength={4} name="shortName" placeholder="Hasta 4 letras" />
        </label>
        <label className="equipo-identidad__campo">
          <span>Barrio</span>
          <input defaultValue={team.neighborhood ?? ""} name="neighborhood" placeholder="Barrio o zona" />
        </label>
        <label className="equipo-identidad__campo equipo-identidad__color">
          <span>Color del club</span>
          <input defaultValue={team.primary_color || "#eec15c"} name="primaryColor" type="color" />
        </label>
        <button disabled={guardando} type="submit">
          {guardando ? "Guardando..." : "Guardar cambios"}
        </button>
        {guardarMessage ? <p className="console-message">{guardarMessage}</p> : null}
      </form>

      <section className="action-card equipo-baja">
        <Trash2 />
        <h3>Eliminar equipo</h3>
        {!confirmandoBaja ? (
          <>
            <p>
              Da de baja {team.name} para siempre. Antes de confirmar te decimos todo lo que se lleva
              puesto, con los numeros reales de hoy.
            </p>
            <button className="equipo-baja__abrir" onClick={() => setConfirmandoBaja(true)} type="button">
              <Trash2 size={15} />
              Eliminar equipo
            </button>
          </>
        ) : (
          <>
            <p>Esto no se puede deshacer. Se lleva puesto:</p>
            <ul className="equipo-baja__lista">
              {consecuencias.map((linea) => (
                <li key={linea}>{linea}</li>
              ))}
            </ul>
            <p className="equipo-baja__nota">
              Los partidos de torneo ya jugados NO se borran: quedan en el historial del torneo, sin tu
              equipo.
            </p>
            <div className="equipo-baja__acciones">
              <button className="equipo-baja__confirmar" disabled={borrando} onClick={borrarEquipo} type="button">
                {borrando ? <LoaderCircle className="button-spinner" size={15} /> : <Trash2 size={15} />}
                Si, borrar {team.name}
              </button>
              <button disabled={borrando} onClick={() => setConfirmandoBaja(false)} type="button">
                Cancelar
              </button>
            </div>
          </>
        )}
        {bajaMessage ? <p className="console-message">{bajaMessage}</p> : null}
      </section>
    </section>
  );
}
