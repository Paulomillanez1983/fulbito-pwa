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
/*
 * v38 (10/10/2026): LAS NAVEGACIONES DEJARON DE SER "LO GUARDADO PRIMERO".
 *
 * Que paso, y es la razon de subir esta version. El dueno lo dijo asi: "los ultimos cambios no les
 * llegan a todos; algunos usuarios tienen las actualizaciones y otros no". La causa estaba aca, en un
 * solo criterio: para una navegacion se servia PRIMERO la copia guardada y la red se pedia en paralelo
 * "para la proxima" (ver mas abajo el comentario viejo). Con eso, el telefono dibujaba el HTML ANTERIOR
 * al instante y -como cada HTML pide los archivos con el nombre que le corresponde- la persona veia una
 * version que ya no era la del servidor. La nueva recien aparecia en la visita siguiente; quien no
 * volvia a entrar quedaba clavado en la vieja, o peor, en una mezcla de HTML viejo con algun archivo
 * nuevo. De ahi que unos tuvieran la version nueva y otros la vieja.
 *
 * Ahora la navegacion -el HTML- va PRIMERO A LA RED, con un tope de tiempo corto
 * (ver `ESPERA_MAXIMA_NAVEGACION_MS`): lo que contesta el servidor es lo que se muestra, y solo si la
 * red no contesta o tarda se usa lo guardado. Los ARCHIVOS con hash de Next (`/_next/static/...`) siguen
 * saliendo de lo guardado a proposito: cambian de nombre en cada version, asi que un archivo viejo no le
 * puede "ganar" a uno nuevo -el HTML nuevo pide el suyo, y ese esta en la red-.
 *
 * Subir el nombre es lo que este archivo pide cuando se toca la estrategia: al activarse el service
 * worker nuevo, `limpiarCachesViejos` borra el cache anterior, asi que las copias viejas de las pantallas
 * se van solas y no queda nada mezclado.
 */
/*
 * v39 (18/10/2026): NINGUNA REDIRECCION PUEDE VOLVER A DEJAR LA APP SIN ABRIR.
 *
 * Que paso. La app instalada mostraba la pantalla del navegador "No se puede acceder a este sitio"
 * con ERR_FAILED, con el dominio perfectamente arriba. La causa no era el servidor: era este
 * archivo sirviendo una pantalla, y la cadena tenia cuatro eslabones:
 *
 *   1. `/` contestaba un 307 hacia `/app` cuando habia sesion (ver `middleware.ts` de ese momento).
 *   2. Al instalarse, esto guardaba `/` con `fetch("/")`, que SIGUE la redireccion: quedaba un 200
 *      guardado bajo la clave `/`, pero con la marca `redirected = true`.
 *   3. Al abrir la app, el pedido de red se hacia con el `Request` de la navegacion, cuyo modo de
 *      redireccion es `manual`. Con `manual` no se sigue el 307: vuelve una respuesta opaca, sin
 *      estado, que no sirve para dibujar. Entonces se usaba la copia guardada.
 *   4. Esa copia estaba marcada como redireccion, y una navegacion solo acepta eso si su modo es
 *      `follow`. Chrome lo convierte en error de red: ERR_FAILED.
 *
 * Y lo peor: como la navegacion falla ANTES de dibujar, el telefono no podia bajar este archivo
 * corregido. Quedaba trabado. Por eso, ademas de arreglar esto, la raiz dejo de redirigir: esa es
 * la parte que rescata a los telefonos que ya estan rotos (ver `middleware.ts`). Esta de aca evita
 * que vuelva a pasar, en cualquier ruta, para siempre.
 *
 * LAS TRES REGLAS QUE QUEDAN FIJADAS
 * ----------------------------------
 *   a. Las pantallas se piden SIEMPRE siguiendo redirecciones (`redirect: "follow"`). Un pedido de
 *      navegacion no puede reconstruirse con `new Request(request, ...)` -el constructor rechaza el
 *      modo `navigate`-, asi que se arma uno nuevo desde la direccion, con credenciales.
 *   b. Nada marcado como redireccion se guarda ni se sirve tal cual: `paraNavegar` lo reconstruye
 *      limpio. Y una respuesta que vino de otra direccion no se guarda bajo la direccion original.
 *   c. El manejador de navegaciones NUNCA rechaza. Antes, cualquier error terminaba en la pantalla
 *      del navegador con el dominio a la vista; ahora termina en la pantalla de "sin conexion",
 *      que es nuestra y se puede tocar.
 *
 * Subir el nombre del cache es parte del arreglo: al activarse, `limpiarCachesViejos` borra los
 * caches anteriores, asi que las copias envenenadas de `/` se van solas.
 */
const CACHE_NAME = "fulbito-arena-v41";

/*
 * CUANTO SE ESPERA A LA RED ANTES DE USAR LO GUARDADO EN UNA NAVEGACION (10/10/2026).
 *
 * Es un TOPE, no un objetivo: existe para que abrir la app nunca se quede colgado esperando a un
 * servidor que no contesta. Se elige POR ENCIMA del tiempo medido del HTML de /app -3,3 s en caliente y
 * hasta 6,7 s en la primera apertura del dia, segun el comentario del manejador de abajo-, para que lo
 * normal sea que gane la red. Con un tope mas corto que el render del servidor, el respaldo guardado le
 * ganaria a la version nueva y volveriamos justo al problema que esto arregla. Es "corto" en el sentido
 * que importa: acota la espera -una peticion colgada puede tardar 30 o 60 segundos-, no la hace instantanea.
 */
const ESPERA_MAXIMA_NAVEGACION_MS = 7000;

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
            /*
             * SE GUARDA LIMPIO O NO SE GUARDA (v39, 18/10/2026). Antes se guardaba `/` con un 200
             * que en realidad venia de una redireccion a `/app`; esa marca fue la que despues Chrome
             * rechazo al abrir la app. Si la respuesta viene de otra direccion, no se guarda con
             * esta clave: la pantalla de esa otra direccion se guarda cuando se visita sola.
             */
            if (!respuesta || !respuesta.ok || respuesta.redirected) return;
            const limpia = await paraNavegar(respuesta);
            if (limpia && limpia.ok) await cache.put(ruta, limpia);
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
    // Los archivos con hash de Next (`/_next/static/...`) entran por destino (script/style/imagen/font),
    // pero se dejan anotados tambien por ruta: son inmutables (el nombre cambia en cada version), asi que
    // guardarlos para siempre es seguro y no pueden tapar a un archivo nuevo.
    url.pathname.startsWith("/_next/static/") ||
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
    // Igual que en `shouldCache`: los archivos con hash de Next se reconocen tambien por ruta.
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/assets/")
  );
}

/**
 * LA PROMESA, O EL AVISO DE QUE SE PASO EL TIEMPO (10/10/2026).
 *
 * Sirve para que una navegacion no se quede colgada esperando a un servidor que no contesta: si la red
 * tarda mas que el tope, esto rechaza y quien llama usa el respaldo guardado. La peticion NO se cancela
 * -no hay `AbortController` aca a proposito-: si el servidor contesta despues, lo nuevo se guarda igual
 * para la proxima (ver `deLaRed` en el manejador de navegaciones).
 */
function conTope(promesa, ms) {
  return Promise.race([
    promesa,
    new Promise((_, rechazar) => {
      setTimeout(() => rechazar(new Error("tiempo de espera agotado")), ms);
    })
  ]);
}

/*
 * ESTADOS QUE NO PUEDEN TENER CUERPO. `new Response(cuerpo, { status })` revienta con ellos, asi
 * que se descartan antes de reconstruir nada. Tampoco sirven como pantalla.
 */
const ESTADOS_SIN_CUERPO = new Set([101, 204, 205, 304]);

/**
 * UNA RESPUESTA QUE SE LE PUEDE ENTREGAR A UNA NAVEGACION (v39, 18/10/2026).
 *
 * La regla del navegador es una sola y no admite excepciones: si una navegacion recibe una
 * respuesta marcada como redireccion y su modo de redireccion no es `follow`, es un error de red -
 * la pantalla del navegador con el dominio a la vista, que fue exactamente el "estamos caidos".
 *
 * Esto devuelve `null` para lo que no sirve como pantalla (redireccion no seguida, respuesta opaca,
 * estado sin cuerpo) y, si la respuesta viene de una redireccion ya seguida, la reconstruye sin la
 * marca. El cuerpo se copia tal cual y se quitan `content-encoding` y `content-length`: el cuerpo
 * ya viene decodificado, y dejar esas cabeceras lo corrompe al leerlo de nuevo.
 */
async function paraNavegar(respuesta) {
  if (!respuesta) return null;
  if (respuesta.type === "opaqueredirect" || respuesta.type === "opaque") return null;
  if (respuesta.status === 0) return null;
  if (ESTADOS_SIN_CUERPO.has(respuesta.status)) return null;
  if (!respuesta.redirected) return respuesta;

  const cuerpo = await respuesta.clone().arrayBuffer();
  const cabeceras = new Headers(respuesta.headers);
  cabeceras.delete("content-encoding");
  cabeceras.delete("content-length");

  return new Response(cuerpo, {
    status: respuesta.status,
    statusText: respuesta.statusText,
    headers: cabeceras
  });
}

/**
 * EL PEDIDO CON EL QUE SE PIDE UNA PANTALLA A LA RED (v39, 18/10/2026).
 *
 * No se puede hacer `new Request(request, { redirect: "follow" })`: el constructor rechaza los
 * pedidos con modo `navigate`, que es justo el de una navegacion. Se arma uno nuevo desde la
 * direccion. `redirect: "follow"` es lo que hace que un 307 del servidor termine en la pantalla
 * final en vez de en una respuesta opaca que no se puede dibujar; `credentials: "include"` mantiene
 * la sesion, que es de lo que depende toda la app.
 */
function pedidoDePantalla(request) {
  const acepta = request.headers.get("accept");
  return new Request(request.url, {
    method: "GET",
    headers: {
      accept: acepta || "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
    },
    credentials: "include",
    redirect: "follow",
    cache: "no-store"
  });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;

  /*
   * LAS RUTAS DE LOGIN NO SE INTERCEPTAN (20/10/2026).
   *
   * /auth/start contesta con un redirect a Supabase y de ahi a Google. El service worker arma su
   * propia respuesta para las navegaciones y, al recibir un redirect a otro origen, termina
   * sirviendo la pantalla de "sin conexion". Sintoma: tocar "Continuar con Google" no hacia nada y
   * la app caia en MODO OFFLINE. Estas navegaciones se dejan pasar tal cual a la red.
   */
  const ruta = new URL(request.url);
  if (ruta.origin === self.location.origin && ruta.pathname.startsWith("/auth/")) return;

  /*
   * LAS PANTALLAS (LAS NAVEGACIONES): LA RED PRIMERO, CON UN TOPE DE TIEMPO CORTO (v38, 10/10/2026).
   *
   * Esto ANTES era "lo guardado primero, y la red en paralelo": la pantalla guardada se dibujaba al
   * instante y la version nueva se pedia de fondo "para la proxima". Se eligio asi porque, medido en un
   * telefono real con la sesion abierta, el HTML de /app tarda 3,3 segundos (y hasta 6,7 la primera
   * apertura del dia) porque el servidor resuelve la sesion y trae los datos del club antes de mandar
   * una sola letra; con red primero, el usuario miraba una pantalla vacia todo ese rato.
   *
   * EL PROBLEMA QUE ESO TRAIA, y que el dueno reporto como "no le llega a todos": el HTML guardado es
   * el ANTERIOR, y pide los archivos (con hash) de SU momento. Resultado: en la primera visita despues
   * de cada despliegue se veia la version vieja -o una mezcla de HTML viejo con algun archivo nuevo-, y
   * la nueva recien en la siguiente. El que no volvia a entrar, quedaba en la vieja para siempre.
   *
   * AHORA: se pide el HTML a la red y se muestra lo que contesta -asi la navegacion SIEMPRE trae la
   * version nueva-; si la red no contesta o tarda mas que `ESPERA_MAXIMA_NAVEGACION_MS`, recien ahi se
   * usa lo guardado. El tope existe para que abrir la app nunca se quede colgado. Los archivos con hash
   * de Next (`/_next/static/...`) NO cambian de estrategia: siguen saliendo de lo guardado (ver mas
   * abajo), porque cambian de nombre en cada version y un archivo viejo no puede tapar a uno nuevo.
   */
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
        const candidatas = [await cache.match("/offline"), await cache.match("/"), await caches.match("/offline"), await caches.match("/")];
        /*
         * CADA CANDIDATA PASA POR `paraNavegar` (v39). Antes se devolvia la primera que existiera,
         * sin mirar como estaba guardada: si era una copia marcada como redireccion -lo que pasaba
         * con `/`-, el navegador la rechazaba igual y la pantalla de respaldo tampoco se veia. Un
         * respaldo que no se puede mostrar no es un respaldo.
         */
        for (const candidata of candidatas) {
          const limpia = await paraNavegar(candidata);
          if (limpia) return limpia;
        }
        return new Response(PAGINA_SIN_RED, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
      };

      /**
       * LA PANTALLA, PEDIDA COMO SE PIDE UNA PANTALLA (v39, 18/10/2026).
       *
       * Va con `pedidoDePantalla` -que sigue redirecciones- porque el pedido original de una
       * navegacion no las sigue, y era justo lo que dejaba la app sin abrir cuando `/` redirigia.
       *
       * Y se guarda SOLO si la respuesta es de esta misma direccion: guardar bajo `/` la pantalla
       * que vino de `/app` es lo que envenenaba la copia. Si el servidor redirige, esa pantalla se
       * guarda cuando se visita su propia direccion, no antes.
       */
      const pedirPantalla = async () => {
        try {
          const respuesta = await fetch(pedidoDePantalla(request));
          const limpia = await paraNavegar(respuesta);
          if (!limpia) return null;
          if (limpia.ok && !respuesta.redirected) {
            cache.put(request, limpia.clone()).catch(() => undefined);
          }
          return limpia;
        } catch {
          return null;
        }
      };

      /*
       * Las pantallas de transmision -y la entrada a la invitacion- van derecho a la red, SIN TOPE DE
       * TIEMPO. Esta explicado arriba: aca una version vieja significa salir al aire con la grafica vieja
       * o pagar con las reglas viejas, asi que se espera a la red todo lo que haga falta y solo si falla
       * se usa lo ultimo guardado. Es mas estricto que el resto de las navegaciones a proposito.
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
         * que se reconoce sin ambiguedad. A partir de v38 el resto de las navegaciones tambien va a la
         * red primero, pero ESTA es mas estricta: no tiene tope de tiempo, porque aca fallar con una
         * version vieja es pagar con las reglas viejas.
         */
        if (!siempreNueva && url.pathname === "/app" && url.searchParams.has("invite")) {
          siempreNueva = true;
        }
      } catch {
        siempreNueva = false;
      }
      if (siempreNueva) {
        const fresca = await pedirPantalla();
        if (fresca) return fresca;
        return (await paraNavegar(await cache.match(request))) || (await sinRed());
      }

      /*
       * EL RESTO DE LAS NAVEGACIONES: LA RED PRIMERO (10/10/2026).
       *
       * Es lo que hace que TODOS reciban la version nueva sin depender de entrar dos veces. La copia que
       * contesta el servidor es la que se dibuja, y ademas queda guardada para el caso de que despues no
       * haya red. Lo guardado es solo el respaldo.
       */
      const guardada = await cache.match(request);

      /*
       * LA RED CORRE IGUAL, AUNQUE SE CONTESTE CON LO GUARDADO.
       *
       * Si el tope de tiempo se cumple, se le devuelve a la persona lo guardado para que la app no quede
       * colgada; pero la peticion NO se cancela: cuando el servidor contesta (aunque sea tarde) la
       * pantalla nueva se guarda para la proxima. Y recien si se guardo bien se limpian los caches viejos.
       */
      const deLaRed = pedirPantalla();

      /*
       * `waitUntil` PUEDE NO ESTAR PERMITIDO (v39). Si el evento ya no esta activo, la llamada
       * lanza y -al estar dentro del manejador asincrono- tumbaria toda la navegacion. Envolverla
       * no cambia la estrategia: solo evita que un detalle del ciclo de vida deje la app sin abrir.
       * Si no se puede, no se limpian los caches viejos ahora; se limpian en la proxima.
       */
      try {
        event.waitUntil(deLaRed.then(() => limpiarCachesViejos()).catch(() => false));
      } catch {
        /* el evento ya no admite trabajo en segundo plano */
      }

      // Sin nada guardado no hay a que volver: se espera a la red (es el respaldo lo que falta, no la red).
      if (!guardada) {
        const fresca = await deLaRed;
        return fresca || (await sinRed());
      }

      // Con algo guardado, la red manda si contesta dentro del tope; si no, se usa lo guardado.
      try {
        const fresca = await conTope(deLaRed, ESPERA_MAXIMA_NAVEGACION_MS);
        if (fresca && fresca.ok) return fresca;
        return (await paraNavegar(guardada)) || (await sinRed());
      } catch {
        return (await paraNavegar(guardada)) || (await sinRed());
      }
    })()
      /*
       * LA ULTIMA RED DE SEGURIDAD (v39, 18/10/2026).
       *
       * Esto es lo que separa "no hay red" de "el dominio esta caido". Si el manejador rechaza, el
       * navegador no tiene nada que dibujar y muestra SU pantalla, con la direccion a la vista:
       * `ERR_FAILED`, que se lee como que Fulbito se cayo. Con este `catch`, cualquier falla
       * inesperada -incluida una que no preveiamos- termina en una pantalla nuestra, en castellano,
       * con un boton para reintentar. Nunca mas la pantalla del navegador.
       */
      .catch(
        () => new Response(PAGINA_SIN_RED, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } })
      )
    );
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
