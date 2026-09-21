import { NextResponse } from "next/server";

/**
 * Segundo paso: Google vuelve con un codigo y aca se cambia por la autorizacion del canal.
 *
 * La respuesta se muestra UNA vez y no se guarda en ningun lado publico: es un tramite de
 * arranque (una sola vez en la vida del proyecto). Despues de copiarla a las variables del
 * servidor, esta pagina no se vuelve a usar.
 *
 * Nunca va al navegador de un usuario comun: la ruta solo tiene sentido para quien esta
 * conectando el canal, y sin el `state` correcto no hace nada.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    return html(`Google no autorizo el permiso: ${escapeHtml(error)}`, 400);
  }
  if (!code || !state || state !== leerCookie(request, "fulbito_live_oauth_state")) {
    // Sin el state que emitimos nosotros, la respuesta no es de este tramite.
    return html("La respuesta no coincide con el pedido de permiso. Volve a empezar.", 400);
  }

  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return html("Falta configurar YOUTUBE_CLIENT_ID y YOUTUBE_CLIENT_SECRET.", 500);
  }

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: `${url.origin}/api/live/oauth/callback`
    }),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    method: "POST"
  });
  const token = (await tokenResponse.json()) as { refresh_token?: string; error_description?: string; scope?: string };
  if (!tokenResponse.ok || !token.refresh_token) {
    return html(`Google no devolvio la autorizacion: ${escapeHtml(token.error_description ?? "sin detalle")}`, 502);
  }

  return html(
    `<p>El canal quedo autorizado.</p>
     <p>Copiá este valor y guardalo en el servidor como <code>YOUTUBE_REFRESH_TOKEN</code>. Es lo unico que hace que la app pueda transmitir por el canal; no lo compartas.</p>
     <pre>${escapeHtml(token.refresh_token)}</pre>
     <p class="small">Permisos otorgados: ${escapeHtml(token.scope ?? "")}</p>`,
    200
  );
}

function leerCookie(request: Request, nombre: string) {
  const cookies = request.headers.get("cookie") ?? "";
  for (const parte of cookies.split(";")) {
    const [clave, ...resto] = parte.trim().split("=");
    if (clave === nombre) return decodeURIComponent(resto.join("="));
  }
  return "";
}

function escapeHtml(texto: string) {
  return texto.replace(/[&<>"']/g, (caracter) => `&#${caracter.charCodeAt(0)};`);
}

function html(cuerpo: string, status: number) {
  return new NextResponse(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Canal de Fulbito</title>
     <style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:10px;background:#05070d;color:#eaf2ff;font:16px/1.5 system-ui,sans-serif;padding:24px}
     p{margin:0;max-width:640px}pre{max-width:640px;overflow-wrap:anywhere;background:#0b1220;border:1px solid #24304a;border-radius:10px;padding:12px}
     .small{color:#8ea0bd;font-size:13px}code{background:#0b1220;padding:2px 6px;border-radius:6px}</style></head>
     <body>${cuerpo}</body></html>`,
    { headers: { "Cache-Control": "no-store", "Content-Type": "text/html; charset=utf-8" }, status }
  );
}
