"use client";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

/**
 * EVENTOS DEL EMBUDO (21/12/2026)
 *
 * Tres reglas, y ninguna es negociable:
 *   1. La analitica nunca puede romper una pantalla: todo va en try/catch y no se espera el
 *      resultado (`void registrarEvento(...)`).
 *   2. El nombre del evento es fijo y corto: lo valida `registrar_evento()` en la base.
 *   3. Los props son para contexto chico (plan, motivo, origen), nunca datos personales.
 */
export async function registrarEvento(evento: string, props: Record<string, unknown> = {}): Promise<void> {
  try {
    const supabase = createSupabaseBrowserClient();
    await supabase.rpc("registrar_evento", { p_evento: evento, p_props: props });
  } catch {
    /* la analitica no puede romper la pantalla */
  }
}
