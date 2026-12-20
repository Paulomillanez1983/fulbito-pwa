import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { getSupabaseEnv } from "@/lib/supabase/config";

/*
  LA APP INSTALADA ARRANCA EN `/` SIN REDIRIGIR (18/10/2026)
  ==========================================================

  QUE PASO, MEDIDO EN EL TELEFONO
  -------------------------------
  La app instalada abria en `https://fulbitoarena.com.ar/` y mostraba la pantalla del navegador
  "No se puede acceder a este sitio" con `ERR_FAILED`. El dominio estaba perfecto: los archivos
  (`/assets/...`) cargaban y el servidor contestaba 200 a todo. Solo fallaban las NAVEGACIONES, que
  son justo las que pasan por el service worker.

  La cadena, eslabon por eslabon:

    1. La raiz hacia `redirect("/app")` cuando habia sesion. O sea: `/` contestaba un 307, no una
       pantalla.
    2. Al instalarse, el service worker guardaba `/` con `fetch("/")`, que SIGUE la redireccion:
       quedaba un 200 guardado bajo la clave `/`, pero con la marca `redirected = true` y la
       direccion final `/app`.
    3. Al abrir la app, el service worker pedia `/` con el pedido de navegacion original, cuyo modo
       de redireccion es `manual`. Con `manual`, `fetch` no sigue el 307: devuelve una respuesta
       opaca, sin estado. No sirve para dibujar, asi que caia en la copia guardada.
    4. Esa copia estaba marcada como redireccion. La regla del navegador es terminante: una
       navegacion solo acepta eso si su modo es `follow`. No lo era. Chrome lo convierte en error de
       red y muestra SU pantalla: `ERR_FAILED`.

  Por que le paso a mucha gente y no a todos: el 307 solo ocurre con sesion iniciada. Quien nunca
  inicio sesion en ese telefono guardo un `/` limpio y no se entero. Quien si, quedo con la copia
  envenenada. Y como la navegacion falla ANTES de dibujar, ese telefono tampoco podia bajar la
  version nueva del service worker: quedaba trabado para siempre. Ese es el "estamos caidos".

  POR QUE SE ARREGLA ACA Y NO SOLO EN EL SERVICE WORKER
  -----------------------------------------------------
  Arreglar el service worker es necesario pero NO alcanza: el que esta roto en los telefonos es el
  VIEJO, y para reemplazarlo el telefono tendria que abrir la app... que es lo que no abre. Un
  arreglo que dependa de que el cliente roto se actualice solo no es un arreglo: es una esperanza.

  La unica forma de rescatar a esos telefonos es que la red deje de contestar un 307 en la entrada.
  Con `rewrite`, la raiz contesta 200 con la pantalla de la app y la direccion sigue siendo `/`: el
  service worker viejo recibe un 200 normal, lo sirve, la app abre, y en esa misma apertura
  `reg.update()` (ver `components/service-worker-register.tsx`) baja el service worker corregido.
  Se cura solo, sin reinstalar, sin borrar datos y sin que la persona haga nada.

  POR QUE `rewrite` Y NO OTRA COSA
  --------------------------------
  - No cambia la direccion: la app sigue viviendo en `/`, que es el `start_url` del manifest.
  - Conserva la query: `/?tab=venues` o `/?join=...` llegan igual a la pantalla que los interpreta.
  - No toca a quien no tiene sesion: el que entra por primera vez sigue viendo la portada y el
    desvio a WhatsApp para abrir en el navegador de verdad (ver `app/page.tsx`), que es una
    proteccion que no queremos perder.
  - `/app` nunca redirige a `/`, asi que no hay rebote posible.

  POR QUE EN `proxy.ts` Y NO EN UN `middleware.ts`
  ------------------------------------------------
  Next 16 renombro esta pieza: el archivo es `proxy.ts` y tener los dos hace fallar el build
  ("Both middleware file and proxy file are detected"). Este proyecto ya usa `proxy.ts` para
  refrescar la sesion de Supabase, asi que la raiz se resuelve aca, donde ya estan los datos de
  sesion. No se crea un archivo nuevo.

  El service worker, ademas, se corrigio para que ninguna redireccion pueda volver a romper una
  navegacion (ver `public/sw.js`, v39). Esta pieza rescata a los que ya estan rotos; esa evita que
  vuelva a pasar.
*/

/* Los parametros con los que alguien entra pidiendo una pantalla concreta. Es la misma lista que
   antes vivia en `app/page.tsx`; se mueve aca para que esa pagina pueda ser estatica. */
const PARAMS_DE_ENTRADA = [
  "join",
  "team",
  "invite",
  "friendly",
  "friendlyMatch",
  "match",
  "payment",
  "subscription",
  "start",
  "tab"
];

function pidePantallaDeLaApp(url: NextRequest["nextUrl"]) {
  return PARAMS_DE_ENTRADA.some((clave) => Boolean(url.searchParams.get(clave)));
}

function tieneCookieDeSesion(request: NextRequest) {
  return request.cookies.getAll().some((cookie) => cookie.name.startsWith("sb-"));
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const env = getSupabaseEnv();

  if (!env.configured || !env.url || !env.key) return response;

  /*
    LA PORTADA ES CACHEABLE (20/10/2026).

    Antes, `proxy` consultaba la sesion de Supabase en CADA pedido, incluido el de alguien que
    nunca inicio sesion y que llega desde Google o desde un link de WhatsApp. Eso tiene dos costos:
    un viaje de red al servicio de auth antes de dibujar nada, y una respuesta que ya no se puede
    guardar en el CDN.

    Dos cambios:

    1. Si no hay NINGUNA cookie de Supabase (`sb-...`), no hay sesion posible: se contesta sin
       consultar. El que no tiene cuenta -la mayoria del trafico que entra por buscadores- recibe
       la portada cacheada.
    2. La entrada con intencion (`/?start=venues`, `/?join=...`) se resuelve aca con un REWRITE y
       no con un redirect. El rewrite contesta 200 y por eso no puede volver a envenenar el cache
       del service worker, que fue la causa del "sitio caido" del 18/10.
  */
  if (request.nextUrl.pathname === "/" && pidePantallaDeLaApp(request.nextUrl)) {
    const destino = request.nextUrl.clone();
    destino.pathname = "/app";
    const reescrito = NextResponse.rewrite(destino);
    response.cookies.getAll().forEach((cookie) => reescrito.cookies.set(cookie));
    return reescrito;
  }

  if (!tieneCookieDeSesion(request)) return response;

  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      }
    }
  });

  const { data } = await supabase.auth.getUser();

  /* Una marca por dia de "esta persona entro": cookie fa-act + RPC que se auto-limita en la base. */
  if (data?.user && !request.cookies.get("fa-act")?.value) {
    try {
      await supabase.rpc("registrar_mi_actividad");
      response.cookies.set("fa-act", "1", { maxAge: 60 * 60 * 24, sameSite: "lax", path: "/" });
    } catch {
      /* que la marca de actividad nunca rompa una navegacion */
    }
  }

  /*
    LA ENTRADA DE LA APP: SESION + RAIZ = PANTALLA, NO REDIRECCION.

    La condicion es el usuario de verdad, no la simple presencia de una cookie: una cookie vencida
    tambien existe, y reescribir con ella mostraria la app a alguien que ya no tiene sesion. Con la
    respuesta de `getUser()` no hay duda.

    Las cookies que Supabase acaba de refrescar se copian al rewrite para que el navegador las
    guarde en esta misma respuesta. NO se copian las demas cabeceras a proposito: la respuesta de
    `NextResponse.next()` lleva marcas internas de Next -entre ellas la que significa "segui con la
    ruta original"- que, sobre un rewrite, lo convertiran otra vez en un `next()` y la reescritura
    no pasaria.
  */
  if (data?.user && request.nextUrl.pathname === "/") {
    const destino = request.nextUrl.clone();
    destino.pathname = "/app";
    const reescrito = NextResponse.rewrite(destino);
    response.cookies.getAll().forEach((cookie) => reescrito.cookies.set(cookie));
    return reescrito;
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|assets|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|txt|xml|webmanifest)$).*)"
  ]
};
