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
    .select("id,youtube_broadcast_id,youtube_stream_id,watch_url,created_by_user_id,tournament_id")
    .eq("id", id)
    .maybeSingle();

  if (!evento) {
    return NextResponse.json({ error: "No encontramos ese partido." }, { status: 404 });
  }

  /*
   * LA CLAVE DE INGESTA NO ES PARA CUALQUIERA CON SESION.
   *
   * El evento lo puede leer cualquiera (la RLS de live_stream_events es publica para los eventos sin
   * menores), asi que hasta aca llegaba cualquier cuenta logueada y se llevaba la clave que deja
   * transmitir en el canal oficial. Solo se le entrega a quien puede transmitir ese partido: quien
   * lo creo, el organizador del torneo, el dueno de la cancha o un admin (la misma regla que usa
   * canCreateLiveStream en lib/live.ts).
   */
  const { data: filasDeRol } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", sesion.user.id);
  const esAdmin = (filasDeRol ?? []).some((fila: { role: string }) => fila.role === "admin");

  let puedeTransmitir = esAdmin || evento.created_by_user_id === sesion.user.id;
  if (!puedeTransmitir && evento.tournament_id) {
    const { data: torneo } = await supabase
      .from("tournaments")
      .select("organizer_id,venue_id")
      .eq("id", evento.tournament_id)
      .maybeSingle();
    if (torneo?.organizer_id === sesion.user.id) puedeTransmitir = true;
    if (!puedeTransmitir && torneo?.venue_id) {
      const { data: sede } = await supabase
        .from("venues")
        .select("owner_id")
        .eq("id", torneo.venue_id)
        .maybeSingle();
      if (sede?.owner_id === sesion.user.id) puedeTransmitir = true;
    }
  }
  if (!puedeTransmitir) {
    return NextResponse.json(
      { error: "No tenes permiso para transmitir este partido." },
      { status: 403 }
    );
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
