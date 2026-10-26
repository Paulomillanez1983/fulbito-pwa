/**
 * FORMATO DE LOS AMISTOSOS, FUERA DE LA PANTALLA (26/10/2026)
 *
 * Estas funciones vivian adentro de `components/arena-experience.tsx`, que tiene un tope de peso de
 * 270.000 bytes y estaba 274 bytes por encima: el porton del repo venia en rojo desde antes. El tope
 * no esta para decorar -existe para que ese archivo no se vuelva inmantenible-, asi que la salida no
 * era subirlo: era sacar de ahi lo que no es pantalla.
 *
 * Esto es todo formato y nada de React: dado un amistoso, devuelve como se escribe. Se movieron
 * exactamente las mismas lineas, sin tocar una coma, para que el comportamiento no pueda cambiar.
 * Las dos que arman el enlace de WhatsApp se quedaron en el componente porque dependen de `window` y
 * de `formatDate`; usan a estas.
 *
 * Si mañana alguien necesita "busca rival" o "5 vs 5" en otro lado, ahora hay un solo lugar donde
 * mirar.
 */
import type { ArenaTeam, FieldMode, FriendlyMatch } from "@/lib/types";

export function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function isMobileShareRuntime() {
  if (typeof navigator === "undefined") return false;
  const userAgent = navigator.userAgent || "";
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent) || (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1);
}

export function whatsappShareHref(text: string) {
  const encoded = encodeURIComponent(text);
  return isMobileShareRuntime() ? `whatsapp://send?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function friendlyInviteCode(team: ArenaTeam) {
  return `${slugify(team.short_name || team.name)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function friendlyResolvedStatus(match: FriendlyMatch): FriendlyMatch["status"] {
  if (["accepted", "scheduled", "result_pending"].includes(match.status) && !match.away_team_id) return "open";
  return match.status;
}

export function friendlyStatusLabel(status: FriendlyMatch["status"]) {
  if (status === "open") return "busca rival";
  if (status === "accepted") return "confirmado";
  if (status === "scheduled") return "programado";
  if (status === "result_pending") return "cargar resultado";
  if (status === "final") return "finalizado";
  if (status === "cancelled") return "cancelado";
  return status;
}

/** "5v5" -> "5 vs 5", igual que el selector de canchas (lib/venue-options.ts). */
export function fieldModeCompactLabel(mode: FieldMode | string) {
  return mode.replace("v", " vs ");
}

export function friendlyResultLabel(match: FriendlyMatch) {
  return match.status === "final" && match.home_score !== null && match.away_score !== null
    ? `${match.home_score} - ${match.away_score}`
    : "";
}

export function friendlyIsExpired(match: FriendlyMatch, now = Date.now()) {
  if (match.status === "open") {
    return now - new Date(match.created_at).getTime() > 48 * 60 * 60 * 1000;
  }
  const resolvedStatus = friendlyResolvedStatus(match);
  if (["accepted", "scheduled", "result_pending"].includes(resolvedStatus) && match.scheduled_at) {
    return now - new Date(match.scheduled_at).getTime() > 2 * 24 * 60 * 60 * 1000;
  }
  return false;
}

export function friendlyResultEnabled(match: FriendlyMatch, now = Date.now()) {
  return Boolean(match.scheduled_at && new Date(match.scheduled_at).getTime() <= now);
}
