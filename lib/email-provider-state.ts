import { createSupabaseServiceClient } from "@/lib/supabase/server";

/**
 * La salud del proveedor de correo.
 *
 * POR QUE
 * El respaldo automatico resuelve el "que no se pierda el aviso", pero si queda
 * pegado se pierde lo bueno: la version rapida con el dominio propio. Este modulo
 * le da memoria al sistema para que la cuarentena sea temporal y se levante sola.
 *
 * COMO
 * - Cuando el proveedor falla, se anota hasta cuando no se lo intenta.
 * - Si el motivo fue el tope de envio, la espera termina cuando se renueva el cupo
 *   (medianoche UTC). Castigarlo un mes por un tope diario seria absurdo.
 * - Si el motivo fue la credencial, el dominio o la conexion, la espera se duplica
 *   en cada falla hasta un mes. Asi no se golpea un proveedor roto en cada aviso,
 *   pero tampoco se lo abandona.
 * - Pasada la espera, el proximo aviso lo intenta de nuevo: si responde, vuelve solo
 *   al camino rapido y la cuarentena queda limpia.
 *
 * Todo esto es tolerante a fallas a proposito: si la tabla no existe todavia, o la
 * base no contesta, el envio sigue como si no hubiera cuarentena. La salud no puede
 * ser la razon por la que un aviso no sale.
 */

type ServiceClient = NonNullable<ReturnType<typeof createSupabaseServiceClient>>;

export type EmailProviderHealth = {
  quarantinedUntil: string | null;
  consecutiveFailures: number;
  lastError: string | null;
};

export type EmailProviderFailureKind = "cupo" | "tecnico";

/** El techo de la espera: un mes sin insistir, y despues se vuelve a probar. */
export const emailQuarantineMaxMs = 30 * 24 * 60 * 60 * 1000;

/** Cinco minutos de gracia despues de medianoche, para no pelear con el reloj del proveedor. */
function msHastaLaProximaMedianocheUtc(now: Date) {
  const proxima = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 5, 0, 0);
  return Math.max(5 * 60 * 1000, proxima - now.getTime());
}

export function emailQuarantineMs(failures: number, motivo: EmailProviderFailureKind, now: Date) {
  if (motivo === "cupo") return msHastaLaProximaMedianocheUtc(now);
  const escalon = Math.max(0, failures - 1);
  return Math.min(60 * 60 * 1000 * Math.pow(2, escalon), emailQuarantineMaxMs);
}

export function enCuarentena(estado: EmailProviderHealth | null, now: Date) {
  if (!estado || !estado.quarantinedUntil) return false;
  const hasta = new Date(estado.quarantinedUntil).getTime();
  if (!Number.isFinite(hasta)) return false;
  return hasta > now.getTime();
}

export function filaAEstado(fila: unknown): EmailProviderHealth | null {
  if (!fila || typeof fila !== "object") return null;
  const datos = fila as { quarantined_until?: string | null; consecutive_failures?: number | null; last_error?: string | null };
  return {
    quarantinedUntil: datos.quarantined_until || null,
    consecutiveFailures: Number(datos.consecutive_failures || 0),
    lastError: datos.last_error || null
  };
}

/** Cuanto dura la cuarentena que corresponde a esta falla. */
export function calcularCuarentena(estado: EmailProviderHealth | null, motivo: EmailProviderFailureKind, now: Date) {
  const fallas = (estado?.consecutiveFailures || 0) + 1;
  const espera = emailQuarantineMs(fallas, motivo, now);
  return {
    consecutiveFailures: fallas,
    quarantinedUntil: new Date(now.getTime() + espera).toISOString(),
    esperaMs: espera
  };
}

export async function readEmailProviderHealth(): Promise<EmailProviderHealth | null> {
  try {
    const supabase: ServiceClient | null = createSupabaseServiceClient();
    if (!supabase) return null;
    const { data, error } = await supabase
      .from("email_provider_state")
      .select("quarantined_until, consecutive_failures, last_error")
      .eq("id", "provider")
      .maybeSingle();
    if (error) return null;
    return filaAEstado(data);
  } catch {
    return null;
  }
}

export async function registrarFalloDelProveedor(
  motivo: EmailProviderFailureKind,
  detalle: string,
  now: Date = new Date()
) {
  try {
    const supabase: ServiceClient | null = createSupabaseServiceClient();
    if (!supabase) return null;
    const estado = await readEmailProviderHealth();
    const cuarentena = calcularCuarentena(estado, motivo, now);
    await supabase.from("email_provider_state").upsert({
      id: "provider",
      quarantined_until: cuarentena.quarantinedUntil,
      consecutive_failures: cuarentena.consecutiveFailures,
      last_error: String(detalle || "").slice(0, 500),
      last_checked_at: now.toISOString(),
      updated_at: now.toISOString()
    });
    return cuarentena;
  } catch {
    return null;
  }
}

export async function limpiarCuarentenaDelProveedor(now: Date = new Date()) {
  try {
    const supabase: ServiceClient | null = createSupabaseServiceClient();
    if (!supabase) return;
    await supabase.from("email_provider_state").upsert({
      id: "provider",
      quarantined_until: null,
      consecutive_failures: 0,
      last_error: null,
      last_checked_at: now.toISOString(),
      updated_at: now.toISOString()
    });
  } catch {
    // Si no se puede anotar la recuperacion, el envio ya salio bien: no hay nada que hacer.
  }
}
