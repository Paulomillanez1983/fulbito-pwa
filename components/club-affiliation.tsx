"use client";

/**
 * LA AFILIACION DEL CLUB A UNA FEDERACION.
 *
 * POR QUE EXISTE
 *
 * `parent_id` ya estaba en el modelo y no habia NINGUNA forma de escribirlo desde la app. Sin esto, el
 * panel de la federacion quedaba vacio para siempre: la pantalla estaba hecha y el dato no tenia como
 * llegar. Es el agujero que no se ve leyendo el codigo de la pantalla, porque la pantalla esta bien.
 *
 * QUIEN AFILIA: EL CLUB, NO LA FEDERACION
 *
 * La federacion agrupa, no recluta. Si pudiera escribir en la ficha ajena, el club dejaria de ser dueno
 * de lo suyo, que es justo lo que este modelo protege. Por eso el selector vive en el panel del club.
 *
 * Y SE DESHACE
 *
 * Desafiliarse es un boton, y el club no pierde nada: su ficha, su dueno, su plan y sus equipos siguen
 * siendo suyos. Es la diferencia entre una relacion y una pertenencia, y se tiene que poder notar.
 *
 * LA REGLA DE VISIBILIDAD
 *
 * Solo se pueden elegir federaciones que el club pueda LEER: las verificadas y las propias. Es el mismo
 * criterio del directorio, donde una ficha sin verificar tampoco se publica. Cuando la lista esta vacia
 * la pantalla lo dice con el motivo, en vez de mostrar un selector sin opciones.
 */

import { useState } from "react";
import { enviar } from "@/lib/panel-api";

export function ClubAffiliation({
  clubId,
  federacionActual,
  federaciones
}: {
  clubId: string;
  federacionActual: { id: string; name: string } | null;
  /* Federaciones Y ligas: la cadena real es federacion -> liga -> club, y un club cuelga de
     cualquiera de las dos. El tipo va en la opcion para poder distinguirlas al elegir. */
  federaciones: { id: string; name: string; kind: string | null }[];
}) {
  const [editando, setEditando] = useState(false);
  const [seleccion, setSeleccion] = useState(federacionActual?.id ?? "");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function afiliar(federacionId: string) {
    setGuardando(true);
    setError("");
    try {
      await enviar("/api/clubes/afiliacion", { clubId, federacionId });
      window.location.reload();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo afiliar.");
      setGuardando(false);
    }
  }

  /* Ya afiliado y sin ganas de cambiar nada: se muestra el dato y las dos salidas. */
  if (federacionActual && !editando) {
    return (
      <div className="club-afiliacion">
        <div>
          <span>Federacion</span>
          <strong>{federacionActual.name}</strong>
        </div>
        <div className="club-afiliacion-acciones">
          <button onClick={() => setEditando(true)} type="button">
            Cambiar
          </button>
          <button disabled={guardando} onClick={() => afiliar("")} type="button">
            {guardando ? "Sacando" : "Desafiliar"}
          </button>
        </div>
        {error ? <p className="club-editor-error">{error}</p> : null}
      </div>
    );
  }

  if (federaciones.length === 0) {
    return (
      <div className="club-afiliacion">
        <div>
          <span>Federacion</span>
          <strong>Sin federacion</strong>
        </div>
        <p className="club-afiliacion-nota">
          No hay ninguna federacion para elegir. Solo se pueden elegir federaciones verificadas —o una
          tuya—, que es el mismo criterio con el que el directorio publica una ficha.
        </p>
      </div>
    );
  }

  return (
    <div className="club-afiliacion">
      <label className="equipo-categoria-campo">
        <span>Federacion o liga</span>
        <select onChange={(event) => setSeleccion(event.currentTarget.value)} value={seleccion}>
          <option value="">Sin federacion ni liga</option>
          {federaciones.map((federacion) => (
            <option key={federacion.id} value={federacion.id}>
              {federacion.name}
              {federacion.kind === "liga" ? " (liga)" : " (federacion)"}
            </option>
          ))}
        </select>
      </label>
      <div className="club-afiliacion-acciones">
        <button disabled={guardando} onClick={() => afiliar(seleccion)} type="button">
          {guardando ? "Guardando" : seleccion ? "Afiliar" : "Dejar sin federacion"}
        </button>
        {federacionActual ? (
          <button disabled={guardando} onClick={() => setEditando(false)} type="button">
            Cancelar
          </button>
        ) : null}
      </div>
      {error ? <p className="club-editor-error">{error}</p> : null}
    </div>
  );
}
