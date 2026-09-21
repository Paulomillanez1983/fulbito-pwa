import { NextResponse } from "next/server";

/**
 * Primer paso para conectar el canal de YouTube de Fulbito.
 *
 * Abre la pantalla de permiso de Google para la cuenta del canal. El resultado vuelve al
 * callback, que guarda la autorizacion en el servidor: el canal se conecta UNA vez y desde ahi
 * cualquier usuario de la app transmite a traves del servidor, sin pasar por Google.
 *
 * El `state` va en una cookie httpOnly y se compara al volver: sin eso, cualquiera podria
 * hacer que la app acepte una autorizacion que el usuario no pidio.
 */
export async function GET(request: Request) {
  // `trim()` no es decorativo: una variable de entorno cargada desde PowerShell puede llegar
  // con un caracter invisible al inicio (BOM) y Google contesta "cliente no encontrado".
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  if (!clientId) {
    return NextResponse.json({ error: "Falta configurar YOUTUBE_CLIENT_ID." }, { status: 500 });
  }

  const redirectUri = `${new URL(request.url).origin}/api/live/oauth/callback`;
  const state = crypto.randomUUID();

  const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorize.searchParams.set("client_id", clientId);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("response_type", "code");
  // Este permiso es el que permite crear transmisiones en el canal.
  authorize.searchParams.set("scope", "https://www.googleapis.com/auth/youtube.force-ssl");
  // `offline` + `consent` es lo que devuelve el refresh token, que es lo que dura.
  authorize.searchParams.set("access_type", "offline");
  authorize.searchParams.set("prompt", "consent");
  authorize.searchParams.set("state", state);

  const response = NextResponse.redirect(authorize.toString());
  response.cookies.set("fulbito_live_oauth_state", state, {
    httpOnly: true,
    maxAge: 600,
    path: "/",
    sameSite: "lax",
    secure: true
  });
  return response;
}
