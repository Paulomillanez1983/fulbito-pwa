import { NextResponse, type NextRequest } from "next/server";
import { requirePrimaryAdmin } from "@/lib/admin-server";
import { intercambiarCodigoDeKick } from "@/lib/kick-live";

/**
 * Segundo paso: Kick vuelve con un codigo y aca se cambia por la autorizacion del canal.
 *
 * La respuesta tiene que ser `no-store`: el codigo es de un solo uso y no puede quedar en ninguna
 * cache. Y **no se muestra ningun secreto en pantalla** (a diferencia de YouTube, cuyo refresh
 * token hay que copiar a mano): Kick rota el token en cada uso, asi que se guarda en la base desde
 * aca mismo y no hay nada que copiar.
 */
export async function GET(request: NextRequest) {
  /* El codigo de Kick se cambia por el token del canal oficial: solo el administrador. */
  const acceso = await requirePrimaryAdmin();
  if (acceso.error) return acceso.error;

  const codigo = request.nextUrl.searchParams.get("code") ?? "";
  const estado = request.nextUrl.searchParams.get("state") ?? "";
  const esperado = request.cookies.get("kick_oauth_state")?.value ?? "";
  const verificador = request.cookies.get("kick_oauth_verifier")?.value ?? "";

  function responder(mensaje: string, estadoHttp: number) {
    const respuesta = new NextResponse(
      `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Canal de Kick</title></head>
<body style="background:#05070d;color:#f8f3e6;font-family:system-ui,sans-serif;padding:32px;line-height:1.5">
<h1 style="font-size:20px">${mensaje}</h1>
<p style="color:#9ca9bd">Podes cerrar esta ventana y volver a Fulbito.</p>
</body></html>`,
      { headers: { "Cache-Control": "no-store", "Content-Type": "text/html; charset=utf-8" }, status: estadoHttp }
    );
    respuesta.cookies.set("kick_oauth_state", "", { maxAge: 0, path: "/" });
    respuesta.cookies.set("kick_oauth_verifier", "", { maxAge: 0, path: "/" });
    return respuesta;
  }

  if (!codigo) return responder("Kick no devolvio el permiso del canal.", 400);
  // Sin este control, cualquiera podria pegar un codigo ajeno en esta direccion.
  if (!esperado || estado !== esperado) return responder("El permiso del canal no coincide con el que se pidio.", 400);
  if (!verificador) return responder("Falto el dato de seguridad del permiso (PKCE).", 400);

  try {
    await intercambiarCodigoDeKick({ codigo, origin: request.nextUrl.origin, verificador });
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : "No se pudo conectar el canal de Kick.";
    return responder(mensaje, 502);
  }

  return responder("Canal de Kick conectado", 200);
}
