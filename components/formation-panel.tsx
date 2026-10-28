"use client";

/*
 * EL PANEL DE LA CANCHA, EN SU PROPIO ARCHIVO (28/10/2026).
 *
 * POR QUE SE MUDA. arena-experience.tsx tenia 269.860 bytes contra un tope de 270.000: 140 bytes de
 * aire. Cualquier cambio ahi ponia en rojo las ocho pruebas del tope, y esas pruebas existen porque un
 * archivo demasiado grande deja la app en blanco en un telefono. Estas 162 lineas son las que mas se
 * tocan de esa pantalla -formato, esquema, puestos, cartas- asi que son las que mejor viven aparte.
 *
 * QUE NO CAMBIA. Ni una linea de adentro: el mismo componente, las mismas props, las mismas clases.
 * La unica diferencia es que ahora se importa en vez de estar declarado al lado.
 *
 * DE DONDE SALE CADA COSA. TeamCrest y formationPresets ya vivian en sus modulos; fieldModeCompactLabel
 * viene de lib/amistosos y getPlayerRating de lib/player-card-data, los dos ya centralizados. No se
 * copio ninguna regla: se importan las mismas.
 */
import { Save, Share2 } from "lucide-react";
import type { CSSProperties } from "react";

import { formationPresets, type FormationPreset } from "@/components/arena/formaciones";
import { PitchMiniCard } from "@/components/pitch-mini-card";
import { TeamCrest } from "@/components/torneo/piezas-partido";
import { fieldModeCompactLabel } from "@/lib/amistosos";
import { getPlayerRating } from "@/lib/player-card-data";
import type { ArenaPlayer, ArenaTeam, FieldMode } from "@/lib/types";

export function FormationPanel({
  benchPickPlayerId,
  team,
  players,
  mode,
  preset,
  presetId,
  selectedSlotIndex,
  isManager,
  onModeChange,
  onPresetChange,
  onEditTeamPhoto,
  onOpenPlayer,
  onSaveFormation,
  onSelectSlot,
  onShareTeam,
  onSwapSlots,
  pendingSwapSlotIndex,
  saveState,
  shareMessage,
  lockedMode = false
}: {
  benchPickPlayerId?: string | null;
  team?: ArenaTeam;
  players: Array<ArenaPlayer | null>;
  mode: FieldMode;
  preset: FormationPreset;
  presetId: string;
  selectedSlotIndex: number;
  isManager: boolean;
  onModeChange: (mode: FieldMode) => void;
  onPresetChange: (presetId: string) => void;
  onEditTeamPhoto?: () => void;
  onOpenPlayer: (playerId: string, slotIndex: number) => void;
  onSaveFormation?: () => void;
  onSelectSlot: (index: number) => void;
  onShareTeam?: () => void;
  onSwapSlots?: (fromIndex: number, toIndex: number) => void;
  pendingSwapSlotIndex?: number | null;
  saveState?: string;
  shareMessage?: string;
  lockedMode?: boolean;
}) {
  /* Formato y esquema SOLO para quien maneja el equipo (28/10): la base solo deja escribir al dueño. */
  const puedeEditar = isManager && !lockedMode;
  const fieldModes = puedeEditar ? (["5v5", "7v7", "11v11"] as FieldMode[]) : [mode];

  return (
    <article className="console-panel formation-console">
      <div className="formation-console__head">
        <div>
          {isManager && onEditTeamPhoto ? (
            <button
              aria-label="Editar escudo del club"
              className="team-crest-edit-trigger"
              onClick={onEditTeamPhoto}
              type="button"
            >
              <TeamCrest team={team} size="large" />
              <span>Editar</span>
            </button>
          ) : (
            <TeamCrest team={team} size="large" />
          )}
          <strong>{team?.name ?? "Equipo"}</strong>
          <span>{isManager ? "Toca un puesto y carga jugador" : "Plantel y formacion publica"}</span>
        </div>
        <div className="formation-controls" aria-label="Modo de cancha">
          {fieldModes.map((item) => (
            <button className={mode === item ? "is-active" : ""} key={item} onClick={() => onModeChange(item)} type="button">
              {fieldModeCompactLabel(item)}
            </button>
          ))}
        </div>
      </div>
      {/*
        Compartir el EQUIPO y guardar el esquema viven en el encabezado del club, que es su lugar:
        antes estaban metidos en el panel del banco (debajo de la cancha) y en la solapa de
        formacion, dos lugares donde nadie los busca cuando quiere mandar el equipo entero.
      */}
      {onShareTeam || (isManager && onSaveFormation) ? (
        <div className="formation-console__tools">
          {onShareTeam ? (
            <button onClick={onShareTeam} type="button">
              <Share2 size={15} />
              Compartir equipo
            </button>
          ) : null}
          {isManager && onSaveFormation ? (
            <button onClick={onSaveFormation} type="button">
              <Save size={15} />
              {saveState || "Guardar formación"}
            </button>
          ) : null}
        </div>
      ) : null}
      {shareMessage ? <p className="formation-console__message">{shareMessage}</p> : null}
      {lockedMode ? <p className="formation-locked-note">Formato fijado por esta copa: {fieldModeCompactLabel(mode)}.</p> : null}
      {puedeEditar ? (
        <div className="formation-presets" aria-label="Esquema tactico">
          {formationPresets[mode].map((item) => (
            <button className={item.id === presetId ? "is-active" : ""} key={item.id} onClick={() => onPresetChange(item.id)} type="button">
              <strong>{item.shape}</strong>
              <span>{item.name}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className="formation-pitch formation-pitch--console">
        <span className="pitch-goal pitch-goal--top" />
        <span className="pitch-goal pitch-goal--bottom" />
        <span className="pitch-box pitch-box--top" />
        <span className="pitch-box pitch-box--bottom" />
        <span className="pitch-circle" />
        <img alt="" className="formation-pitch__fubia-mark" src="/assets/fubia-2026-ball-brand.webp" />
        {preset.slots.map((slot, index) => {
          const player = players[index] ?? null;
          const selected = selectedSlotIndex === index;
          /*
            Intercambiar dos puestos ya no sale de tocar el primero: tocar un puesto es PEDIR LA
            CARTA. El intercambio queda detras de "Cambiar" (`pendingSwapSlotIndex`); si no, tocar
            una cara para verla movia de lugar a dos jugadores sin querer.
          */
          const canSwapInto = Boolean(isManager && player && pendingSwapSlotIndex != null && pendingSwapSlotIndex !== index && players[pendingSwapSlotIndex]);
          /*
            Con un suplente elegido en la mano, TODOS los puestos son destino: se toca uno y el
            cambio se hace ahi. Es el mismo gesto de "elegir y despues tocar" que ya usa el
            intercambio entre titulares, y evita arrastrar: en un telefono arrastrar pelea con el
            scroll de la pagina, y no se puede hacer ni con teclado ni con lector de pantalla.
          */
          const dropTarget = Boolean(isManager && benchPickPlayerId);
          const playerName = player?.display_name ?? "jugador";
          return (
            <button
              className={`formation-slot formation-slot--button ${selected ? "is-selected" : ""} ${canSwapInto ? "is-swap-target" : ""} ${dropTarget ? "is-drop-target" : ""} ${pendingSwapSlotIndex === index ? "is-pending-swap" : ""} ${player ? "is-filled" : "is-empty"}`}
              aria-label={dropTarget ? `Poner un suplente en ${slot.label} ${index + 1}` : canSwapInto ? `Cambiar posicion con ${playerName}` : player ? `Abrir ficha de ${player.display_name}` : `Cargar ${slot.label} ${index + 1}`}
              key={`${mode}-${slot.label}-${index}`}
              onClick={() => {
                if (canSwapInto && onSwapSlots && pendingSwapSlotIndex != null) {
                  onSwapSlots(pendingSwapSlotIndex, index);
                  return;
                }
                onSelectSlot(index);
                // Mientras se acomoda un suplente, el toque NO abre la carta: elige el puesto.
                if (player && !dropTarget) onOpenPlayer(player.id, index);
              }}
              style={{ "--x": `${slot.x}%`, "--y": `${slot.y}%`, "--depth": slot.y } as CSSProperties}
              type="button"
            >
              <PitchMiniCard
                dorsal={player?.jersey_number ?? index + 1}
                ovr={player ? getPlayerRating(player, team) : 0}
                player={player}
              />
              <span>{player?.alias || player?.display_name || slot.label}</span>
            </button>
          );
        })}
      </div>
    </article>
  );
}
