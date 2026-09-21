/**
 * Ventana del partido y marcador en vivo.
 *
 * La ventana del partido (45 minutos antes del horario y hasta 4 horas despues del inicio) estaba
 * escrita a mano en la pantalla del amistoso. Ahora vive aca, en un solo lugar, y la usan las
 * pantallas y el endpoint del marcador en vivo: el vivo y la carga de goles abren y cierran a la
 * misma hora.
 *
 * OJO: `lib/live.ts` tiene sus propios numeros (2 horas antes y 3 despues del horario) para
 * reservar el canal de transmision. Son otro proposito, no se tocan ni se mezclan con estos.
 */

export const liveWindowLeadMs = 45 * 60 * 1000;

export const liveWindowTailMs = 4 * 60 * 60 * 1000;

export type LiveScoreSide = "home" | "away";

export type LiveScoreWindowState = {
  open: boolean;
  // Listo para mostrar. Sin acentos, como el resto de los mensajes de la API.
  reason: string;
  startsAtMs: number | null;
  endsAtMs: number | null;
};

export type LiveScoreMatchLike = {
  scheduledAt?: string | null;
  status?: string | null;
  resultLockedAt?: string | null;
};

function scheduledAtMs(value?: string | null) {
  const parsed = value ? new Date(value).getTime() : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

export function isLiveScoreSide(value: unknown): value is LiveScoreSide {
  return value === "home" || value === "away";
}

/** Dos toques: un gol para arriba o un gol para atras. Nunca un marcador entero desde el cliente. */
export function isValidLiveScoreDelta(value: unknown) {
  return value === 1 || value === -1;
}

export function isMatchWindowOpen(scheduledAt?: string | null, nowMs = Date.now()) {
  const start = scheduledAtMs(scheduledAt);
  if (start === null) return false;
  return nowMs >= start - liveWindowLeadMs && nowMs <= start + liveWindowTailMs;
}

/**
 * Estado de la ventana para cargar goles en vivo.
 *
 * Es la misma decision para la pantalla y para el endpoint: el que mira la pantalla y el que
 * escribe en la base no pueden discrepar sobre si la ventana sigue abierta.
 */
export function liveScoreWindowState(match: LiveScoreMatchLike, nowMs = Date.now()): LiveScoreWindowState {
  const start = scheduledAtMs(match.scheduledAt);
  if (start === null) {
    return {
      open: false,
      reason: "El partido no tiene horario: sin horario no hay ventana para cargar goles.",
      startsAtMs: null,
      endsAtMs: null
    };
  }

  const startsAtMs = start - liveWindowLeadMs;
  const endsAtMs = start + liveWindowTailMs;
  const window = { startsAtMs, endsAtMs };

  // Un resultado ya cerrado no se reabre en vivo, ni siquiera dentro de la ventana.
  if (match.resultLockedAt) {
    return { ...window, open: false, reason: "El resultado ya quedo cerrado: el marcador en vivo no se edita." };
  }
  if (match.status === "final") {
    return { ...window, open: false, reason: "El partido ya termino: el resultado final no se edita en vivo." };
  }
  if (match.status === "cancelled") {
    return { ...window, open: false, reason: "El partido esta cancelado: no se carga marcador en vivo." };
  }
  if (nowMs < startsAtMs) {
    return { ...window, open: false, reason: "La carga en vivo se habilita 45 minutos antes del horario." };
  }
  if (nowMs > endsAtMs) {
    return { ...window, open: false, reason: "La ventana del partido ya cerro: el marcador en vivo queda bloqueado." };
  }

  return { ...window, open: true, reason: "Ventana abierta: cada toque suma o resta un gol." };
}

/**
 * Un toque sobre el marcador.
 *
 * El marcador nunca queda en negativo: si estaba en cero y el toque resta, sigue en cero. El que
 * carga un gol de mas lo corrige con el boton de menos, y no hay forma de dejar -1 en la tabla.
 */
export function applyScoreDelta(current: number | null | undefined, delta: number) {
  const base = typeof current === "number" && Number.isFinite(current) ? Math.max(0, Math.trunc(current)) : 0;
  const step = delta > 0 ? 1 : delta < 0 ? -1 : 0;
  return Math.max(0, base + step);
}
