"use client";

/**
 * "EL CLUB X TE INVITA A SUMAR TU EQUIPO": LA PANTALLA DEL QUE RECIBE EL LINK.
 *
 * ---------------------------------------------------------------------------
 * QUIEN ACEPTA ES EL DUENO DEL EQUIPO, Y NO HACE FALTA QUE SEA DEL CLUB
 * ---------------------------------------------------------------------------
 *
 * Del otro lado del link hay alguien que puede perfectamente no ser del club: el DT de esa categoria,
 * el que armo el equipo con amigos. Lo unico que tiene que tener es un equipo propio en la app. Por eso
 * esta pantalla no pide nada del club ni del catalogo: el club ya eligio la categoria, y aca solo se
 * elige CUAL de mis equipos suma.
 *
 * ---------------------------------------------------------------------------
 * SI EL EQUIPO YA ESTA EN OTRO CLUB, SE DICE ANTES DE TOCAR EL BOTON
 * ---------------------------------------------------------------------------
 *
 * Un equipo pertenece a un club por vez (`teams.organization_id`). Si el que accepta elige un equipo
 * que ya esta en otro club, la operacion lo MUEVE. Eso puede ser exactamente lo que quiere, pero no
 * puede enterarse despues: la pantalla lo avisa en el momento en que elige ese equipo.
 */

import { useState } from "react";
import { enviar } from "@/lib/panel-api";

export type EquipoParaSumar = {
  id: string;
  name: string;
  /** El club en el que ya esta, si esta en alguno. */
  clubActual: string | null;
};

export function ClubInviteAccept({
  code,
  clubNombre,
  clubSlug,
  categoria,
  equipos
}: {
  code: string;
  clubNombre: string;
  clubSlug: string | null;
  categoria: string;
  equipos: EquipoParaSumar[];
}) {
  const [equipoId, setEquipoId] = useState(equipos[0]?.id ?? "");
  const [sumando, setSumando] = useState(false);
  const [error, setError] = useState("");
  const [listo, setListo] = useState(false);

  const elegido = equipos.find((equipo) => equipo.id === equipoId) ?? null;

  async function sumar() {
    setSumando(true);
    setError("");
    try {
      await enviar("/api/clubes/sumar-equipo", { code, teamId: equipoId });
      setListo(true);
      setSumando(false);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo sumar el equipo.");
      setSumando(false);
    }
  }

  if (listo) {
    return (
      <section className="invitacion-panel console-panel">
        <span className="invitacion-etiqueta">Listo</span>
        <h1>{elegido?.name ?? "Tu equipo"} ya esta en {clubNombre}</h1>
        <p>
          Quedo como {categoria}. Desde ahora el club lo ve en su panel, con su categoria y su lugar en
          las copas.
        </p>
        <div className="invitacion-acciones">
          <a href="/app?tab=squad">Ver mi equipo en la app</a>
          {clubSlug ? <a href={`/p/${clubSlug}`}>Ver la ficha del club</a> : null}
        </div>
      </section>
    );
  }

  return (
    <section className="invitacion-panel console-panel">
      <span className="invitacion-etiqueta">Invitacion</span>
      <h1>{clubNombre} te invita a sumar tu equipo</h1>
      <p>
        La categoria que te ofrece es <strong>{categoria}</strong>. Si aceptas, tu equipo pasa a ser esa
        categoria del club: el club lo ve en su panel y vos lo seguis manejando igual.
      </p>

      {equipos.length === 0 ? (
        <>
          <p className="invitacion-aviso">
            Todavia no tenes ningun equipo en tu cuenta. Crea uno —o pedile a un companero que te sume— y
            volve a abrir este link.
          </p>
          <div className="invitacion-acciones">
            <a href="/app?tab=squad">Crear mi equipo</a>
          </div>
        </>
      ) : (
        <>
          <label className="equipo-categoria-campo">
            <span>Cual de tus equipos suma</span>
            <select onChange={(event) => setEquipoId(event.currentTarget.value)} value={equipoId}>
              {equipos.map((equipo) => (
                <option key={equipo.id} value={equipo.id}>
                  {equipo.name}
                </option>
              ))}
            </select>
          </label>

          {elegido?.clubActual ? (
            <p className="invitacion-aviso">
              {elegido.name} ya esta en {elegido.clubActual}. Si aceptas, pasa a {clubNombre}: un equipo
              pertenece a un club por vez.
            </p>
          ) : null}

          {error ? <p className="club-editor-error">{error}</p> : null}

          <div className="invitacion-acciones">
            <button disabled={sumando || !equipoId} onClick={sumar} type="button">
              {sumando ? "Sumando" : "Sumar mi equipo"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
