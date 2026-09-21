/**
 * Que ve el que abre el enlace de un amistoso compartido.
 *
 * El enlace que se manda por WhatsApp no es solo una invitacion: es la puerta para MIRAR el
 * partido. Aca se decide el estado (al aire, falta, ya termino), el texto de cada caso y a donde
 * lleva el boton, asi la pagina publica y cualquier otra pantalla cuentan la misma historia.
 *
 * OJO: este modulo no importa nada a proposito. Los numeros de la ventana del partido (45 minutos
 * antes y 4 horas despues) y la direccion del canal entran como parametros, para que la decision
 * se pueda probar sin base de datos y sin repetir los numeros en dos lugares.
 */

export type FriendlyWatchStage = "live" | "upcoming" | "ended";

export type FriendlyWatchInput = {
  /** Horario del partido, o null cuando todavia no tiene fecha. */
  scheduledAt: string | null;
  /** Estado del amistoso: open, accepted, scheduled, result_pending, final, cancelled. */
  status: string;
  /** El enlace del vivo guardado con el amistoso, si la transmision ya se creo. */
  streamUrl?: string | null;
  /** El vivo del canal oficial de Fulbito: la entrada cuando no hay enlace propio. */
  channelUrl: string;
  /** La ventana del partido, tal como la comparten el vivo y el marcador. */
  leadMs: number;
  tailMs: number;
  /** Para mirar los tres casos sin esperar a que pase el partido. */
  nowMs?: number;
};

export type FriendlyWatch = {
  stage: FriendlyWatchStage;
  /** La etiqueta corta de arriba del titulo. */
  kicker: string;
  headline: string;
  detail: string;
  ctaLabel: string;
  ctaUrl: string;
};

function scheduledMs(value: string | null | undefined) {
  const parsed = value ? new Date(value).getTime() : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function cleanUrl(value: string | null | undefined) {
  const text = value?.trim();
  return text ? text : null;
}

/** La fecha y la hora del partido, como se lee en un mensaje. */
export function friendlyScheduledLabel(scheduledAt: string | null | undefined) {
  const ms = scheduledMs(scheduledAt);
  if (ms === null) return "Fecha a confirmar";
  const date = new Date(ms);
  const weekday = new Intl.DateTimeFormat("es-AR", { weekday: "long" }).format(date);
  const day = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long" }).format(date);
  // Reloj de 24 horas: es como se leen los horarios de los partidos.
  const time = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
  return `${weekday} ${day}, ${time}`;
}

/**
 * Al aire, falta o termino.
 *
 * La ventana del partido manda: adentro de la ventana el vivo esta abierto aunque el resultado
 * todavia no este cargado. Un partido ya cerrado (final o cancelado) no vuelve a decir "en vivo",
 * y uno sin horario nunca queda "pasado": queda esperando fecha.
 */
export function friendlyWatchStage(input: {
  scheduledAt: string | null | undefined;
  status: string;
  leadMs: number;
  tailMs: number;
  nowMs?: number;
}): FriendlyWatchStage {
  const now = input.nowMs ?? Date.now();
  const start = scheduledMs(input.scheduledAt);
  const windowOpen = start !== null && now >= start - input.leadMs && now <= start + input.tailMs;
  const finished = input.status === "final" || input.status === "cancelled" || (start !== null && now > start + input.tailMs);

  if (finished) return "ended";
  if (windowOpen) return "live";
  return "upcoming";
}

export function friendlyWatchPlan(input: FriendlyWatchInput): FriendlyWatch {
  const stage = friendlyWatchStage(input);
  const streamUrl = cleanUrl(input.streamUrl);
  const channelUrl = cleanUrl(input.channelUrl) ?? "";

  if (stage === "live") {
    return {
      stage,
      kicker: "EN VIVO",
      headline: "El partido está al aire",
      detail: "Entrá ahora: la transmisión está abierta en los canales de Fulbito.",
      ctaLabel: "Ver en vivo ahora",
      // El enlace propio del vivo manda: es la transmision de este partido.
      ctaUrl: streamUrl ?? channelUrl
    };
  }

  if (stage === "ended") {
    return {
      stage,
      kicker: "TERMINADO",
      headline: "El partido ya terminó",
      detail: streamUrl
        ? "La transmisión quedó guardada: podés ver el partido completo."
        : "El vivo ya cerró y no quedó enlace guardado. Podés ver los últimos partidos en los canales de Fulbito.",
      ctaLabel: streamUrl ? "Ver el partido completo" : "Ver el canal de Fulbito TV",
      ctaUrl: streamUrl ?? channelUrl
    };
  }

  return {
    stage,
    // El bloque se llama por lo que hace el que lo lee: ver el partido.
    kicker: "VER EL PARTIDO",
    headline: `Se juega el ${friendlyScheduledLabel(input.scheduledAt)}`,
    detail: "Todavía no arrancó. El vivo sale por los canales de Fulbito: entrá y seguilo.",
    ctaLabel: "Ver el canal de Fulbito TV",
    ctaUrl: channelUrl
  };
}
