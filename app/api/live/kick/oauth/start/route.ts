import { NextResponse, type NextRequest } from "next/server";
import { crearVerificacionDeKick, urlDeAutorizacionDeKick } from "@/lib/kick-live";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Primer paso para conectar el canal de Kick.
 *
 * Igual que con YouTube, la autorizacion vive en el servidor: el que transmite un partido nunca
 * entra a Kick ni tiene que autorizar nada. Esto se hace una vez.
 *
 * Kick exige PKCE, asi que ademas del `state` se guarda el verificador en una cookie httpOnly.
 */
export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return NextResponse.json({ error: "Entra con Google para conectar el canal." }, { status: 401 });

  let destino: string;
  let estado: string;
  let verificador: string;
  try {
    const verificacion = crearVerificacionDeKick();
    estado = verificacion.estado;
    verificador = verificacion.verificador;
    destino = urlDeAutorizacionDeKick({ desafio: verificacion.desafio, estado, origin: request.nextUrl.origin });
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : "No se pudo armar el permiso de Kick.";
    return NextResponse.json({ error: mensaje }, { status: 500 });
  }

  const respuesta = NextResponse.redirect(destino);
  const opciones = {
    httpOnly: true,
    maxAge: 600,
    path: "/",
    sameSite: "lax" as const,
    secure: request.nextUrl.protocol === "https:"
  };
  respuesta.cookies.set("kick_oauth_state", estado, opciones);
  respuesta.cookies.set("kick_oauth_verifier", verificador, opciones);
  respuesta.headers.set("Cache-Control", "no-store");
  return respuesta;
}
