/*
 * QUIEN PAGA POR UN TORNEO, EN UN SOLO LUGAR (26/10/2026)
 *
 * EL PROBLEMA QUE ESTO CIERRA. Hoy la decision de si una copa nace paga esta repartida en siete
 * lugares -cuatro ramas en `app/api/tournaments/route.ts` y tres politicas RLS en la base-, cada uno
 * con su propia copia de la regla. Por eso arreglar uno rompe otro: la regla no vive en ningun lado,
 * vive en siete.
 *
 * LA REGLA DEL DUEÑO, CONFIRMADA Y SIN EXCEPCIONES: crear un torneo es GRATIS para cualquiera
 * -federacion, liga, club, escuela, institucion, profesor, cancha, usuario comun-. Los UNICOS que
 * pagan son los EQUIPOS, al inscribirse (`team_pro` sobre ese equipo, en `app/api/tournament-teams`).
 *
 * COMO SE GARANTIZA Y NO SE PROMETE: `origenDeAlta` NO TIENE RAMA QUE DEVUELVA UN MODO PAGO. No es
 * que el default sea gratis -un default se cambia y nadie lo nota-; es que no existe camino que cobre.
 * Si mañana alguien quiere cobrar por crear, tiene que agregar la rama a mano y la matriz de test se
 * pone roja antes del deploy.
 *
 * POR QUE SIGUE EXISTIENDO `paid_tournament_pro` EN EL TIPO: hay filas historicas con ese origen. El
 * valor se lee, no se escribe.
 */

/** Origen comercial de un torneo. Los valores son los del enum `public.tournament_commercial_origin`. */
export type OrigenComercial =
  | "admin_grant"
  | "organizacion_included"
  | "venue_pro_included"
  | "professor_pro_included"
  | "club_included"
  | "paid_tournament_pro"
  | "legacy";

/**
 * Tipos de organizacion que crean torneos sin pagar.
 *
 * OJO: esta lista NO es `TIPOS_CON_EQUIPOS` (`lib/team-category-input.ts`). Aquella responde "quien
 * puede tener equipos" -un club si, una federacion no-. Esta responde otra pregunta: "quien crea
 * copas sin pagar", y ahi la federacion y la liga entran. Mezclarlas fue el defecto original: la lista
 * de equipos tenia `club` y `profesor` escritos, y el predicado que decidia el cobro solo miraba
 * `institucion` y `escuela`, asi que esas dos palabras eran letras muertas.
 */
export const TIPOS_QUE_CREAN_GRATIS = [
  "institucion",
  "escuela",
  "club",
  "federacion",
  "liga",
  "profesor"
] as const;

export type TipoQueCreaGratis = (typeof TIPOS_QUE_CREAN_GRATIS)[number];

export type EntradaDeOrigen = {
  /** El organizador es el administrador principal del producto. */
  esAdmin: boolean;
  /** `professors.kind` de la organizacion que organiza, si la copa es de una institucion. */
  tipoDeOrganizacion?: string | null;
  /** El organizador tiene una cancha con `featured_venue` vigente. */
  tieneCanchaPro?: boolean;
  /** El organizador tiene una institucion con `professor_pro` vigente. */
  tieneInstitucionPro?: boolean;
};

/**
 * Decide el origen comercial de una copa nueva.
 *
 * Devuelve SIEMPRE un origen que no cobra. El orden de las ramas solo elige QUE se escribe en la
 * base para poder auditar despues quien la cubrio; no cambia si se paga, porque nunca se paga.
 */
export function origenDeAlta(entrada: EntradaDeOrigen): OrigenComercial {
  if (entrada.esAdmin) return "admin_grant";

  const tipo = (entrada.tipoDeOrganizacion ?? "").trim().toLowerCase();
  if (tipo && (TIPOS_QUE_CREAN_GRATIS as readonly string[]).includes(tipo)) return "organizacion_included";

  if (entrada.tieneInstitucionPro) return "professor_pro_included";
  if (entrada.tieneCanchaPro) return "venue_pro_included";

  /*
   * EL CASO QUE FALTABA: un usuario comun, sin institucion, sin cancha y sin plan. Antes caia en
   * `paid_tournament_pro` y su copa nacia en `pending_payment` -marcada como impaga por un cobro que
   * nunca correspondio-. Ahora entra por aca y nace activa.
   */
  return "organizacion_included";
}

/** Un origen es pago solo si es el historico. Sirve para leer filas viejas, no para escribir nuevas. */
export function origenEsPago(origen: OrigenComercial): boolean {
  return origen === "paid_tournament_pro";
}
