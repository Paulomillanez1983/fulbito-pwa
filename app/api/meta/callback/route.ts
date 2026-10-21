import { NextResponse } from "next/server";

/**
 * RETORNO DEL DIÁLOGO DE META (21/10/2026).
 *
 * Meta exige una URI de redireccionamiento registrada para autorizar la app con permisos nuevos.
 * Esta ruta solo devuelve una página mínima que muestra el token que llega en el fragmento de la URL.
 *
 * El fragmento (`#access_token=…`) NUNCA viaja al servidor: lo lee el navegador. Por eso esta ruta no
 * guarda, registra ni reenvía nada. La página es `noindex` y no tiene enlaces.
 *
 * Es una herramienta de puesta en marcha, no parte del producto: una vez que el token queda guardado
 * en las variables de entorno, esta ruta deja de usarse.
 */
export function GET() {
  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex,nofollow">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Autorización de Meta · Fulbito Arena</title>
<style>
  body{font-family:system-ui,Segoe UI,sans-serif;background:#07130d;color:#f2fff7;margin:0;padding:40px 20px}
  main{max-width:760px;margin:0 auto}
  h1{font-size:22px;margin:0 0 8px}
  p{color:#a8c3b6;font-size:15px;line-height:1.6}
  textarea{width:100%;height:120px;margin-top:16px;padding:12px;border-radius:10px;border:1px solid #2a4a3a;background:#0d2118;color:#f2fff7;font-family:ui-monospace,Consolas,monospace;font-size:12px}
  code{background:#0d2118;padding:2px 6px;border-radius:6px}
</style>
</head>
<body>
<main>
  <h1>Autorización recibida</h1>
  <p>Si ves un token abajo, la app quedó autorizada. Copialo y guardalo en las variables de entorno; esta página no lo envía a ningún servidor.</p>
  <textarea id="salida" readonly placeholder="Esperando el token…"></textarea>
  <p>Si el cuadro queda vacío, el diálogo no devolvió token: volvé al panel de Meta y repetí la autorización.</p>
</main>
<script>
  var hash = window.location.hash.replace(/^#/, "");
  var datos = new URLSearchParams(hash);
  var token = datos.get("access_token");
  var expira = datos.get("expires_in");
  if (token) {
    document.getElementById("salida").value = token + (expira ? "\\n\\nexpira en " + expira + " segundos" : "");
  }
  history.replaceState(null, "", window.location.pathname);
</script>
</body>
</html>`;

  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow"
    }
  });
}
