"use client";

import { useEffect, useState } from "react";

import { ogPuestoDe } from "@/lib/og-puesto";

type TeamPlayerInviteOptions = {
  blocked: boolean;
  origin: string;
  teamId: string;
  teamName: string;
  teamProActive: boolean;
  teamSlug: string;
  tournamentEnrolled: boolean;
  tournamentId: string;
  tournamentName: string;
  tournamentSlug: string;
};

function whatsappShareHref(text: string) {
  const encoded = encodeURIComponent(text);
  const isMobile = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  return isMobile ? `whatsapp://send?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

type PositionInviteOptions = {
  origin: string;
  position: string;
  teamCode: string;
  teamName: string;
  teamProActive: boolean;
  tournamentName?: string;
  tournamentSlug?: string;
};

/**
 * Invitacion con el puesto en el asunto. Si al equipo le falta un delantero, el mensaje lo dice y
 * le ofrece ESE puesto a quien juega ahi: un aviso generico ("sumate al equipo") se pierde, y
 * ofrecer el puesto que el otro ya juega es lo que hace que contesten.
 */
export function buildPositionInviteHref({
  origin,
  position,
  teamCode,
  teamName,
  teamProActive,
  tournamentName,
  tournamentSlug
}: PositionInviteOptions) {
  if (!origin || !teamCode || !position) return "";
  /*
    El enlace lleva el PUESTO, y no es decoracion: WhatsApp arma el preview con el `og:image` de la
    URL, asi que sin este parametro la imagen no puede saber que puesto se esta ofreciendo y todos
    los avisos saldrian con la misma imagen generica. Con el puesto en la URL, el arquero recibe la
    imagen del arquero.
  */
  const puesto = ogPuestoDe(position)?.slug;
  const puestoQuery = puesto ? `&puesto=${encodeURIComponent(puesto)}` : "";
  const joinUrl = tournamentSlug
    ? `${origin}/?join=${encodeURIComponent(tournamentSlug)}&team=${encodeURIComponent(teamCode)}${puestoQuery}`
    : `${origin}/?team=${encodeURIComponent(teamCode)}${puestoQuery}`;
  // "para el" y no "en": con "en" quedaba "Falta un delantero en Rayo en Clausura 2026".
  const donde = tournamentName ? ` para el ${tournamentName}` : "";
  const premium = teamProActive
    ? " Ademas podes subir foto para tu carta Fulbito."
    : " En modo gratis cargas nombre, dorsal y apodo; la foto se habilita si el club activa Equipo Pro.";
  return whatsappShareHref(
    `Falta un ${position.toLowerCase()} en ${teamName}${donde} y el puesto es tuyo. ` +
    `Entra a ${joinUrl}, carga tu ficha y queda en el plantel.${premium}`
  );
}

export function useTeamPlayerInviteHref({
  blocked,
  origin,
  teamId,
  teamName,
  teamProActive,
  teamSlug,
  tournamentEnrolled,
  tournamentId,
  tournamentName,
  tournamentSlug
}: TeamPlayerInviteOptions) {
  const [href, setHref] = useState("");

  useEffect(() => {
    /*
     * SIN EQUIPO PRO NO SE ARMA LA INVITACION (16/10/2026).
     *
     * `teamProActive` YA llegaba hasta aca, pero solo se usaba para cambiar el TEXTO del mensaje -"en modo
     * gratis cargas nombre, dorsal y apodo..."-. El link se entregaba igual. Con eso, un equipo que no pago
     * podia seguir invitando jugadores desde los tres lugares del plantel que usan este hook -los botones
     * "Invitar jugadores" y el del banco-, aunque la tarjeta del panel del club ya estuviera bloqueada.
     *
     * Se corta ACA, en el unico lugar que arma el link, y NO en cada boton. Es la diferencia entre arreglar el
     * sintoma y cerrar la puerta: un boton nuevo que use este hook queda bloqueado solo, sin que nadie tenga
     * que acordarse de agregarle la condicion. La razon de fondo es la que pidio el dueno: un jugador solo
     * existe del todo dentro de un equipo Pro -foto, carta y estadisticas-, asi que invitar a un equipo que no
     * pago llena el plantel de fichas a medias que despues hay que arreglar de a una.
     */
    if (blocked || !origin || !teamId || !teamProActive) {
      setHref("");
      return;
    }

    const teamCode = teamSlug || teamId;
    const hasTournamentContext = Boolean(tournamentEnrolled && tournamentId && tournamentSlug);
    const legacyQuery = hasTournamentContext
      ? `join=${encodeURIComponent(tournamentSlug)}&team=${encodeURIComponent(teamCode)}`
      : `team=${encodeURIComponent(teamCode)}`;
    const legacyUrl = `${origin}/?${legacyQuery}`;
    const tournamentCopy = hasTournamentContext ? ` en ${tournamentName}` : "";
    const premiumCopy = teamProActive
      ? " Tambien podes subir foto para tu carta Fulbito."
      : " En modo gratis cargas nombre, dorsal y apodo; la foto se habilita si el club activa Equipo Pro.";
    const buildCopy = (joinUrl: string) =>
      `Te invito a sumarte a ${teamName}${tournamentCopy}. Entra a ${joinUrl}, carga tu ficha y queda en el plantel.${premiumCopy}`;

    // Keep WhatsApp usable immediately, even if the secure invite API is slow or unavailable.
    setHref(whatsappShareHref(buildCopy(legacyUrl)));

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 4000);
    let active = true;

    void fetch("/api/invite-links", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "team_player",
        tournamentId: hasTournamentContext ? tournamentId : null,
        teamId
      }),
      signal: controller.signal
    })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json() as Promise<{ invite?: { code?: string } }>;
      })
      .then((result) => {
        const code = result?.invite?.code;
        if (!active || !code) return;
        setHref(whatsappShareHref(buildCopy(`${origin}/i/${encodeURIComponent(code)}`)));
      })
      .catch(() => {
        // The synchronous legacy URL remains available.
      })
      .finally(() => window.clearTimeout(timeoutId));

    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, [
    blocked,
    origin,
    teamId,
    teamName,
    teamProActive,
    teamSlug,
    tournamentEnrolled,
    tournamentId,
    tournamentName,
    tournamentSlug
  ]);

  return href;
}
