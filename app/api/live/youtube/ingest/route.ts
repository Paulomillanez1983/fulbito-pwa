import { NextResponse, type NextRequest } from "next/server";

import { canCreateLiveStream } from "@/lib/live";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { crearTransmision, ErrorDeTransmision } from "@/lib/youtube-live";

/**
 * La direccion y la clave del canal de YouTube de Fulbito para un amistoso.
 *
 * Es la misma idea que `/api/live/kick/ingest`, pero para YouTube: asi el partido puede salir por
 * YouTube con el mismo metodo que por Kick (telefono -> puente -> canal), sin que nadie copie ni pegue
 * una clave. Las credenciales del canal viven SOLO en el servidor: esta ruta pide sesion y permiso,
 * igual que la de Kick, y no se muestra en ninguna pantalla.
 */
export async function POST(request: NextRequest) {
  return atender(request);
}

/**
 * El mismo pedido por GET: sirve para comprobar la clave desde el propio telefono (con la sesion
 * abierta), que es como se configura la salida del puente una vez. Sigue pidiendo sesion y permiso.
 */
export async function GET(request: NextRequest) {
  return atender(request);
}

async function atender(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Entra con Google para transmitir." }, { status: 401 });

  // El amistoso puede venir en el cuerpo (POST) o en la direccion (GET, para comprobarlo desde el
  // telefono con la sesion abierta). En los dos casos hace falta.
  let cuerpo: { friendlyMatchId?: string; scheduledStartAt?: string } = {};
  try {
    cuerpo = await request.json();
  } catch {
    cuerpo = {};
  }

  const friendlyMatchId = String(cuerpo.friendlyMatchId || request.nextUrl.searchParams.get("friendlyMatchId") || "").trim();
  if (!friendlyMatchId) return NextResponse.json({ error: "Falta el amistoso." }, { status: 400 });

  const { data: amistoso } = await supabase
    .from("friendly_matches")
    .select("id,title,scheduled_at")
    .eq("id", friendlyMatchId)
    .maybeSingle();
  if (!amistoso) return NextResponse.json({ error: "No se encontro el amistoso." }, { status: 404 });

  // Mismo criterio que el vivo oficial: la politica de la tabla decide si este usuario puede transmitir.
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

  try {
    const titulo = amistoso.title ? `Amistoso: ${amistoso.title}` : "Amistoso en Fulbito TV";
    const datos = await crearTransmision({
      titulo,
      programadoPara: cuerpo.scheduledStartAt ?? amistoso.scheduled_at ?? undefined
    });
    return NextResponse.json({
      allowed: true,
      clave: datos.clave,
      servidor: datos.servidor,
      urlDelVivo: datos.urlDelVivo
    });
  } catch (error) {
    // Se devuelve el motivo tal cual lo cuenta YouTube: si el canal no esta habilitado, hay que saberlo.
    const detalle = error instanceof ErrorDeTransmision ? error.message : "No se pudo preparar la transmision de YouTube.";
    return NextResponse.json({ error: detalle }, { status: 502 });
  }
}
