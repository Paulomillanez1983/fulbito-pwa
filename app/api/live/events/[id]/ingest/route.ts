import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { datosDeIngesta, estadoDeTransmision } from "@/lib/youtube-live";

/**
 * Los datos para transmitir un partido: la direccion y la clave.
 *
 * Se entregan en el momento y solo con sesion iniciada. La clave no se guarda en la base (es un
 * secreto que deja transmitir en el canal), asi que se le pide a YouTube cada vez que alguien
 * abre la pantalla de transmision.
 *
 * De paso devuelve el estado: con eso la app le puede decir al que transmite si su video ya esta
 * llegando ("estas al aire") sin que tenga que adivinarlo.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "No se pudo conectar con la app." }, { status: 500 });
  }
  const { data: sesion } = await supabase.auth.getUser();
  if (!sesion?.user) {
    return NextResponse.json({ error: "Entrá con tu cuenta para transmitir." }, { status: 401 });
  }

  const { id } = await context.params;
  const { data: evento } = await supabase
    .from("live_stream_events")
    .select("id,youtube_broadcast_id,youtube_stream_id,watch_url")
    .eq("id", id)
    .maybeSingle();

  if (!evento) {
    return NextResponse.json({ error: "No encontramos ese partido." }, { status: 404 });
  }
  if (!evento.youtube_stream_id || !evento.youtube_broadcast_id) {
    return NextResponse.json({
      error: "Este partido no tiene transmision en el canal. Se crea al iniciar el vivo oficial."
    }, { status: 409 });
  }

  try {
    const [ingesta, estado] = await Promise.all([
      datosDeIngesta(evento.youtube_stream_id),
      estadoDeTransmision(evento.youtube_broadcast_id)
    ]);
    return NextResponse.json(
      { ...ingesta, estado, urlDelVivo: evento.watch_url ?? null },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : "No se pudo preparar la transmision."
    }, { status: 502 });
  }
}
