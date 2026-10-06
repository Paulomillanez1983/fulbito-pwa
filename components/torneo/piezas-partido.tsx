import type { CSSProperties } from "react";

import { storedImageFrameCssVars, storedImageFrameShape } from "@/lib/image-frame";
import type { ArenaMatch, ArenaTeam } from "@/lib/types";

/**
 * LAS PIEZAS CHICAS QUE COMPARTEN LAS TARJETAS DE PARTIDO.
 *
 * POR QUE EXISTE ESTE ARCHIVO
 *
 * `components/arena-experience.tsx` tiene un tope de tamano de 270.000 bytes que una prueba vigila, y
 * la prueba dice —con razon— que el archivo "tiene que seguir bajando". Estaba a 312 bytes del limite:
 * cualquier cambio, por chico que fuera, lo pasaba.
 *
 * Estas cinco piezas vivian adentro de ese archivo y no tienen nada que ver con la pantalla grande: son
 * lo que necesita cualquier tarjeta que muestre un partido —el escudo del equipo, la fecha con la hora
 * argentina, y el nombre de la fecha del torneo—. Sacarlas de ahi libera espacio para lo que si importa.
 *
 * POR QUE SE MUEVEN Y NO SE EXPORTAN A LA INVERSA
 *
 * Si `arena-experience` las exportara y otro archivo las importara, los dos modulos se importarian
 * mutuamente. Eso ya se evaluo una vez en este proyecto para la tabla de la liga y se decidio no
 * hacerlo: la liga las tiene duplicadas a proposito. Moviendolas aca, la dependencia va en una sola
 * direccion —siempre hacia este archivo— y no hay ciclo.
 *
 * SIN "use client" A PROPOSITO: estas piezas no usan ganchos, asi que sirven tanto en un componente de
 * servidor como de cliente. Ponerles la directiva las ataria a un solo lado sin necesidad.
 */

export function teamBadgeImage(team?: ArenaTeam | null) {
  return team?.badge_icon_url || team?.badge_url || team?.badge_card_url || "";
}

export function formatDate(value: string | null) {
  if (!value) return "A confirmar";
  const source = new Date(value);
  const argentinaTime = new Date(source.getTime() - 3 * 60 * 60 * 1000);
  const days = ["dom", "lun", "mar", "mie", "jue", "vie", "sab"];
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const day = days[argentinaTime.getUTCDay()];
  const date = String(argentinaTime.getUTCDate()).padStart(2, "0");
  const month = months[argentinaTime.getUTCMonth()];
  const hour = String(argentinaTime.getUTCHours()).padStart(2, "0");
  const minute = String(argentinaTime.getUTCMinutes()).padStart(2, "0");
  return `${day}, ${date} ${month}, ${hour}:${minute}`;
}

export function matchRoundNumber(match: Pick<ArenaMatch, "round_name" | "match_order">) {
  const roundMatch = String(match.round_name || "").match(/fecha\s+(\d+)/i);
  if (roundMatch) return Number(roundMatch[1]);
  return null;
}

export function matchRoundLabel(match: Pick<ArenaMatch, "round_name" | "match_order">) {
  const round = matchRoundNumber(match);
  return round ? `Fecha ${round}` : match.round_name || "Fecha";
}

export function TeamCrest({ team, size = "normal" }: { team?: ArenaTeam | null; size?: "normal" | "large" }) {
  const badgeUrl = teamBadgeImage(team);
  return (
    <span
      className={`team-crest ${size === "large" ? "team-crest--large" : ""}`}
      data-frame-shape={storedImageFrameShape(team?.badge_frame, "shield")}
      style={{ "--crest": team?.primary_color ?? "#eec15c", ...storedImageFrameCssVars(team?.badge_frame, "shield") } as CSSProperties}
    >
      {badgeUrl ? <img alt="" src={badgeUrl} /> : <b>{team?.short_name ?? "FC"}</b>}
    </span>
  );
}
