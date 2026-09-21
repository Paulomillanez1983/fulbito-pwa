import { NextResponse } from "next/server";
import { loadLiveOverlaySnapshot } from "@/lib/live-overlay";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * El estado que muestra la grafica de transmision (la que se pega en OBS).
 *
 * Es publico a proposito: el navegador de OBS no tiene sesion, y lo que devuelve (equipos, marcador,
 * torneo y estado) ya es publico por las politicas de lectura del fixture. Nunca devuelve nada que no
 * se vea en la app, y no escribe: solo lee. La grafica lo llama cada pocos segundos para actualizarse
 * sola, asi nadie tiene que tocar OBS durante el partido.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });
  }

  const { id } = await context.params;
  const snapshot = await loadLiveOverlaySnapshot(supabase, id);
  if (!snapshot) {
    return NextResponse.json({ error: "No encontramos ese partido." }, { status: 404 });
  }

  return NextResponse.json(snapshot, { headers: { "Cache-Control": "no-store" } });
}
