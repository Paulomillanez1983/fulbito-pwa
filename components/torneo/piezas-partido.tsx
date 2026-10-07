import type { CSSProperties } from "react";

import { storedImageFrameCssVars, storedImageFrameShape } from "@/lib/image-frame";
import type { ArenaTeam } from "@/lib/types";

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

/*
  LA FECHA Y LA RONDA SE MUDARON A `lib/fixture-por-fecha.ts` EL 07/10/2026, Y SE REEXPORTAN DESDE ACA.

  POR QUE SE MUDARON: agrupar el fixture es una CUENTA -que partidos van juntos, en que orden, y que
  dice cada uno-, no un dibujo. Las cuentas se prueban sin navegador, y las pruebas de `logic` cargan
  archivos `.ts`: no pueden cargar un `.tsx` porque tienen JSX adentro. Estas tres son puras y sin JSX,
  asi que su lugar es del lado de la logica, al lado de `estado-de-partido` y `agenda-del-inicio`.

  POR QUE SE REEXPORTAN: `tarjetas-de-partido`, la pantalla y las placas ya las piden a este archivo.
  Reexportarlas deja a todos funcionando sin cambiar una linea, y deja UNA sola copia de cada regla:
  si se copiaran, la fecha del fixture y la de las tarjetas podrian empezar a decir cosas distintas.
*/
export { fechaDelPartidoTexto as formatDate, matchRoundLabel, matchRoundNumber } from "@/lib/fixture-por-fecha";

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
