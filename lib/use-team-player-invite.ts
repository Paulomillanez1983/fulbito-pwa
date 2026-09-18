"use client";

import { useEffect, useState } from "react";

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
    if (blocked || !origin || !teamId) {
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
