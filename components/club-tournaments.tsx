"use client";

/**
 * LAS COPAS DEL CLUB: LAS QUE ORGANIZA Y LAS QUE PUEDE ORGANIZAR.
 *
 * ---------------------------------------------------------------------------
 * POR QUE ESTA SOLAPA ES LA QUE CAMBIA LAS COSAS
 * ---------------------------------------------------------------------------
 *
 * Hasta hoy un club no tenia donde ver ni crear sus torneos, porque el torneo no era de nadie: su
 * `organizer_id` apuntaba a una persona y el club entraba solo como fuente comercial del plan. Esta es
 * la pantalla donde eso se da vuelta: aca aparecen las copas de ESTE club, y se crean a nombre de el.
 *
 * ---------------------------------------------------------------------------
 * EL ESTADO SE DICE COMO SE LEE
 * ---------------------------------------------------------------------------
 *
 * `registration`, `in_progress` y `finished` son los estados de la base. En la pantalla se leen
 * "Inscripcion abierta", "En juego" y "Terminado", porque el organizador no tiene por que aprender
 * los nombres internos. Y si el torneo todavia no tiene su pago, se dice: es informacion suya, no un
 * detalle interno.
 */

import { useState } from "react";
import { TorneoForm } from "@/components/torneo-form";

export type TorneoDelClub = {
  id: string;
  name: string;
  slug: string | null;
  /** El modelo en palabras: "Copa con zonas". */
  modelo: string;
  /** La categoria que organiza, si la eligio: "2013 · 7ma". */
  categoria: string | null;
  equipos: number;
  cupo: number;
  estado: string;
  pagoPendiente: boolean;
};

function estadoEnPalabras(estado: string): string {
  const limpio = estado.trim().toLowerCase();
  if (limpio === "registration") return "Inscripcion abierta";
  if (limpio === "in_progress") return "En juego";
  if (limpio === "finished") return "Terminado";
  if (limpio === "draft") return "Borrador";
  return estado;
}

export function ClubTournaments({
  clubId,
  clubNombre,
  torneos,
  /*
   * COMO SE LLAMA LA INSTITUCION QUE LAS ORGANIZA.
   *
   * El componente nacio en el panel del club y todo su texto dice "club". Pero lo que hace no tiene
   * nada de club: lista las copas cuyo `organization_id` es esta ficha y deja crear una nueva a su
   * nombre. Una federacion necesita exactamente lo mismo, y su ficha ya existe —la Federacion
   * Cordobesa de Futbol, con sus dos copas provinciales cargadas—, asi que en vez de copiar el
   * componente se lo deja decir el sujeto. Los valores por defecto son los del club, que es quien
   * venia usandolo.
   */
  titulo = "Copas del club",
  sujeto = "el club"
}: {
  clubId: string;
  clubNombre: string;
  torneos: TorneoDelClub[];
  titulo?: string;
  sujeto?: string;
}) {
  const [abierto, setAbierto] = useState(false);

  return (
    <div className="club-torneos">
      <div className="club-torneos-cabecera">
        <div>
          <strong>{titulo}</strong>
          <span>
            {torneos.length === 0
              ? "Todavia no organizaste ninguna copa."
              : `${torneos.length} ${torneos.length === 1 ? "copa organizada" : "copas organizadas"}.`}
          </span>
        </div>
        <button onClick={() => setAbierto(!abierto)} type="button">
          {abierto ? "Cerrar" : "Crear una copa"}
        </button>
      </div>

      {abierto ? (
        <TorneoForm
          nombreSugerido={`Copa ${clubNombre}`}
          onCreado={() => window.location.reload()}
          organizacion={clubNombre}
          organizationId={clubId}
        />
      ) : null}

      {torneos.length ? (
        <ul className="club-torneos-lista">
          {torneos.map((torneo) => (
            <li key={torneo.id}>
              <div>
                <strong>{torneo.name}</strong>
                <span>
                  {torneo.modelo}
                  {torneo.categoria ? ` · ${torneo.categoria}` : " · sin categoria"}
                </span>
              </div>
              <div className="club-torneos-datos">
                <span className="club-torneos-cupo">
                  {torneo.equipos}/{torneo.cupo}
                </span>
                <span className={torneo.estado.trim().toLowerCase() === "in_progress" ? "is-juego" : ""}>
                  {estadoEnPalabras(torneo.estado)}
                </span>
                {torneo.pagoPendiente ? <span className="club-torneos-pago">Pago pendiente</span> : null}
              </div>
              {torneo.slug ? (
                <a href={`/t/${torneo.slug}`} rel="noreferrer">
                  Ver la copa
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <p className="club-panel-pie">
        Las copas las organiza {sujeto}: quedan a su nombre y aparecen aca. Para inscribir equipos se
        usa el link de invitacion de cada copa, desde el panel de la copa.
      </p>
    </div>
  );
}
