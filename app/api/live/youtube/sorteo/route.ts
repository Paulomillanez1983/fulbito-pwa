import { NextResponse, type NextRequest } from "next/server";

import { canCreateLiveStream } from "@/lib/live";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { crearTransmision, ErrorDeTransmision } from "@/lib/youtube-live";

/**
 * La publicacion del SORTEO en YouTube, creada antes de salir al aire.
 *
 * POR QUE HACE FALTA, si en Kick no hace falta nada de esto: al transmitir, el puente empuja el video
 * a la direccion y la clave FIJAS del canal (son las que estan cargadas en el servidor del puente y no
 * cambian). En Kick esa clave publica sola: llega el video y el canal se pone en vivo. En YouTube no:
 * la clave fija no muestra nada si no hay una publicacion atada a ella. Eligiendo YouTube en la app,
 * el video entraba por la clave fija, no habia ninguna publicacion esperandolo, y en YouTube no se veia
 * nada. Esta ruta crea esa publicacion.
 *
 * La publicacion se ata a la clave predeterminada del canal (ver `crearTransmision`), o sea la misma
 * que el puente ya tiene cargada. Y se crea con `enableAutoStart`/`enableAutoStop`: se abre sola cuando
 * empieza a llegar video y se cierra sola cuando termina, que es justo lo que necesita un sorteo.
 *
 * El permiso es el MISMO que el del vivo del sorteo por Kick: sin sesion y sin permiso sobre ese torneo,
 * no pasa. Que se elija un canal u otro no cambia quien puede transmitir.
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Fulbito no esta configurado." }, { status: 500 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return NextResponse.json({ error: "Entra con Google para transmitir." }, { status: 401 });

  let cuerpo: { title?: string; tournamentId?: string } = {};
  try {
    cuerpo = await request.json();
  } catch {
    cuerpo = {};
  }

  const torneoId = String(cuerpo.tournamentId || request.nextUrl.searchParams.get("tournamentId") || "").trim();
  if (!torneoId) return NextResponse.json({ error: "Falta el torneo." }, { status: 400 });

  const { data: torneo } = await supabase.from("tournaments").select("id,name").eq("id", torneoId).maybeSingle();
  if (!torneo) return NextResponse.json({ error: "No se encontro el torneo." }, { status: 404 });

  const permiso = await canCreateLiveStream({
    supabase,
    userId: auth.user.id,
    tournamentId: torneoId,
    matchId: "",
    mode: "official_auto",
    streamType: "draw"
  });
  if (!permiso.allowed) return NextResponse.json({ allowed: false, reason: permiso.reason }, { status: 403 });

  try {
    const datos = await crearTransmision({ titulo: cuerpo.title || `Sorteo: ${torneo.name}` });
    return NextResponse.json({
      allowed: true,
      broadcastId: datos.broadcastId,
      urlDelVivo: datos.urlDelVivo
    });
  } catch (error) {
    // Se devuelve el motivo tal cual lo cuenta YouTube: si el canal no esta habilitado, hay que saberlo.
    const detalle = error instanceof ErrorDeTransmision ? error.message : "No se pudo preparar la transmision de YouTube.";
    return NextResponse.json({ error: detalle }, { status: 502 });
  }
}
