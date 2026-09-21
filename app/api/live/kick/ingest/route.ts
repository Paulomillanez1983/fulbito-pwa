import { NextResponse, type NextRequest } from "next/server";
import { datosParaTransmitirEnKick } from "@/lib/kick-live";
import { fulbitoKickChannelUrl } from "@/lib/live-channels";
import { canCreateLiveStream } from "@/lib/live";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { LiveStreamEvent } from "@/lib/types";

/**
 * Lo que necesita el que va a transmitir por Kick: la direccion, la clave y la grafica.
 *
 * Kick no tiene el "un toque" de YouTube (no existe una API que cree la transmision por vos), pero
 * **la direccion y la clave del canal no rotan**: se sacan una vez del panel de Kick y con eso
 * cualquiera transmite a nuestro canal desde OBS o desde una app de encoder.
 *
 * La grafica es la misma que la de YouTube (`/overlay/<id>`): la marca, los escudos, el marcador
 * grande y la pelota que gira. En OBS se agrega como fuente de navegador y se ve igual.
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para transmitir." }, { status: 401 });

  let cuerpo: { friendlyMatchId?: string; scheduledStartAt?: string } = {};
  try {
    cuerpo = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud invalida." }, { status: 400 });
  }

  const friendlyMatchId = String(cuerpo.friendlyMatchId || "").trim();
  if (!friendlyMatchId) return NextResponse.json({ error: "Falta el amistoso." }, { status: 400 });

  const { data: amistoso } = await supabase
    .from("friendly_matches")
    .select("id,title,scheduled_at")
    .eq("id", friendlyMatchId)
    .maybeSingle();
  if (!amistoso) return NextResponse.json({ error: "No se encontro el amistoso." }, { status: 404 });

  // Mismo criterio que el vivo oficial: la politica de la tabla decide si este usuario puede.
  const permiso = await canCreateLiveStream({
    supabase,
    userId: auth.user.id,
    tournamentId: "",
    matchId: friendlyMatchId,
    mode: "official_auto",
    streamType: "match",
    scheduledStartAt: cuerpo.scheduledStartAt ?? amistoso.scheduled_at ?? undefined
  });
  if (!permiso.allowed) {
    return NextResponse.json({ allowed: false, reason: permiso.reason }, { status: 403 });
  }

  let datos;
  try {
    datos = await datosParaTransmitirEnKick();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "No se pudo leer el canal de Kick." },
      { status: 502 }
    );
  }

  // Un vivo por amistoso: si ya existe, se reusa (dos vivos para el mismo partido se pisarian).
  const { data: existente } = await supabase
    .from("live_stream_events")
    .select("*")
    .eq("friendly_match_id", friendlyMatchId)
    .eq("stream_provider", "kick")
    .not("lifecycle_status", "in", "(complete,cancelled,failed)")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let evento = existente as LiveStreamEvent | null;
  if (!evento) {
    const { data: creado, error } = await supabase
      .from("live_stream_events")
      .insert({
        friendly_match_id: friendlyMatchId,
        created_by_user_id: auth.user.id,
        mode: "official_auto",
        stream_type: "match",
        title: String(amistoso.title || "Amistoso").trim() || "Amistoso Fulbito",
        stream_provider: "kick",
        watch_url: fulbitoKickChannelUrl,
        lifecycle_status: "live",
        visibility: "public",
        scheduled_start_at: cuerpo.scheduledStartAt ?? amistoso.scheduled_at ?? new Date().toISOString(),
        safety_declared_by_user_id: auth.user.id,
        safety_declared_at: new Date().toISOString()
      })
      .select()
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    evento = creado as LiveStreamEvent;
  }

  const origen = request.nextUrl.origin;
  return NextResponse.json({
    allowed: true,
    clave: datos.clave,
    // La grafica que se agrega en OBS como fuente de navegador: la misma que en YouTube.
    grafica: `${origen}/overlay/${friendlyMatchId}`,
    origen: datos.origen,
    servidor: datos.servidor,
    titulo: datos.titulo || evento.title,
    urlDelVivo: fulbitoKickChannelUrl
  });
}
