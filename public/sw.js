/*
 * El nombre del cache lleva version, y hay que SUBIRLA cada vez que se toca la estrategia de
 * guardado: al activarse un service worker nuevo, se borran todos los caches cuyo nombre no sea
 * este. Sin subirla, la version vieja y la nueva comparten el mismo cache y quedan mezcladas —que
 * es la forma mas silenciosa de que una app instalada muestre algo a medio actualizar.
 *
 *
 * v36: SEGUNDA RED DE SEGURIDAD PARA EL CARTEL DE ACTUALIZAR.
 *
 * El defecto de fondo estaba en la pantalla, no aca (ver `components/app-update-alert.tsx`): se recargaba
 * con una direccion con `?v=`, asi que el HTML nuevo quedaba guardado con ESA direccion y la direccion
 * limpia se quedaba con el viejo. La app instalada abre por la limpia, recibia el HTML viejo, y el cartel
 * de "hay una version nueva" volvia a salir. Para siempre.
 *
 * El arreglo de verdad es que la pantalla borre las pantallas guardadas antes de recargar. Subir el nombre
 * del cache es la red que queda por detras: al activarse un service worker nuevo, esto borra todos los
 * caches que no se llamen como este, asi que la copia vieja de la portada se va sola.
 */
/*
 * v37 (10/10/2026): LA ENTRADA A LA INVITACION DEJO DE SERVIRSE GUARDADA.
 *
 * Que paso, y es la razon de subir esta version. El dueno reviso el flujo de la invitacion en el
 * telefono y veia, una y otra vez, la version ANTERIOR de la pantalla: el boton de Mercado Pago
 * seguia abriendo la consola vieja. El codigo ya estaba desplegado y las pruebas en verde: la
 * pantalla no llegaba por el service worker. Con "lo guardado primero, la red en paralelo", la
 * primera visita despues de cada despliegue dibuja el HTML anterior, y ese HTML pide los archivos
 * anteriores. Es el mismo defecto que este archivo ya documenta para las pantallas de transmision,
 * y que aca se arregla igual: la entrada a la invitacion va derecho a la red (ver el `fetch`).
 *
 * Subir el nombre es lo que este archivo pide cuando se toca la estrategia de guardado: al
 * activarse el service worker nuevo, `limpiarCachesViejos` borra el cache anterior, asi que la
 * copia vieja de la pantalla de la invitacion se va sola y no queda mezclada con la nueva.
 */
const CACHE_NAME = "fulbito-arena-v37";

/*
 * LA PANTALLA QUE SE MUESTRA CUANDO NO SE PUEDE LLEGAR AL SERVIDOR.
 *
 * Nacio de un caso real y caro de diagnosticar: el canal abria la app instalada y veia
 * "No se puede acceder a este sitio - Es posible que la pagina web en https://fulbitoarena.com.ar no
 * funcione temporalmente". Esa pantalla es del NAVEGADOR, no nuestra: aparece cuando la peticion no se
 * puede completar y la app no tiene nada guardado para mostrar. Desde adentro parecia que el dominio se
 * habia caido, y no era eso.
 *
 * Con esto, en el mismo caso se ve algo nuestro, que dice que paso y ofrece reintentar. Nunca mas una
 * pantalla de error del navegador: la app se hace cargo.
 */
const PAGINA_SIN_RED = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fulbito | Sin conexión</title>
<style>
  :root { color-scheme: dark; }
  body {
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 0;
    min-height: 100vh;
    padding: 24px;
    background: #070b12;
    color: #fff8e6;
    font-family: Inter, system-ui, -apple-system, sans-serif;
    text-align: center;
  }
  main { max-width: 22rem; display: grid; gap: 10px; }
  img { width: 84px; height: 84px; margin: 0 auto; }
  h1 { margin: 0; font-size: 1.15rem; }
  p { margin: 0; color: #b9c6d6; font-size: .9rem; line-height: 1.5; }
  button {
    margin: 6px auto 0;
    min-height: 46px;
    padding: 0 22px;
    border: 1px solid rgba(241, 199, 91, .6);
    border-radius: 999px;
    background: #f1c75b;
    color: #06080d;
    font-size: .9rem;
    font-weight: 800;
  }
</style>
</head>
<body>
<main>
  <img src="/assets/icon-192.png" alt="Fulbito">
  <h1>No pudimos conectar con Fulbito</h1>
  <p>El teléfono no está llegando al servidor. Fijate la conexión (o cambiá de red) y volvé a intentar. El partido y los datos no se pierden.</p>
  <button onclick="location.reload()" type="button">Reintentar</button>
</main>
</body>
</html>`;

/*
 * LAS PANTALLAS DE TRANSMISION SE PIDEN SIEMPRE NUEVAS.
 *
 * Por que: son las unicas pantallas donde una version vieja del codigo hace dano de verdad. El resto de
 * la app puede abrir con la pantalla guardada y refrescarse sola unos segundos despues; pero el que esta
 * por transmitir no puede salir al aire con la grafica vieja sin enterarse -paso: se corrigio el cartel y
 * el resultado, y la pantalla sigo mostrando el cartel viejo durante dias porque el service worker
 * servia el HTML guardado y ese HTML pedia los archivos viejos-.
 *
 * Y no se pierde nada: estas pantallas necesitan internet para funcionar (sin red no hay transmision). Si
 * igual no hay red, se usa lo ultimo guardado.
 */
const PANTALLAS_SIEMPRE_NUEVAS = ["/transmitir", "/obs", "/overlay"];
const CORE_ASSETS = [
  "/",
  "/offline",
  "/manifest.webmanifest",
  "/assets/icon.svg",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  // Los iconos de los avisos: uno por tema, mas la pelota. Se guardan para que el aviso no
  // salga sin imagen si el telefono esta con mala conexion justo cuando llega. Si se agrega
  // un tema nuevo, hay que sumarlo acá y subir la version del cache.
  "/assets/notification-pelota.png?v=30",
  "/assets/notification-badge.png?v=30",
  "/assets/notification-pago.png?v=30",
  "/assets/notification-perfil.png?v=30",
  "/assets/notification-soporte.png?v=30",
  "/assets/notification-mensaje.png?v=30",
  "/assets/notification-cancha.png?v=30",
  "/assets/notification-tienda.png?v=30",
  "/assets/notification-gente.png?v=30",
  "/assets/notification-recordatorio.png?v=30",
  "/assets/notification-novedad.png?v=30",
  "/assets/fulbito-2026-official-ball.webp",
  "/assets/fulbito-live-channel-logo.jpg",
  // El nombre lleva version: la tarjeta vieja decia `fulbito-pwa.vercel.app` y las redes guardan la
  // vista previa por direccion, asi que el arreglo necesita una direccion nueva para verse.
  "/og-fulbito-arena-v2.jpg"
];

/*
 * AL INSTALAR SE GUARDA UNO POR UNO, NO "TODO O NADA".
 *
 * Antes esto guardaba todo de una sola vez -`addAll`-, que es atomico: si UNO solo de los veinte archivos tardaba
 * demasiado o se caia -y esto corre justo cuando la conexion suele estar peor, en medio de una
 * actualizacion- NO SE GUARDABA NINGUNO. Como ademas `activate` borraba los caches viejos, la app quedaba
 * SIN NADA guardado. Si en ese momento la red fallaba, la peticion no se podia completar y el navegador
 * mostraba SU pantalla de error con el dominio: "No se puede acceder a este sitio". Es exactamente lo que
 * reporto el canal, y explica tambien el "no es la primera vez".
 *
 * Ahora cada archivo se guarda por su cuenta: el que falla se guarda en otra apertura, sin arrastrar a los
 * demas. La app siempre conserva con que abrir.
 */
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.all(
        CORE_ASSETS.map(async (ruta) => {
          try {
            const respuesta = await fetch(ruta, { cache: "no-store" });
            if (respuesta && respuesta.ok) await cache.put(ruta, respuesta);
          } catch {
            // Este no se pudo guardar. No se cae la instalacion por uno: se guardara despues.
          }
        })
      );
    })()
  );
  self.skipWaiting();
});

/*
 * Y AL ACTIVARSE, LOS CACHES VIEJOS SE BORRAN SOLO SI LA VERSION NUEVA TIENE CON QUE ABRIR.
 *
 * Antes se borraban siempre. Con la version nueva a medio guardar -o vacia-, eso dejaba a la app sin
 * respaldo justo cuando la red estaba fallando. Es preferible abrir con la pantalla vieja que no abrir.
 */
async function limpiarCachesViejos() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const tieneConQueAbrir = Boolean(await cache.match("/offline")) || Boolean(await cache.match("/"));
    if (!tieneConQueAbrir) return false;
    const claves = await caches.keys();
    await Promise.all(claves.filter((clave) => clave !== CACHE_NAME).map((clave) => caches.delete(clave)));
    return true;
  } catch {
    return false;
  }
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      limpiarCachesViejos(),
      self.registration.navigationPreload?.disable?.().catch(() => undefined)
    ])
  );
  self.clients.claim();
});

function shouldCache(request, response) {
  if (request.method !== "GET") return false;
  if (!response || !response.ok) return false;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;

  return (
    request.destination === "style" ||
    request.destination === "script" ||
    request.destination === "image" ||
    request.destination === "font" ||
    url.pathname.startsWith("/assets/")
  );
}

/**
 * Si el pedido no es de los nuestros, el service worker NO lo toca.
 *
 * MEDIDO EN EL TELEFONO, y es un fallo que le puede pasar a cualquier usuario: el manejador
 * de abajo interceptaba TODO pedido GET, incluidos los que van a Supabase y a la propia API
 * (`/api/...`). Cuando el `fetch` del service worker fallaba por lo que fuera, la aplicacion
 * veia un `TypeError: Failed to fetch` con la red perfectamente sana: mismo sitio daba error
 * mientras Supabase contestaba.
 *
 * Un pedido que el service worker no necesita para nada no puede depender de que su propio
 * `fetch` salga bien. Se filtra aca y todo lo demas lo maneja el navegador, como si no
 * hubiera service worker.
 */
function esNuestro(request) {
  if (request.method !== "GET") return false;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }

  // Otro origen (Supabase, por ejemplo): nunca.
  if (url.origin !== self.location.origin) return false;

  // La API responde distinto en cada llamada y no se guarda nunca: que la maneje el navegador.
  if (url.pathname.startsWith("/api/")) return false;

  return (
    request.destination === "style" ||
    request.destination === "script" ||
    request.destination === "image" ||
    request.destination === "font" ||
    url.pathname.startsWith("/assets/")
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // LAS PANTALLAS: LO GUARDADO PRIMERO, Y LA RED EN PARALELO.
  //
  // Antes esto era red primero. Medido en un telefono real con la sesion abierta, el HTML de /app
  // tarda 3,3 segundos (y hasta 6,7 en la primera apertura del dia) porque el servidor tiene que
  // resolver la sesion y traer los datos del club antes de mandar una sola letra. Con red primero, el
  // usuario miraba una pantalla vacia todo ese rato aunque la pantalla ya estuviera guardada aca.
  //
  // Ahora la pantalla guardada se dibuja al instante y la version nueva se pide en paralelo y queda
  // guardada para la proxima. Si todavia no hay nada guardado (primera visita), se espera la red
  // como antes. El costo es que la primera pantalla puede mostrar datos de la ultima visita por unos
  // segundos: en un telefono, abrir al instante y refrescar despues es mejor que esperar en blanco.
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);

      /*
       * LO ULTIMO QUE SE RESPONDE CUANDO NO SE PUEDE LLEGAR AL SERVIDOR, EN ORDEN.
       *
       * Antes esto terminaba en `new Response("", { status: 504 })`: una respuesta vacia, que el navegador
       * muestra como SU pantalla de error -"No se puede acceder a este sitio", con el dominio a la vista-,
       * como si el sitio se hubiera caido. Por eso el canal lo vivia como un "error en dominio". Ahora se
       * responde, en orden: la pantalla de sin conexion, la portada guardada, y si no hay nada, una pagina
       * nuestra que explica que paso y ofrece reintentar. Siempre algo que la persona pueda leer y tocar.
       */
      const sinRed = async () => {
        const guardadas = [await cache.match("/offline"), await cache.match("/"), await caches.match("/offline"), await caches.match("/")];
        return (
          guardadas.find(Boolean) ||
          new Response(PAGINA_SIN_RED, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } })
        );
      };

      /*
       * Las pantallas de transmision van derecho a la red. Es la unica excepcion a "lo guardado primero",
       * y esta explicada arriba: aca una version vieja significa salir al aire con la grafica vieja.
       */
      let siempreNueva = false;
      try {
        const url = new URL(request.url);
        siempreNueva = PANTALLAS_SIEMPRE_NUEVAS.some(
          (ruta) => url.pathname === ruta || url.pathname.startsWith(`${ruta}/`)
        );
        /*
         * Y LA ENTRADA A LA INVITACION, PORQUE TERMINA EN UN PAGO (10/10/2026).
         *
         * Es la misma razon que las pantallas de transmision, con la plata de por medio: quien entra
         * por una invitacion termina activando Equipo Pro, asi que una version vieja del codigo no
         * es "un rato con la pantalla anterior", es pagar con las reglas viejas -y hoy, literalmente,
         * un boton que abria la pantalla equivocada-. La entrada trae `?invite=` en la direccion, asi
         * que se reconoce sin ambiguedad y no se toca ninguna otra navegacion de `/app`: el resto de
         * la app sigue abriendo al instante con lo guardado, que es lo que este archivo quiso cuidar.
         */
        if (!siempreNueva && url.pathname === "/app" && url.searchParams.has("invite")) {
          siempreNueva = true;
        }
      } catch {
        siempreNueva = false;
      }
      if (siempreNueva) {
        const fresca = await fetch(request)
          .then((respuesta) => {
            if (respuesta && respuesta.ok) cache.put(request, respuesta.clone()).catch(() => undefined);
            return respuesta;
          })
          .catch(() => null);
        return fresca || (await cache.match(request)) || (await sinRed());
      }

      const guardada = await cache.match(request);
      const deLaRed = fetch(request)
        .then((respuesta) => {
          if (respuesta && respuesta.ok) {
            cache.put(request, respuesta.clone()).catch(() => undefined);
            // Si la pantalla se guardo bien, ahora si se puede limpiar lo viejo (ver `limpiarCachesViejos`).
            event.waitUntil(limpiarCachesViejos());
          }
          return respuesta;
        })
        .catch(() => null);

      if (guardada) {
        event.waitUntil(deLaRed);
        return guardada;
      }

      const fresca = await deLaRed;
      return fresca || (await sinRed());
    })());
    return;
  }

  // Todo lo que no es un archivo nuestro pasa de largo, sin tocarlo.
  if (!esNuestro(request)) return;

  /*
   * LOS ARCHIVOS (estilos, imagenes, iconos): lo guardado primero, y si no esta, la red.
   *
   * El `catch` del final es importante: sin el, cuando la red falla la peticion se queda sin respuesta y el
   * navegador la da por caida -un archivo menos es una pantalla rota o, en una navegacion, la pantalla de
   * error del navegador-. Con el, se contesta "no disponible" y la pantalla que ya estaba sigue andando.
   */
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (shouldCache(request, response)) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined));
          }
          return response;
        })
        .catch(() => new Response("", { status: 504, statusText: "Sin conexion" }));
    })
  );
});

function readPushPayload(event) {
  if (!event.data) return {};

  try {
    return event.data.json();
  } catch {
    return { body: event.data.text() };
  }
}

// La presentacion del aviso es lo que decide si se ve como el de una app grande o
// como un cartel que la persona ignora. Lo que se manda desde el servidor manda:
// si el payload no lo trae, aca quedan los valores por defecto.
self.addEventListener("push", (event) => {
  const payload = readPushPayload(event);
  const title = payload.title || "Fulbito Arena";
  const tag = payload.tag || "fulbito-notification";
  const priority = payload.priority || "normal";

  const options = {
    body: payload.body || "Tenes una novedad en Fulbito.",
    icon: payload.icon || "/assets/notification-pelota.png?v=30",
    badge: payload.badge || "/assets/notification-badge.png?v=30",
    tag,
    data: { url: payload.url || "/", priority },
    // Un aviso que pide accion se queda en pantalla hasta que la persona lo vea.
    requireInteraction: Boolean(payload.requireInteraction),
    vibrate: Array.isArray(payload.vibrate) ? payload.vibrate : [140, 90, 140],
    // Botones para resolver sin abrir la app.
    actions: Array.isArray(payload.actions) ? payload.actions : [],
    // `renotify` sin etiqueta es un error del navegador: solo se activa si hay tag.
    renotify: Boolean(payload.renotify) && Boolean(tag)
  };

  event.waitUntil((async () => {
    await self.registration.showNotification(title, options);

    /**
     * EL GLOBO EN EL ICONO DE LA APP
     *
     * Un punto, para que se vea DESDE AFUERA del telefono, con la app cerrada. El numero
     * exacto lo pone la app cuando se abre y ya sabe cuantos avisos sin leer hay; aca no lo
     * sabemos (el service worker no tiene sesion), asi que se marca el punto: "hay algo", sin
     * inventar una cantidad.
     *
     * Todo envuelto: `setAppBadge` no existe en todos los aparatos. Un globo que no se puede
     * actualizar no puede romper el aviso, que es lo importante.
     */
    try {
      if (typeof self.navigator?.setAppBadge === "function") await self.navigator.setAppBadge();
    } catch {
      /* el aparato no lo permite */
    }
  })());
});

// El navegador rota la suscripcion cada tanto (por ejemplo al actualizarse).
// Sin este manejador la direccion vieja queda guardada, el envio empieza a
// devolver 410 y la persona deja de recibir avisos sin enterarse.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const configResponse = await fetch("/api/push/subscribe");
        const config = await configResponse.json();
        if (!config || !config.publicKey) return;

        const subscription = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: config.publicKey
        });

        // `toJSON()` devuelve exactamente { endpoint, keys: { p256dh, auth } },
        // que es lo que espera la ruta.
        await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(subscription.toJSON())
        });
      } catch {
        // Si falla, la persona puede volver a activar los avisos desde la app.
      }
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  // "Despues" quiere decir "lo vi y no quiero abrir nada": se cierra y se termina.
  // Tratarlo como un error o abrir la app igual es lo que hace que la gente deje de
  // tocar los botones.
  const dismissAction = event.action === "later" || event.action === "dismiss";
  event.notification.close();
  if (dismissAction) return;

  const targetUrl = event.notification.data?.url || "/";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      const url = new URL(targetUrl, self.location.origin).toString();

      for (const client of clientList) {
        if ("focus" in client && client.url === url) return client.focus();
      }

      return clients.openWindow(url);
    })
  );
});

/*
 * EL AVISO DE "HAY UNA VERSION NUEVA" LE PIDE AL SERVICE WORKER QUE NO ESPERE.
 *
 * Cuando la persona toca "Actualizar ahora" (ver `components/app-update-alert.tsx`), la pantalla le manda
 * este mensaje: si hay un service worker nuevo esperando turno, se activa ya -sin esperar a que se cierren
 * todas las ventanas de la app, que es lo que hace por defecto y puede no pasar nunca en un telefono-. Y
 * aprovecha para borrar los caches viejos, para que lo que se cargue despues no venga mezclado.
 *
 * La recarga la hace la pantalla, no el service worker: asi el usuario ve que la app se esta actualizando.
 */
self.addEventListener("message", (event) => {
  const tipo = event.data?.type;
  if (tipo === "SALTAR_ESPERA") {
    self.skipWaiting();
    return;
  }
  if (tipo === "LIMPIAR_CACHE") {
    event.waitUntil(
      caches
        .keys()
        .then((claves) => Promise.all(claves.map((clave) => caches.delete(clave))))
        .catch(() => undefined)
    );
  }
});
