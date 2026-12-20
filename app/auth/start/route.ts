import { NextResponse } from "next/server";
import { buildAndroidChromeIntentUrl } from "@/lib/external-browser";
import { detectInAppBrowser } from "@/lib/in-app-browser";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sanitizeInternalNext } from "@/lib/safe-next";
import type { AppRole } from "@/lib/types";

const publicRoles: AppRole[] = ["player", "captain", "venue_owner", "organizer", "professor"];

/**
 * ENTRAR CON GOOGLE DESDE FACEBOOK O INSTAGRAM (22/10/2026).
 *
 * Google no deja completar su login dentro de la ventana interna de Facebook o Instagram: corta con un
 * error tecnico que la persona no puede resolver. Por eso, cuando el pedido viene de esa ventana, en
 * vez de mandarlo a Google se lo pasa al navegador del telefono.
 *
 * El cambio es a proposito aca y no en la puerta de entrada: la app ya se puede ver desde cualquier
 * lado, y este salto ocurre recien cuando la persona decide entrar. La pagina de salida no advierte
 * nada; abre el navegador sola.
 */
function paginaDeSalida(destino: string, esAndroid: boolean, esIOS: boolean) {
  const intent = esAndroid ? buildAndroidChromeIntentUrl(destino) : "";
  /* En iPhone no hay forma oficial de abrir Safari desde una ventana interna. Este esquema es el que
     usan las webs para lograrlo; si el sistema no lo acepta, no pasa nada y queda el boton. */
  const safari = esIOS ? `x-safari-${destino}` : "";
  const salto = intent || safari || destino;

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Entrar a Fulbito Arena</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;
    background:#05070d;color:#f4f7fb;
    font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:center}
  main{width:min(420px,100%)}
  img{width:84px;height:84px;margin:0 auto 18px;display:block}
  h1{margin:0 0 10px;font-size:1.5rem;line-height:1.2;text-transform:uppercase;letter-spacing:.01em}
  p{margin:0;color:#a9b6c7;line-height:1.45}
  a{display:inline-flex;align-items:center;justify-content:center;width:100%;min-height:56px;
    margin-top:22px;border-radius:14px;background:linear-gradient(135deg,#fff0a6,#df8f12);
    color:#05070d;font-weight:800;text-decoration:none;font-size:1rem}
  .copia{margin-top:14px;color:#7d8b9c;font-size:.85rem}
  /* Si el navegador abre, la persona no llega a ver nada de esto. */
  .aviso{opacity:0;transition:opacity .25s ease}
  .aviso.visible{opacity:1}
</style>
</head>
<body>
<main>
  <img src="/assets/icon.svg" alt="">
  <h1>Entrá con Google</h1>
  <p>Te llevamos a tu navegador para completar el acceso.</p>
  <div class="aviso" id="aviso">
    <a href="${salto}" id="abrir">Abrir en el navegador</a>
    <p class="copia">Si no se abre, copiá el enlace y pegalo en Chrome o Safari.</p>
  </div>
</main>
<script>
  var salto = ${JSON.stringify(salto)};
  var destino = ${JSON.stringify(destino)};
  try { window.location.href = salto; } catch (e) {}
  setTimeout(function () { document.getElementById("aviso").classList.add("visible"); }, 900);
  document.getElementById("abrir").addEventListener("click", function (evento) {
    evento.preventDefault();
    window.location.href = salto;
  });
</script>
</body>
</html>`;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const roleParam = requestUrl.searchParams.get("role") as AppRole | null;
  const role = roleParam && publicRoles.includes(roleParam) ? roleParam : "player";
  const next = sanitizeInternalNext(requestUrl.searchParams.get("next"));
  const fallbackUrl = new URL(next, requestUrl.origin);
  const supabase = await createSupabaseServerClient();

  const browserInfo = detectInAppBrowser(request.headers.get("user-agent"));
  if (browserInfo.isInAppBrowser) {
    return new Response(paginaDeSalida(requestUrl.toString(), browserInfo.isAndroid, browserInfo.isIOS), {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store"
      }
    });
  }

  if (!supabase) {
    return NextResponse.redirect(fallbackUrl);
  }

  const callbackUrl = new URL("/auth/callback", requestUrl.origin);
  callbackUrl.searchParams.set("next", next);
  callbackUrl.searchParams.set("role", role);

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callbackUrl.toString()
    }
  });

  if (error || !data.url) {
    fallbackUrl.searchParams.set("auth", "google-error");
    return NextResponse.redirect(fallbackUrl);
  }

  return NextResponse.redirect(data.url);
}
