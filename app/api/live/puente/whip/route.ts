import { NextResponse, type NextRequest } from "next/server";

import { canCreateLiveStream } from "@/lib/live";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * El apreton de manos con el puente (WHIP), pasado por nuestra propia direccion.
 *
 * Por que no se conecta el telefono directo al puente:
 * - Desde una pagina segura (https) el navegador NO deja mandar nada a una direccion http. Y ponerle
 *   certificado al puente pide un dominio: complicacion al pedo.
 * - Si el telefono hablara directo con el puente, las credenciales del puente tendrian que viajar al
 *   navegador. Asi no viajan: las pone el servidor.
 *
 * Entonces: el telefono manda el ofrecimiento (unos pocos KB de texto) a esta ruta, aca se agrega el
 * usuario y la clave, y se lo pasa al puente. El video propiamente dicho no pasa por aca: viaja directo
 * del telefono al puente por UDP, que es lo que ningun proxy puede llevar.
 *
 * El permiso es el mismo que el del vivo oficial: sin sesion y sin permiso sobre ese partido, no pasa.
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return new NextResponse("Fulbito no esta configurado.", { status: 500 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return new NextResponse("Entra con Google para transmitir.", { status: 401 });

  const amistosoId = String(request.nextUrl.searchParams.get("matchId") || "").trim();
  if (!amistosoId) return new NextResponse("Falta el partido.", { status: 400 });

  const { data: amistoso } = await supabase
    .from("friendly_matches")
    .select("scheduled_at")
    .eq("id", amistosoId)
    .maybeSingle();
  if (!amistoso) return new NextResponse("No se encontro el amistoso.", { status: 404 });

  const permiso = await canCreateLiveStream({
    supabase,
    userId: auth.user.id,
    tournamentId: "",
    matchId: amistosoId,
    mode: "official_auto",
    streamType: "match",
    scheduledStartAt: amistoso.scheduled_at ?? undefined
  });
  if (!permiso.allowed) return new NextResponse(permiso.reason, { status: 403 });

  // El canal que se eligio en la pantalla del telefono viaja hasta aca: en el puente hay un camino por
  // cada canal nuestro (Kick = `celular`, YouTube = `celular-youtube`), igual que el resto del sistema.
  const canal = String(request.nextUrl.searchParams.get("canal") || "kick").trim();
  const base = String(process.env.PUENTE_WHIP_URL ?? "").trim();
  if (!base) return new NextResponse("El puente de transmision no esta configurado.", { status: 503 });
  const destino = canal === "youtube" ? base.replace("/celular/", "/celular-youtube/") : base;

  const usuario = String(process.env.PUENTE_USUARIO ?? "").trim();
  const clave = String(process.env.PUENTE_CLAVE ?? "").trim();

  const ofrecimiento = await request.text();
  if (!ofrecimiento.trim()) return new NextResponse("Falta el ofrecimiento de video.", { status: 400 });

  let respuesta: Response;
  try {
    respuesta = await fetch(destino, {
      method: "POST",
      headers: {
        "Content-Type": "application/sdp",
        ...(usuario && clave
          ? { Authorization: `Basic ${Buffer.from(`${usuario}:${clave}`).toString("base64")}` }
          : {})
      },
      body: ofrecimiento
    });
  } catch {
    return new NextResponse("No se pudo hablar con el puente.", { status: 502 });
  }

  const cuerpo = await respuesta.text();
  if (!respuesta.ok) {
    // Se devuelve el mismo estado del puente: si dice 401, el problema es de credenciales, no de red.
    return new NextResponse(cuerpo || "El puente rechazo la transmision.", { status: respuesta.status });
  }

  return new NextResponse(cuerpo, {
    status: 201,
    headers: { "Content-Type": "application/sdp" }
  });
}
