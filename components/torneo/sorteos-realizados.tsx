"use client";

import { ChevronDown, ExternalLink, Play, ShieldCheck } from "lucide-react";
import { useState } from "react";

import { diaDelSorteo, etiquetaDelShow, sorteosRealizados } from "@/lib/sorteos-realizados";
import type { ArenaTournamentDraw } from "@/lib/types";

/**
 * EL SORTEO CUANDO YA SE HIZO: UNA LINEA, EL SHOW, Y LOS SORTEOS ANTERIORES.
 *
 * LO QUE PIDIO EL DUEÑO, 07/10/2026
 *
 *     "Si el sorteo se hizo y no hay ningun sorteo pendiente, ocultamos. Lo unico que dejamos es 'ver el show
 *      del sorteo'. Dejar un boton 'ver sorteos realizados': el usuario presiona, se despliegan los sorteos
 *      que se hayan realizado, un selector donde puede seleccionar y presionar 'ver'."
 *
 * QUE SE ESCONDE, Y QUE NO
 *
 * Se esconden las tres tarjetas de pasos, la lista de llaves y el escenario del bolillero: son el estado de
 * un TRABAJO EN CURSO, y con el sorteo hecho no hay trabajo -el torneo ya sabe donde juega cada equipo-. Lo
 * que queda es lo que sigue teniendo sentido despues: ver el show, y poder volver a los shows anteriores.
 *
 * POR QUE HAY DOS CAMINOS PARA VER EL SHOW
 *
 * El video vive en el canal, no en Fulbito (`youtube_watch_url` de cada sorteo). Entonces:
 *   - "Ver el show del sorteo" abre el canal en otra pestaña. Es el camino de cualquiera, en cualquier
 *     telefono, y no depende de que la pantalla sepa reproducir.
 *   - "Reproducir aca" solo aparece cuando la pantalla tiene con que -lo pasa el panel del sorteo, que si
 *     sabe montar el show-, y es una comodidad para el organizador que esta mostrandolo en vivo.
 *
 * UN SORTEO SIN TRANSMISION NO OFRECE UN BOTON QUE NO LLEVA A NINGUN LADO
 *
 * El bolillero se puede correr sin transmitir. En ese caso `videoUrl` es null y la opcion queda
 * deshabilitada y con el motivo escrito, en vez de un enlace roto.
 */
export function SorteosRealizados({
  canales,
  draws,
  nombreDelTorneo,
  onReproducirAca,
  torneoDelPanel
}: {
  /** Los canales donde sale el show. Se ofrecen al pie, para el que quiere ver el proximo en vivo. */
  canales: Array<{ label: string; watchUrl: string }>;
  draws: ArenaTournamentDraw[];
  nombreDelTorneo: (torneoId: string) => string;
  /** Reproducir el show aca adentro. Lo pasa el panel del sorteo, que es el que sabe montarlo. */
  onReproducirAca?: () => void;
  /** El torneo del que habla el panel: es el que se nombra arriba. */
  torneoDelPanel: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const todos = sorteosRealizados(draws);
  const [elegidoId, setElegidoId] = useState(todos[0]?.id ?? "");
  const elegido = todos.find((sorteo) => sorteo.id === elegidoId) ?? todos[0] ?? null;
  const ultimo = todos.find((sorteo) => sorteo.videoUrl) ?? null;

  return (
    <section aria-label="Sorteo del torneo" className="sorteo-hecho">
      <header>
        <ShieldCheck size={20} />
        <div>
          <span>Sorteo hecho</span>
          <strong>{torneoDelPanel}</strong>
        </div>
      </header>

      <div className="sorteo-hecho__acciones">
        {ultimo?.videoUrl ? (
          <a className="sorteo-hecho__show" href={ultimo.videoUrl} rel="noreferrer" target="_blank">
            <Play size={15} />
            {etiquetaDelShow(ultimo.videoUrl)}
          </a>
        ) : null}
        {onReproducirAca ? (
          <button className="sorteo-hecho__aca" onClick={onReproducirAca} type="button">
            Reproducir aca
          </button>
        ) : null}
        {/* El boton que pidio el dueño. Se despliega en el mismo lugar: no navega a otra pantalla. */}
        <button
          aria-expanded={abierto}
          className="sorteo-hecho__anteriores"
          onClick={() => setAbierto((actual) => !actual)}
          type="button"
        >
          Ver sorteos realizados
          <ChevronDown size={16} />
        </button>
      </div>

      {abierto ? (
        <div className="sorteo-hecho__selector">
          {todos.length ? (
            <>
              <label>
                <span>Sorteo</span>
                <select onChange={(evento) => setElegidoId(evento.target.value)} value={elegidoId}>
                  {todos.map((sorteo) => (
                    <option key={sorteo.id} value={sorteo.id}>
                      {nombreDelTorneo(sorteo.torneoId)} · {diaDelSorteo(sorteo.creadoEl)} · {sorteo.equipos} equipos
                    </option>
                  ))}
                </select>
              </label>
              {elegido?.videoUrl ? (
                <a href={elegido.videoUrl} rel="noreferrer" target="_blank">
                  <ExternalLink size={15} />
                  Ver
                </a>
              ) : (
                // El sorteo existe pero no se transmitio: se dice, no se ofrece un enlace vacio.
                <p className="sorteo-hecho__sin-video">Ese sorteo se hizo sin transmision.</p>
              )}
            </>
          ) : (
            <p className="sorteo-hecho__sin-video">Todavia no hay sorteos guardados.</p>
          )}
        </div>
      ) : null}

      {canales.length ? (
        <p className="sorteo-hecho__nota">
          El show completo queda en{" "}
          {/*
            La coma va FUERA del enlace y no adentro. Metida adentro, cada enlace arrastraba su propia coma y
            al envolver la linea quedaba una coma al principio del renglon -medido en el telefono el
            07/10/2026-. Afuera, el que envuelve es el texto y los enlaces quedan limpios.
          */}
          {canales.map((canal, indice) => (
            <span key={canal.watchUrl}>
              <a href={canal.watchUrl} rel="noreferrer" target="_blank">
                {canal.label}
              </a>
              {indice < canales.length - 1 ? ", " : ""}
            </span>
          ))}
          : no ocupa lugar en la app.
        </p>
      ) : null}
    </section>
  );
}
