"use client";

import { useState } from "react";
import { Share2, UserCheck } from "lucide-react";

import { PitchMiniCard } from "@/components/pitch-mini-card";
import { getRosterRule } from "@/lib/roster";
import type { ArenaPlayer } from "@/lib/types";

/**
 * El banco: las cartas de los suplentes y los cupos que faltan.
 *
 * Vive en su propio archivo por la misma razon que la carta que gira, la mini carta de la cancha y
 * el avatar: `arena-experience.tsx` esta contra su tope de tamano (270.000 bytes, con dos tests que
 * lo controlan) y este bloque se lee solo.
 *
 * Dos decisiones que se ven en el codigo:
 *
 *  - Los suplentes son las MISMAS cartas que la cancha, porque son lo mismo: jugadores del plantel.
 *    Lo que los distingue es el titulo del bloque, no un dibujo distinto.
 *  - Los cupos que faltan son cartas VACIAS, una por suplente que falta, y cada una propone el
 *    puesto que le toca. Tocar una abre la invitacion de ESE puesto, y el puesto se puede cambiar
 *    antes de mandarla: decir el puesto es lo que hace que contesten.
 *
 * El OVR llega como funcion (`ratingDe`) en vez de calcularse aca: asi hay una sola definicion de
 * como se calcula, y no dos que se puedan separar.
 */
export function SquadBenchRail({
  benchPlayers,
  canManage,
  defaultPositions,
  inviteHref,
  inviteHrefFor,
  onOpenPlayer,
  onPickBenchPlayer,
  onUseBenchPlayer,
  pendingSwap,
  pickedPlayerId,
  positionOptions,
  ratingDe,
  rosterRule,
  totalPlayers
}: {
  benchPlayers: ArenaPlayer[];
  canManage: boolean;
  defaultPositions: string[];
  inviteHref?: string;
  inviteHrefFor?: (position: string) => string;
  onOpenPlayer: (playerId: string) => void;
  onPickBenchPlayer?: (playerId: string) => void;
  onUseBenchPlayer?: (playerId: string) => void;
  pendingSwap?: boolean;
  pickedPlayerId?: string | null;
  positionOptions: string[];
  ratingDe: (player: ArenaPlayer) => number;
  rosterRule: ReturnType<typeof getRosterRule>;
  totalPlayers: number;
}) {
  const eligiendo = Boolean(pendingSwap || pickedPlayerId);
  /*
    Los cupos que faltan del banco se muestran como cartas VACIAS, una por suplente que falta, y
    cada una propone el puesto que le toca segun la formacion. Tocar una abre la invitacion para ESE
    puesto, y el puesto se puede cambiar antes de mandarla.

    Por que con el puesto puesto: un aviso generico ("sumate al equipo") se pierde. Ofrecer el
    puesto que el otro ya juega es lo que hace que conteste (el texto vive en
    lib/use-team-player-invite.ts).
  */
  const cuposLibres = Math.max(0, rosterRule.substitutes - benchPlayers.length);
  const vacios = canManage ? cuposLibres : 0;
  const [editando, setEditando] = useState<number | null>(null);
  const [posiciones, setPosiciones] = useState<string[]>([]);
  const puestoDe = (indice: number) => {
    const elegido = posiciones[indice];
    if (elegido) return elegido;
    if (!defaultPositions.length) return "Jugador";
    return defaultPositions[indice % defaultPositions.length];
  };
  return (
    <section className={`squad-bench-rail ${eligiendo ? "squad-bench-rail--swap" : ""}`}>
      <header>
        <div>
          <span>Suplentes</span>
          <strong>{benchPlayers.length}/{rosterRule.substitutes}</strong>
        </div>
        <small>
          {pickedPlayerId
            ? "Toca el puesto donde entra."
            : pendingSwap
              ? "Elegi quien entra al campo."
              : `Plantel ${totalPlayers}/${rosterRule.maxPlayers}: ${rosterRule.starters} titulares + ${rosterRule.substitutes} suplentes`}
        </small>
        {/*
          Invitar queda a mano aunque la cancha este completa: en 7v7 o 11v11 faltan jugadores que no
          tienen un puesto vacio que tocar, asi que el hueco solo no alcanza como unica puerta.
        */}
        {canManage && inviteHref ? (
          <a className="squad-bench-rail__invite" href={inviteHref} rel="noreferrer" target="_blank">
            <UserCheck size={15} />
            Invitar
          </a>
        ) : null}
      </header>
      {benchPlayers.length || vacios ? (
        <div className="squad-bench-rail__list">
          {benchPlayers.map((player) => (
            <button
              aria-label={`${player.display_name}: hacerlo entrar a la cancha`}
              className={`squad-bench-rail__card ${pickedPlayerId === player.id ? "is-picked" : ""}`}
              key={player.id}
              onClick={() => {
                if (pendingSwap && canManage && onUseBenchPlayer) {
                  onUseBenchPlayer(player.id);
                  return;
                }
                if (canManage && onPickBenchPlayer) {
                  onPickBenchPlayer(player.id);
                  return;
                }
                onOpenPlayer(player.id);
              }}
              type="button"
            >
              <PitchMiniCard dorsal={player.jersey_number ?? "-"} ovr={ratingDe(player)} player={player} />
              <span>{player.alias || player.display_name}</span>
            </button>
          ))}
          {Array.from({ length: vacios }).map((_, indice) => (
            <button
              aria-label={`Invitar un ${puestoDe(indice).toLowerCase()}`}
              className={`squad-bench-rail__card squad-bench-rail__card--vacio ${editando === indice ? "is-picked" : ""}`}
              key={`cupo-${indice}`}
              onClick={() => setEditando(editando === indice ? null : indice)}
              type="button"
            >
              <span aria-hidden="true" className="mini-carta mini-carta--vacio">
                <small className="mini-carta__mas">+</small>
              </span>
              <span>{puestoDe(indice)}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="squad-bench-rail__empty">
          {/* SOLO SE INVITA DONDE SE PUEDE (28/10/2026). Este texto salia igual en el equipo de un
              rival: el competidor leia "toca un puesto libre para sumar jugadores" en un plantel que
              no maneja y que la base le prohibe tocar (`team_members`: solo duenos). */}
          <p>
            {canManage
              ? "Sin suplentes. Toca un puesto libre de la cancha para sumar jugadores."
              : "Sin suplentes cargados."}
          </p>
        </div>
      )}
      {editando != null ? (
        <div className="squad-bench-rail__invitar">
          <label>
            <span>Puesto que falta</span>
            <select
              onChange={(event) => {
                const valor = event.target.value;
                setPosiciones((actuales) => {
                  const copia = [...actuales];
                  copia[editando] = valor;
                  return copia;
                });
              }}
              value={puestoDe(editando)}
            >
              {positionOptions.map((opcion) => (
                <option key={opcion} value={opcion}>{opcion}</option>
              ))}
            </select>
          </label>
          {inviteHrefFor ? (
            <a className="squad-bench-rail__invite" href={inviteHrefFor(puestoDe(editando))} rel="noreferrer" target="_blank">
              <Share2 size={15} />
              Invitar un {puestoDe(editando).toLowerCase()} por WhatsApp
            </a>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
