import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const root = process.cwd();
const require = createRequire(import.meta.url);

/** La tarjeta generica de la app. El nombre lleva version: ver el porque en `lib/site.ts`. */
const TARJETA = "public/og-fulbito-arena-v2.jpg";

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/**
 * La version del nombre del cache del service worker.
 *
 * Se lee del archivo en vez de clavarla en cada prueba: la version SUBE cada vez que cambia la
 * estrategia de guardado -y con ella suben las pruebas que la nombran-, asi que un numero escrito a
 * mano solo lograba que arreglar el service worker rompiera cuatro guardas.
 */
function versionDelCache(sw) {
  const version = sw.match(/const CACHE_NAME = "fulbito-arena-v(\d+)";/);
  assert.ok(version, "el nombre del cache tiene que llevar version: es lo que borra la copia vieja al activarse");
  return Number(version[1]);
}

describe("vista previa del enlace en las redes", () => {
  const card = read("scripts/og-card.html");
  const generator = read("scripts/generate-og-card.mjs");
  const layout = read("app/layout.tsx");
  const site = read("lib/site.ts");

  it("la tarjeta se arma con los activos reales de la app", () => {
    // Antes salia de `public/brand-reference.png`: una maqueta con otro logo (decia "FULBITO")
    // y pantallas que no existen en la app. Era lo primero que veia alguien al recibir el
    // enlace, y no se parecia a lo que iba a encontrar al abrirlo.
    assert.match(card, /src="\.\.\/public\/assets\/icon\.svg"/);
    assert.match(card, /<h1>Fulbito Arena<\/h1>/);
    assert.match(card, /Torneos barriales con experiencia de juego/);
    // Y ya no se recorta una imagen de partida: la tarjeta se dibuja desde el HTML con los
    // activos de la app.
    const generador = read("scripts/generate-brand-assets.ps1");
    assert.match(generador, /generate-og-card\.mjs/);
    assert.doesNotMatch(generador, /FromFile/);
  });

  it("sale en la medida que piden las redes y con el peso que acepta WhatsApp", async () => {
    // WhatsApp descarta las vistas previas pesadas: la misma tarjeta en PNG pesaba 420 KB y
    // este archivo, en JPEG, queda abajo de 100 KB.
    const sharp = require("sharp");
    const destino = join(root, TARJETA);
    const { size } = statSync(destino);
    const { width, height } = await sharp(destino).metadata();
    assert.equal(width, 1200);
    assert.equal(height, 630);
    assert.ok(size < 300 * 1024, `la tarjeta pesa ${Math.round(size / 1024)} KB`);
    // Y el generador tiene que seguir cuidando esas dos cosas por su cuenta.
    assert.match(generator, /width: 1200, height: 630/);
    assert.match(generator, /info\.size > 300 \* 1024/);
  });

  it("el fondo decorativo no vuelve a pesar como un PNG de 1,8 MB", () => {
    // Estaba al 12% de opacidad detras de toda la app y pesaba 1885 KB en PNG. En WebP
    // queda en 106 KB y a esa opacidad no se distingue. Esta prueba cuida las dos cosas:
    // que la hoja lo pida y que el archivo siga siendo liviano.
    const globals = read("app/globals.css");
    assert.match(globals, /url\("\/brand-reference\.webp"\)/);
    assert.doesNotMatch(globals, /brand-reference\.png/);
    const { size } = statSync(join(root, "public/brand-reference.webp"));
    assert.ok(size < 200 * 1024, `el fondo pesa ${Math.round(size / 1024)} KB`);
  });

  it("el enlace pelado y los compartidos muestran esa tarjeta", () => {
    // El nombre lleva version a proposito: las redes guardan la vista previa por direccion, asi que
    // rehacer el archivo con el mismo nombre no cambia nada de lo que ve el que ya lo compartio.
    // Estas dos lineas se actualizan juntas cuando la tarjeta se rehace (ver `lib/site.ts`).
    assert.match(layout, /url: "\/og-fulbito-arena-v2\.jpg",\s*\n\s*width: 1200,\s*\n\s*height: 630,/);
    assert.match(layout, /images: \["\/og-fulbito-arena-v2\.jpg"\]/);
    assert.match(site, /export const defaultSocialImageUrl = `\$\{siteUrl\}\/og-fulbito-arena-v2\.jpg`;/);
    // Y ninguna referencia puede quedar apuntando al archivo viejo: una sola que se olvide y ese
    // enlace —el de la app, el del dialogo de instalacion, el que precarga el service worker—
    // sigue mostrando `fulbito-pwa.vercel.app`.
    for (const fuente of ["app/layout.tsx", "lib/site.ts", "app/manifest.ts", "public/sw.js"]) {
      assert.doesNotMatch(
        read(fuente),
        /og-fulbito-arena\.jpg/,
        `${fuente} sigue apuntando a la tarjeta sin el arreglo del dominio`
      );
    }
    // Y el dominio impreso en la tarjeta NO se escribe a mano en la plantilla: se inyecta desde
    // `lib/site.ts`, que es lo unico que impide que una direccion vieja quede impresa en una imagen
    // y nadie lo note, porque una imagen mal no falla: se ve perfecta y manda al lugar equivocado.
    //
    // Se mira el `span` y no todo el archivo a proposito: el comentario de arriba cuenta cual era
    // la direccion vieja, y ese recuerdo vale la pena conservarlo.
    assert.match(card, /<span class="where">__DOMINIO__<\/span>/);
    assert.match(generator, /__DOMINIO__/);
    assert.match(generator, /export const siteUrl = "\(\[\^"\]\+\)"/);

    // Y lo mismo para las otras dos familias de tarjetas (la de "Sos profe" y las de puesto), que
    // imprimian el dominio correcto pero escrito a mano. Hoy no tenian el problema; el riesgo era
    // exactamente el mismo, y por eso ahora las tres leen el dominio de `lib/site.ts`.
    for (const otro of ["scripts/renderizar-og-profes.mjs", "scripts/renderizar-og-puestos.mjs"]) {
      const fuente = read(otro);
      assert.match(fuente, /dominioPublico/, `${otro} no lee el dominio de lib/site.ts`);
      assert.match(fuente, /\$\{dominio\}/, `${otro} no imprime el dominio leido`);
      assert.doesNotMatch(fuente, /vercel\.app/, `${otro} tiene el dominio viejo escrito`);
    }
    // Nada puede volver a apuntar a las maquetas viejas: ni la metadata, ni los compartidos,
    // ni el dialogo de instalacion de Android (que tambien las mostraba).
    for (const fuente of [
      "app/layout.tsx",
      "lib/site.ts",
      "app/manifest.ts",
      "public/sw.js",
      // Estas dos arman la vista previa de un partido o una invitacion compartida y tenian la
      // maqueta como respaldo cuando el partido no tiene foto.
      "app/f/[code]/og.webp/route.ts",
      "app/i/[code]/og.webp/route.ts"
    ]) {
      assert.doesNotMatch(read(fuente), /og-image\.jpg/, `${fuente} sigue apuntando a la vista previa vieja`);
      assert.doesNotMatch(read(fuente), /social-preview\.png/, `${fuente} sigue apuntando a la maqueta vieja`);
    }
    assert.match(read("app/manifest.ts"), /src: "\/og-fulbito-arena-v2\.jpg",\s*\n\s*sizes: "1200x630",\s*\n\s*type: "image\/jpeg",\s*\n\s*form_factor: "wide"/);
  });
});

describe("la app instalada se actualiza sola (y la transmision, siempre)", () => {
  const sw = read("public/sw.js");

  it("las pantallas de transmision se piden siempre nuevas, no guardadas", () => {
    /*
      EL CASO QUE LO PROVOCO: "no veo ninguno de los cambios".
 
      Se corrigio el cartel y el resultado, y la pantalla siguio mostrando lo viejo. La causa no era el
      deploy: era el service worker. Para todas las pantallas usa "lo guardado primero" (abre al instante y
      refresca despues), pero el HTML guardado pide los archivos de SU momento, asi que una pantalla de
      transmision podia arrancar el partido con la grafica vieja sin que nadie se enterara.
 
      En estas pantallas eso es lo peor que puede pasar, y no se pierde nada con pedirlas a la red: sin
      internet no hay transmision posible. Si no hay red, se usa lo ultimo guardado.
    */
    assert.match(sw, /const PANTALLAS_SIEMPRE_NUEVAS = \["\/transmitir", "\/obs", "\/overlay"\];/);
    assert.match(sw, /siempreNueva = PANTALLAS_SIEMPRE_NUEVAS\.some\(/);
    assert.match(sw, /if \(siempreNueva\) \{/);
    // Y si no hay red, se usa lo ultimo guardado -o, en el peor caso, una pantalla propia. Nunca una
    // respuesta vacia, que el navegador muestra como su error de dominio (ver el caso de la app instalada).
    // v39: lo guardado se entrega normalizado. Si la copia viniera marcada como redireccion,
    // Chrome la rechaza en una navegacion, y el respaldo dejaria de ser respaldo.
    assert.match(sw, /return \(await paraNavegar\(await cache\.match\(request\)\)\) \|\| \(await sinRed\(\)\);/);
    // Y el cache sube de version: al activarse el service worker nuevo se borra todo lo guardado viejo
    // (sin eso, la version vieja y la nueva comparten cache y quedan mezcladas).
    // v36: ademas deja atras la copia vieja de la portada, que era la que hacia volver el cartel de
    // actualizar (ver la prueba de la actualizacion que se aplica de verdad).
    // v37 (10/10/2026): la entrada a la invitacion dejo de servirse guardada, porque una version
    // vieja de esa pantalla significa pagar con las reglas viejas. Subir el nombre es lo que borra
    // la copia anterior al activarse el service worker nuevo.
    // v38 (10/10/2026): las NAVEGACIONES dejaron de servirse guardadas primero y ahora van a la red
    // primero, con un tope de tiempo y lo guardado como respaldo. Subir el nombre borra la copia vieja
    // de cada pantalla al activarse el service worker nuevo, que es lo que impide que quede mezclada.
    // v40 y v41 (18-22/10/2026): el service worker deja pasar `/auth` y el login con Google vuelve a
    // funcionar; cada subida borra la copia vieja al activarse. Por eso la prueba no clava un numero
    // -que hay que editar en cada subida y no protege nada-, sino que exige que la version NO BAJE.
    assert.ok(versionDelCache(sw) >= 41, `el cache quedo en v${versionDelCache(sw)}: subir la version es lo que borra la copia vieja`);
  });

  it("las navegaciones van a la red primero, con tope de tiempo y lo guardado como respaldo", () => {
    /*
      EL CASO QUE LO PROVOCO: "a algunos usuarios les llega la actualizacion y a otros no".

      Con "lo guardado primero, y la red en paralelo", la primera visita despues de cada despliegue
      dibujaba el HTML ANTERIOR (y ese HTML pide sus propios archivos), asi que la version nueva recien
      aparecia en la visita siguiente. Ahora la navegacion va derecho a la red: la copia que contesta el
      servidor es la que se muestra. Lo guardado queda solo como respaldo, para cuando la red no contesta
      o tarda mas que el tope -que es lo que evita que abrir la app quede colgado-.

      Los archivos con hash de Next (`/_next/static/...`) NO cambian de estrategia: siguen saliendo de lo
      guardado, porque cambian de nombre en cada version y un archivo viejo no puede tapar a uno nuevo.
    */
    // El tope de tiempo existe y se usa en el camino de navegacion.
    assert.match(sw, /const ESPERA_MAXIMA_NAVEGACION_MS = \d+;/);
    assert.match(sw, /function conTope\(promesa, ms\)/);
    assert.match(sw, /await conTope\(deLaRed, ESPERA_MAXIMA_NAVEGACION_MS\)/);
    // La red se pide primero y lo guardado es el respaldo (no al reves).
    const navegacion = sw.slice(sw.indexOf('if (request.mode === "navigate")'), sw.indexOf("// Todo lo que no es un archivo nuestro"));
    // v39: la pantalla se pide con un pedido propio que SIGUE redirecciones. El pedido original de
    // una navegacion no las sigue, y por eso un 307 del servidor terminaba en una respuesta opaca
    // que no se puede dibujar: el ERR_FAILED de la app instalada.
    assert.match(navegacion, /const deLaRed = pedirPantalla\(\);/);
    assert.match(navegacion, /const guardada = await cache\.match\(request\);/);
    assert.match(sw, /redirect: "follow"/);
    // Y el respaldo guardado se devuelve cuando la red no contesta a tiempo, siempre normalizado.
    assert.match(navegacion, /return \(await paraNavegar\(guardada\)\) \|\| \(await sinRed\(\)\);/);
    // Los archivos con hash de Next siguen reconociendose para servirse de lo guardado.
    assert.match(sw, /url\.pathname\.startsWith\("\/_next\/static\/"\)/);
  });

  it("la version del codigo se ve en la pantalla y en el HTML", () => {
    /*
      Para que "no veo los cambios" deje de ser una discusion: la pantalla muestra que version esta
      corriendo, y la pagina la publica en su metadata (una etiqueta invisible), asi que se puede saber
      desde afuera que build esta sirviendo produccion.
    */
    const pagina = read("app/transmitir/[id]/page.tsx");
    assert.match(pagina, /other: \{ "fulbito-version": versionDelCodigo\(\) \}/);
    assert.match(pagina, /version=\{versionDelCodigo\(\)\}/);
    // La version sale de un solo lugar: la usan esta pantalla, el layout y el aviso de "hay una version
    // nueva". Antes estaba copiada aca adentro, y dos copias del mismo dato terminan diciendo cosas
    // distintas.
    assert.match(pagina, /import \{ versionDelCodigo \} from "@\/lib\/version";/);
    assert.doesNotMatch(pagina, /process\.env\.VERCEL_GIT_COMMIT_SHA/);
    assert.match(read("lib/version.ts"), /process\.env\.VERCEL_GIT_COMMIT_SHA/);
    assert.match(read("components/phone-broadcast.tsx"), /data-version=\{version\}/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar__version \{/);
  });
});

describe("boton para descargar la app en el telefono", () => {
  const boton = read("components/install-app-button.tsx");
  const portada = read("components/home-boot-shell.tsx");
  const arranque = read("components/arena-experience-loader.tsx");
  const menu = read("components/user-menu.tsx");
  const critico = read("app/critical.css");
  const globals = read("app/globals.css");

  it("se ve en la portada del servidor y en la del arranque", () => {
    // El componente ya existia y no estaba puesto en ninguna pantalla: por eso no habia forma
    // de descargar la app desde el enlace.
    assert.match(portada, /import \{ InstallAppButton \} from "@\/components\/install-app-button";/);
    assert.match(arranque, /import \{ InstallAppButton \} from "@\/components\/install-app-button";/);
    assert.match(portada, /<InstallAppButton variant="hero" \/>/);
    assert.match(arranque, /<InstallAppButton variant="hero" \/>/);
  });

  it("tambien esta adentro de la app", () => {
    assert.match(menu, /import \{ InstallAppButton \} from "@\/components\/install-app-button";/);
    assert.match(menu, /<InstallAppButton \/>/);
  });

  it("desaparece si el telefono ya tiene la app", () => {
    assert.match(boton, /if \(installed\) return null;/);
    assert.match(boton, /window\.matchMedia\("\(display-mode: standalone\)"\)\.matches/);
    assert.match(boton, /Boolean\(\(window\.navigator as Navigator & \{ standalone\?: boolean \}\)\.standalone\)/);
    assert.match(boton, /window\.addEventListener\("appinstalled", handleInstalled\)/);
    assert.match(boton, /if \(choice\.outcome === "accepted"\) setInstalled\(true\);/);
  });

  it("se lee como un boton de la app, no como un enlace suelto", () => {
    // La portada usa `critical.css` y la app `globals.css`: son hojas separadas y la regla
    // tiene que estar en las dos, o el boton sale sin fondo ni borde en una de las dos.
    assert.match(critico, /\.console-hero-panel--2026 \.install-button \{\s*\n\s*display: inline-flex;/);
    assert.match(globals, /\.console-hero-panel--2026 \.install-button \{\s*\n\s*display: inline-flex;/);
    assert.match(critico, /width: max-content;/);
  });
});

describe("una actualizacion no puede cortar un vivo, y la app avisa cuando no transmite", () => {
  const aviso = read("components/app-update-alert.tsx");
  const componente = read("components/phone-broadcast.tsx");
  const css = read("app/transmitir/[id]/enviar.css");

  it("el aviso de version no recarga mientras hay un vivo, y la pantalla previa lo dice fuerte", () => {
    /*
      EL CASO QUE LO PROVOCO (medido en el telefono del canal, con la transmision al aire).

      El canal dejo el telefono filmando, la app se habia recargado -una actualizacion- y habia vuelto sola a
      la pantalla de "Empezar a transmitir". El cuadro de video queda apagado y esa pantalla se parece
      bastante a la del vivo, asi que el camarografo siguio filmando creyendo que estaba al aire: NO SE
      ESTABA TRANSMITIENDO NADA. Desde adentro no habia ninguna senal de que el vivo se habia cortado.

      Dos arreglos, y este es el sentido de la prueba:
        1. Si la app esta transmitiendo, el cartel de version NO ofrece actualizar (recargar corta el vivo):
           solo avisa y espera. La actualizacion se ofrece cuando el partido termina.
        2. La pantalla previa avisa arriba de todo, en grande, que no se esta transmitiendo y que hay que
           tocar el boton.
    */
    // 1. El aviso de version, con guarda de vivo.
    assert.match(aviso, /const \[enVivo, setEnVivo\] = useState\(false\);/);
    assert.match(aviso, /setEnVivo\(Boolean\(document\.querySelector\("\.enviar\.is-vivo"\)\)\);/);
    // El boton de actualizar existe SOLO cuando no hay vivo.
    assert.match(aviso, /\{enVivo \? null : \(/);
    assert.match(aviso, /Estás transmitiendo: no la aplicamos ahora para no cortar el vivo\./);
    assert.match(aviso, /\{enVivo \? "Entendido" : "Después"\}/);

    // 2. La pantalla previa que grita que no se esta transmitiendo.
    assert.match(componente, /className="enviar__apagado" role="status"/);
    assert.match(componente, /<b>No estás transmitiendo<\/b>/);
    assert.match(componente, /Tocá «Empezar a transmitir»\./);
    assert.match(css, /\.enviar__apagado \{/);
    assert.match(css, /\.enviar__apagado b \{/);
  });
});

describe("la app instalada nunca queda sin abrir (el error de dominio)", () => {
  const sw = read("public/sw.js");

  it("al instalar se guarda uno por uno, no todo o nada", () => {
    /*
      EL CASO QUE LO PROVOCO, que se vivia como "error en dominio".

      El canal abria la app instalada y veia la pantalla del NAVEGADOR: "No se puede acceder a este sitio -
      Es posible que la pagina web en https://fulbitoarena.com.ar no funcione temporalmente". Parecia que el
      dominio se habia caido. No era eso.

      La cadena era esta: al instalar se usaba `cache.addAll` -que es TODO O NADA-; si uno solo de los veinte
      archivos tardaba o se caia, no se guardaba ninguno; y al activarse, la version nueva borraba los caches
      viejos. Resultado: la app quedaba SIN NADA guardado, y si la red fallaba en ese momento, la peticion no
      se podia completar y el navegador mostraba su pantalla de error. Por eso pasaba "un par de
      actualizaciones" despues y no era la primera vez.
    */
    assert.match(sw, /CORE_ASSETS\.map\(async \(ruta\) => \{/);
    assert.match(sw, /const respuesta = await fetch\(ruta, \{ cache: "no-store" \}\);/);
    assert.doesNotMatch(sw, /cache\.addAll\(/);
  });

  it("los caches viejos se borran solo si la version nueva tiene con que abrir", () => {
    // Borrarlos siempre dejaba a la app sin respaldo justo cuando la red estaba fallando. Es preferible
    // abrir con la pantalla vieja que no abrir.
    assert.match(sw, /async function limpiarCachesViejos\(\)/);
    assert.match(sw, /const tieneConQueAbrir = Boolean\(await cache\.match\("\/offline"\)\) \|\| Boolean\(await cache\.match\("\/"\)\);/);
    assert.match(sw, /if \(!tieneConQueAbrir\) return false;/);
  });

  it("una pantalla que no se puede cargar nunca termina en la pantalla de error del navegador", () => {
    /*
      Antes, cuando no habia red ni nada guardado, se contestaba `new Response("", { status: 504 })`: una
      respuesta VACIA, que el navegador muestra como su propia pantalla de error, con el dominio a la vista.
      Ahora se contesta algo nuestro: la pantalla de sin conexion, la portada guardada, o una pagina propia
      con un boton de reintentar.
    */
    assert.match(sw, /const sinRed = async \(\) => \{/);
    assert.doesNotMatch(sw, /new Response\("", \{ status: 504 \}\);/);
    assert.match(sw, /const PAGINA_SIN_RED = `<!doctype html>/);
    assert.match(sw, /return fresca \|\| \(await sinRed\(\)\);/);
    // v39: lo guardado se entrega normalizado. Si la copia viniera marcada como redireccion,
    // Chrome la rechaza en una navegacion, y el respaldo dejaria de ser respaldo.
    assert.match(sw, /return \(await paraNavegar\(await cache\.match\(request\)\)\) \|\| \(await sinRed\(\)\);/);
    assert.match(sw, /Reintentar/);
  });

  it("y un archivo que no se puede bajar tampoco deja la pantalla sin respuesta", () => {
    assert.match(sw, /\.catch\(\(\) => new Response\("", \{ status: 504, statusText: "Sin conexion" \}\)\);/);
    // v39 (18/10/2026): sube el nombre del cache al cambiar la estrategia -red primero, y nada marcado
    // como redireccion se guarda ni se sirve-. Al activarse el service worker nuevo se borran las
    // copias viejas, incluida la de `/` que dejaba la app sin abrir.
    assert.ok(versionDelCache(sw) >= 41, "la version del cache no puede quedar por debajo de v41");
  });
});

describe("la app avisa sola que hay una version nueva (y se actualiza con un toque)", () => {
  const aviso = read("components/app-update-alert.tsx");
  const endpoint = read("app/api/version/route.ts");
  const layout = read("app/layout.tsx");
  const sw = read("public/sw.js");

  it("el servidor dice que version esta sirviendo, y sin guardarla", () => {
    /*
      EL PROBLEMA QUE RESUELVE ESTE AVISO.

      La app instalada tiene una version guardada y desde adentro no hay forma de saber que salio otra: el
      service worker le sirve el HTML guardado y ese HTML pide sus propios archivos. Nosotros corregimos
      algo, queda publicado, y el telefono sigue con lo viejo durante dias. Pedirle a la persona que
      desinstale y vuelva a agregar la app no es una solucion: nadie lo hace.
    */
    assert.match(endpoint, /export async function GET\(\)/);
    assert.match(endpoint, /process\.env\.VERCEL_GIT_COMMIT_SHA/);
    assert.match(endpoint, /"cache-control": "no-store, max-age=0"/);
    assert.match(endpoint, /export const dynamic = "force-dynamic";/);
  });

  it("la pantalla compara la version del HTML cargado con la publicada", () => {
    /*
      CONTRA QUE SE COMPARA, que es de lo que depende que el aviso sirva: contra la etiqueta que trajo ESTE
      HTML -la que quedo guardada con la app vieja-, no contra la primera respuesta del servidor. Comparando
      contra la respuesta, la app vieja se creeria al dia y el cartel no saldria nunca.
    */
    assert.match(aviso, /document\.querySelector\('meta\[name="fulbito-version"\]'\)/);
    assert.match(aviso, /fetch\("\/api\/version", \{ cache: "no-store" \}\)/);
    // Y cuando la version cambio, ademas de avisar se fija si hay un vivo en curso: con el vivo al aire no
    // se ofrece actualizar (recargar lo corta). Ver la prueba del aviso que no corta la transmision.
    assert.match(aviso, /if \(version === versionDeEstaCarga\) \{/);
    assert.match(aviso, /setHayNueva\(version\);/);
    // Y la etiqueta la publica el layout, con la misma version que muestra la pantalla de transmision.
    assert.match(layout, /<meta content=\{versionDelCodigo\(\)\} name="fulbito-version" \/>/);
    assert.match(layout, /import \{ versionDelCodigo \} from "@\/lib\/version";/);
    assert.match(read("lib/version.ts"), /export function versionDelCodigo\(\)/);
  });

  it("el boton actualiza de verdad: borra las pantallas guardadas y recarga por la direccion limpia", () => {
    /*
      EL DEFECTO QUE ARREGLA ESTA PRUEBA, MEDIDO EN EL TELEFONO DEL CANAL:

        /app guardado en el telefono  ->  version 88303c2   (al dia)
        /    guardado en el telefono  ->  version 93fb6fd   (VIEJA)

      La app instalada abre por `/`. El service worker sirve la pantalla guardada -a proposito: asi abre al
      instante-, asi que la portada seguia siendo la vieja. El cartel compara esa version contra la del
      servidor, ve que no coinciden, y sale. Para siempre:

        1. la persona tocaba "Actualizar ahora";
        2. la recarga iba a `?v=<version>`, que al no estar guardada bajaba el HTML nuevo... y lo guardaba
           con ESA direccion;
        3. la direccion LIMPIA seguia con el HTML viejo, intacta;
        4. al abrir la app de nuevo entraba por la limpia, recibia el HTML viejo, y el cartel reaparecia.

      Y cada intento dejaba su copia: en el telefono habia 17 pantallas guardadas, con restos de
      `?v=93fb6fd`, `?v=5d09195`, `?v=ac52c2c`... una por cada vez que alguien toco el boton.

      Ahora, antes de recargar, se borran LAS PANTALLAS GUARDADAS (solo el HTML) y la recarga va por la
      direccion LIMPIA: como en esa direccion no queda nada guardado, va derecho a la red, y lo que queda
      guardado es el HTML nuevo en el lugar correcto. A partir de ahi el cartel no puede volver a salir.
    */
    // Se borra por TIPO DE CONTENIDO y no por tipo de pedido: medido en el telefono, el pedido guardado
    // pierde su destino (`destination` viene vacio y `mode` viene `no-cors`), asi que filtrar por ahi no
    // borraria absolutamente nada.
    assert.match(aviso, /const tipo = respuesta\?\.headers\.get\("content-type"\) \?\? "";/);
    assert.match(aviso, /if \(!tipo\.includes\("text\/html"\)\) return;/);
    assert.match(aviso, /if \(await cache\.delete\(pedido\)\) borradas \+= 1;/);
    // Los archivos NO se tocan: los nombres del codigo y de los estilos llevan la version adentro, y borrar
    // todo obligaria a bajar la app entera otra vez al pedo.
    const borradoSuave = aviso.slice(
      aviso.indexOf("async function borrarLasPantallasGuardadas"),
      aviso.indexOf("async function borrarTodoLoGuardado")
    );
    assert.ok(!borradoSuave.includes("caches.delete("), "el camino suave no puede borrar los archivos");
    // Y la recarga va por la direccion LIMPIA: es la mitad del defecto que no estaba resuelta.
    assert.match(aviso, /destino\.searchParams\.delete\("v"\)/);
    assert.match(aviso, /window\.location\.replace\(direccionLimpia\(\)\)/);
    // Ya no se recarga con `?v=`: era justo lo que dejaba la direccion limpia sin actualizar.
    assert.ok(!/searchParams\.set\("v"/.test(aviso), "no se puede volver a recargar por una direccion con v=");
    // El service worker se avisa igual, asi no queda esperando turno para siempre.
    assert.match(aviso, /registro\.waiting\?\.postMessage\(\{ type: "SALTAR_ESPERA" \}\)/);
    assert.match(sw, /if \(tipo === "SALTAR_ESPERA"\) \{\s*\n\s*self\.skipWaiting\(\);/);
    // Y al tocarlo se ve que esta trabajando, no queda el boton como si no hubiera pasado nada.
    assert.match(aviso, /noPudimos \? "Reintentar" : "Actualizar ahora"/);
  });

  it("si el primer intento no alcanza, la app insiste sola (y nunca recarga en bucle)", () => {
    /*
      LO QUE PIDIO EL CANAL: "que sea efectivo al 100%, no algo superficial".

      Un solo intento no puede ser la unica carta. Si el service worker no suelta el HTML viejo por lo que
      sea, la persona toca el boton, la app recarga, y se encuentra el mismo cartel: eso es exactamente lo
      que estaba pasando. Asi que hay un SEGUNDO paso, mas de fondo -se borra TODO lo guardado y se suelta
      el service worker, para que la proxima carga venga entera de la red-, y se dispara SOLO, sin que nadie
      lo elija.

      Lo que no se hace nunca es recargar en bucle: si los dos pasos fallaron, el cartel lo dice y se queda
      quieto. Una app que se recarga sola sin parar es peor que una app vieja.
    */
    assert.match(aviso, /async function prepararLaActualizacion\(version: string, paso: number\)/);
    // Paso 2: todo borrado y el service worker suelto.
    assert.match(aviso, /await borrarTodoLoGuardado\(\);/);
    assert.match(aviso, /await registro\?\.unregister\(\);/);
    // Se dispara solo cuando el intento anterior fue el paso 1 y no alcanzo.
    assert.match(aviso, /if \(intento\?\.version === version && intento\.paso === 1\) \{/);
    assert.match(aviso, /void prepararLaActualizacion\(version, 2\);/);
    // Y con el paso 2 ya hecho, no se recarga mas: se dice lo que pasa y se deja el boton.
    assert.match(aviso, /if \(intento\?\.version === version && intento\.paso >= 2\) \{/);
    assert.match(aviso, /setNoPudimos\(true\);/);
    assert.match(aviso, /No pudimos aplicarla sola\. Cerrá la app del todo/);
    // El intento se anota en `sessionStorage`: si la app se cierra del todo, la cuenta arranca de cero.
    assert.match(aviso, /const CLAVE_DEL_INTENTO = "fulbito-actualizando";/);
    assert.match(aviso, /window\.sessionStorage\.setItem\(CLAVE_DEL_INTENTO/);
    // Y cuando la version cargada ya es la del servidor, se olvida el intento: no se arrastra a la proxima.
    assert.match(aviso, /if \(version === versionDeEstaCarga\) \{\s*\n\s*olvidarIntento\(\);/);
    // El boton no repite el camino que ya fallo: el paso lo decide el intento anterior, no la persona.
    assert.match(aviso, /const paso = intento\?\.version === hayNueva \? intento\.paso \+ 1 : 1;/);
  });

  it("no aparece encima del vivo, y se puede posponer", () => {
    // En la pantalla que transmite la version ya esta a la vista, y un cartel encima del vivo molesta justo
    // en el peor momento: ahi no se avisa.
    assert.match(aviso, /if \(\/\^\\\/\(transmitir\|obs\|overlay\)\/\.test\(window\.location\.pathname\)\) return;/);
    assert.match(aviso, /const \[pospuesto, setPospuesto\] = useState\(false\);/);
    assert.match(aviso, /if \(!hayNueva \|\| pospuesto\) return null;/);
    // Y el aviso de toda la app va montado en el layout, que es lo que lo hace de toda la app.
    assert.match(layout, /<AppUpdateAlert \/>/);
  });

  it("la politica de borrado de amistosos cubre a quien lo organiza", () => {
    /*
      EL CASO QUE LO PROVOCO: el canal no podia borrar un amistoso y la pantalla decia "todavia no se puede
      borrar: falta habilitar el permiso de borrado en la base". La tabla nunca tuvo permiso de borrado:
      sin la politica, la base ignora la orden EN SILENCIO -no da error, no borra-.

      La politica vieja dejaba borrar solo a quien lo habia creado, y eso no alcanza. La nueva dice lo mismo
      que dice la pantalla: quien lo creo, el administrador, o el dueno de cualquiera de los dos equipos.
    */
    const migracion = read("supabase/migrations/20261002120000_friendly_matches_delete_para_organizadores.sql");
    assert.match(migracion, /drop policy if exists "quien lo creo puede borrar su amistoso" on public\.friendly_matches;/);
    assert.match(migracion, /on public\.friendly_matches for delete/);
    assert.match(migracion, /created_by = auth\.uid\(\)/);
    assert.match(migracion, /or app_private\.has_role\('admin'\)/);
    assert.match(migracion, /or app_private\.owns_team\(home_team_id\)/);
    assert.match(migracion, /or app_private\.owns_team\(away_team_id\)/);
  });
});
