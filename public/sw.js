/*
 * El nombre del cache lleva version, y hay que SUBIRLA cada vez que se toca la estrategia de
 * guardado: al activarse un service worker nuevo, se borran todos los caches cuyo nombre no sea
 * este. Sin subirla, la version vieja y la nueva comparten el mismo cache y quedan mezcladas —que
 * es la forma mas silenciosa de que una app instalada muestre algo a medio actualizar.
 */
const CACHE_NAME = "fulbito-arena-v34";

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

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))),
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
       * Las pantallas de transmision van derecho a la red. Es la unica excepcion a "lo guardado primero",
       * y esta explicada arriba: aca una version vieja significa salir al aire con la grafica vieja.
       */
      let siempreNueva = false;
      try {
        const url = new URL(request.url);
        siempreNueva = PANTALLAS_SIEMPRE_NUEVAS.some(
          (ruta) => url.pathname === ruta || url.pathname.startsWith(`${ruta}/`)
        );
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
        return fresca || (await cache.match(request)) || (await caches.match("/offline")) || new Response("", { status: 504 });
      }

      const guardada = await cache.match(request);
      const deLaRed = fetch(request)
        .then((respuesta) => {
          if (respuesta && respuesta.ok) {
            cache.put(request, respuesta.clone()).catch(() => undefined);
          }
          return respuesta;
        })
        .catch(() => null);

      if (guardada) {
        event.waitUntil(deLaRed);
        return guardada;
      }

      const fresca = await deLaRed;
      return fresca || (await caches.match("/offline")) || new Response("", { status: 504 });
    })());
    return;
  }

  // Todo lo que no es un archivo nuestro pasa de largo, sin tocarlo.
  if (!esNuestro(request)) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (shouldCache(request, response)) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined));
        }
        return response;
      });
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
