import { NextResponse, type NextRequest } from "next/server";

import { canCreateLiveStream } from "@/lib/live";
import { loadLiveOverlaySnapshot } from "@/lib/live-overlay";
import { marcarEventoTerminado, registrarEventoDelVivo } from "@/lib/live-evento";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { cerrarTransmision, crearTransmision, ErrorDeTransmision } from "@/lib/youtube-live";

/**
 * La publicacion del PARTIDO en YouTube, creada justo antes de salir al aire.
 *
 * POR QUE HACE FALTA, si en Kick no hace falta nada de esto.
 *
 * Al transmitir, el puente empuja el video a la direccion y la clave FIJAS del canal (son las que estan
 * cargadas en el servidor del puente). En Kick esa clave publica sola: llega el video y sale al aire. En
 * YouTube no: la clave fija no muestra nada si no hay una publicacion esperandola. Sin esta llamada, el
 * boton de YouTube diria que transmite, el video entraria por la clave, y del otro lado no lo veria
 * nadie.
 *
 * La puerta es la misma que la del vivo del partido (`canCreateLiveStream`): sin sesion y sin permiso
 * sobre ese partido, no se crea nada. Y la publicacion se ata a la clave predeterminada del canal, que
 * es la misma por la que empuja el puente.
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Fulbito no esta configurado." }, { status: 500 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return NextResponse.json({ error: "Entra con Google para transmitir." }, { status: 401 });

  let cuerpo: { matchId?: string } = {};
  try {
    cuerpo = (await request.json()) as { matchId?: string };
  } catch {
    cuerpo = {};
  }
  const partidoId = String(cuerpo.matchId || request.nextUrl.searchParams.get("matchId") || "").trim();
  if (!partidoId) return NextResponse.json({ error: "Falta el partido." }, { status: 400 });

  /*
   * De donde sale el torneo: del propio partido. Un amistoso no tiene torneo, y ahi el permiso lo mide la
   * politica del amistoso -por eso se manda vacio en vez de inventar un torneo-.
   */
  const { data: fila } = await supabase
    .from("matches")
    .select("id,tournament_id")
    .eq("id", partidoId)
    .maybeSingle();
  const torneoId = String((fila as { tournament_id?: string } | null)?.tournament_id ?? "").trim();

  // Misma puerta que el vivo del partido: mismo modo y mismo tipo (ver la ruta del apreton de manos).
  const permiso = await canCreateLiveStream({
    matchId: partidoId,
    mode: "official_auto",
    streamType: "match",
    supabase,
    tournamentId: torneoId,
    userId: auth.user.id
  });
  if (!permiso.allowed) {
    return NextResponse.json({ allowed: false, reason: permiso.reason }, { status: 403 });
  }

  // El titulo sale de lo que ya sabe la grafica del partido: la competencia y la fecha. Nada inventado.
  const vista = await loadLiveOverlaySnapshot(supabase, partidoId);
  const titulo = [vista?.competition, vista?.stage].filter(Boolean).join(" · ") || "Partido en vivo";

  try {
    const datos = await crearTransmision({ titulo });

    /*
      ASENTAR EL PARTIDO. Es la pieza que faltaba.
      Medido en la base el 2026-10-05: `live_stream_events` estaba en CERO filas, y la app transmite todos
      los dias. El telefono manda el video, dibuja la placa y cierra la publicacion, pero hasta hoy no
      dejaba registro de que ese partido se transmitio — y sin registro, el menu de partidos no puede
      ofrecer "Ver repeticion" ni los enlaces al canal. La funcion ya estaba construida y nunca recibia
      el dato.
      Va con la clave de servicio (el porque esta en lib/live-evento.ts) y NO puede tumbar la
      transmision: si esto falla, se registra en los logs y el video sigue saliendo igual por el puente.
    */
    await registrarEventoDelVivo(createSupabaseServiceClient() ?? supabase, {
      partidoId,
      torneoId,
      usuarioId: auth.user.id,
      titulo,
      datos
    });

    return NextResponse.json({ allowed: true, broadcastId: datos.broadcastId, urlDelVivo: datos.urlDelVivo });
  } catch (error) {
    const detalle =
      error instanceof ErrorDeTransmision ? error.message : "No se pudo preparar la transmision de YouTube.";
    return NextResponse.json({ error: detalle }, { status: 502 });
  }
}

/**
 * CIERRA la publicacion del partido en YouTube: la que se creo con el POST de arriba.
 *
 * Por que hace falta, si la publicacion se crea con `enableAutoStop`: con esa opcion YouTube la cierra
 * sola cuando deja de llegar video, pero puede tardar un rato largo en decidirlo. En ese rato la
 * publicacion queda como si siguiera al aire -es lo que el canal no quiere: "no quiero que quede
 * pendiente ahi"-. Pidiendolo en el momento, la publicacion se da por terminada en cuanto se corta.
 *
 * La puerta es la misma que la del POST: sin sesion y sin permiso sobre ese partido no se cierra nada,
 * asi que nadie puede apagarle la transmision a otro. Y si la publicacion ya estaba terminada, no es un
 * error: es lo que se queria, asi que se responde que si.
 */
export async function DELETE(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Fulbito no esta configurado." }, { status: 500 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return NextResponse.json({ error: "Entra con Google para cortar la transmision." }, { status: 401 });

  const partidoId = String(request.nextUrl.searchParams.get("matchId") || "").trim();
  const broadcastId = String(request.nextUrl.searchParams.get("broadcastId") || "").trim();
  if (!partidoId || !broadcastId) {
    return NextResponse.json({ error: "Falta el partido o la transmision." }, { status: 400 });
  }

  // Mismo permiso que para crearla: el torneo sale del propio partido (un amistoso va vacio).
  const { data: fila } = await supabase
    .from("matches")
    .select("id,tournament_id")
    .eq("id", partidoId)
    .maybeSingle();
  const torneoId = String((fila as { tournament_id?: string } | null)?.tournament_id ?? "").trim();

  const permiso = await canCreateLiveStream({
    matchId: partidoId,
    mode: "official_auto",
    streamType: "match",
    supabase,
    tournamentId: torneoId,
    userId: auth.user.id
  });
  if (!permiso.allowed) {
    return NextResponse.json({ allowed: false, reason: permiso.reason }, { status: 403 });
  }

  try {
    await cerrarTransmision(broadcastId);
    /* Y el partido queda TERMINADO: es exactamente lo que enciende "Ver repeticion" y los enlaces en el
       menu de partidos de la app. */
    await marcarEventoTerminado(createSupabaseServiceClient() ?? supabase, { partidoId });
    return NextResponse.json({ closed: true });
  } catch (error) {
    const detalle = error instanceof ErrorDeTransmision ? error.message : "No se pudo cerrar la transmision de YouTube.";
    return NextResponse.json({ error: detalle }, { status: 502 });
  }
}
