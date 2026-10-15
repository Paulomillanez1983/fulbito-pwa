import type { SupabaseClient } from "@supabase/supabase-js";

/*
 * ¿ESTE TORNEO TODAVIA TIENE LUGAR? (15/10/2026).
 *
 * POR QUE EXISTE. Hasta hoy se podia PAGAR por entrar a una copa llena y descubrir despues que no se puede
 * jugar: la inscripcion ocurre DESPUES de aprobar el pago (`applyPostApprovalActions`, en
 * `lib/payment-fulfillment.ts:440-460`), y ahi el trigger de la base corta la inscripcion, NO se crea el
 * beneficio y se relanza (`:735-738`). El equipo pago, no tiene Equipo Pro y no juega. La plata no vuelve.
 *
 * El tope del cupo vive en `public.tournaments.max_teams` (int, default 16). Ocupan lugar `approved` y
 * `pending` -`pending` es el que esta pagando AHORA MISMO: tiene que reservar, si no dos equipos podrian
 * pagar el ultimo lugar-. NO ocupan lugar `waitlist`, `rejected` ni `withdrawn`.
 *
 * UNA SOLA FUENTE DE VERDAD. El criterio de que estados ocupan lugar, el tope de filas y la respuesta de
 * producto -el codigo y el mensaje- se escriben UNA vez, aca. La ruta que crea la preferencia de pago, la
 * ruta de inscripcion y la pantalla de la invitacion consultan esta funcion; ninguna reescribe el criterio.
 */

/** Los estados de `tournament_teams` que OCUPAN un lugar del cupo. `pending` reserva su lugar. */
export const ESTADOS_QUE_OCUPAN_LUGAR = ["approved", "pending"] as const;

/** El cupo que se usa si la copa no tiene `max_teams` cargado (es el default de la base). */
const CUPO_POR_DEFECTO = 16;

/** El codigo y el mensaje de "copa llena", para que las rutas y la pantalla digan exactamente lo MISMO. */
export const CODIGO_TORNEO_COMPLETO = "torneo_completo";
export const MENSAJE_TORNEO_COMPLETO =
  "Esa copa ya está completa: no quedan lugares para entrar. Pedile al organizador que amplíe el cupo.";

export type LugarEnElTorneo = {
  /** El cupo de la copa (`tournaments.max_teams`). */
  cupo: number;
  /** Cuantas inscripciones ocupan lugar hoy (ver `ESTADOS_QUE_OCUPAN_LUGAR`). */
  ocupados: number;
  /** Si todavia entra un equipo mas. */
  hayLugar: boolean;
};

/**
 * El criterio, en una funcion PURA: sirve igual al servidor (que trae las filas de la base) y a la pantalla
 * (que ya tiene las filas cargadas). Es el unico lugar donde se decide que estado ocupa un lugar.
 */
export function lugarSegunInscripciones(
  cupo: number | null | undefined,
  inscripciones: Array<{ status?: string | null }>
): LugarEnElTorneo {
  const tope = typeof cupo === "number" && Number.isFinite(cupo) && cupo > 0 ? cupo : CUPO_POR_DEFECTO;
  const ocupados = inscripciones.filter((inscripcion) =>
    (ESTADOS_QUE_OCUPAN_LUGAR as readonly string[]).includes(String(inscripcion.status ?? ""))
  ).length;
  return { cupo: tope, ocupados, hayLugar: ocupados < tope };
}

/**
 * El lugar de una copa, leido de la base. Devuelve `null` si la copa no existe (eso NO es un problema de
 * cupo: lo resuelve el camino que ya existe) y lanza si la consulta falla: el error no se traga en silencio,
 * lo decide el llamador.
 */
export async function lugarEnElTorneo(
  supabase: SupabaseClient,
  tournamentId: string
): Promise<LugarEnElTorneo | null> {
  if (!tournamentId) return null;
  const { data: torneo, error: torneoError } = await supabase
    .from("tournaments")
    .select("max_teams")
    .eq("id", tournamentId)
    .maybeSingle();
  if (torneoError) throw torneoError;
  if (!torneo) return null;

  const { data: filas, error: filasError } = await supabase
    .from("tournament_teams")
    .select("status")
    .eq("tournament_id", tournamentId);
  if (filasError) throw filasError;

  return lugarSegunInscripciones(
    (torneo as { max_teams?: number | null }).max_teams,
    (filas ?? []) as Array<{ status?: string | null }>
  );
}
