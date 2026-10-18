import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  El codigo, sin los comentarios que lo explican.

  Hace falta de verdad: medio archivo cuenta esta misma historia, y si se busca `redirect("/app")`
  aparece primero la explicacion de por que NO se usa. La prueba tiene que mirar lo que el servidor
  hace, no lo que el archivo dice que hace.
*/
function soloCodigo(path) {
  return read(path)
    /*
      Solo los comentarios que ocupan lineas enteras. No se puede recortar cualquier bloque: el
      propio service worker lleva la secuencia de cierre de comentario adentro de una cadena -en el
      encabezado `accept`, que incluye el comodin de tipo- y ese recorte se comeria medio archivo.
      Y medio archivo recortado hace que la prueba pase o falle por el motivo equivocado, que es
      peor que no tenerla.
    */
    .replace(/^[ \t]*\/\*[\s\S]*?\*\/[ \t]*$/gm, "")
    .replace(/^[ \t]*\/\/.*$/gm, "");
}

/*
  LA APP INSTALADA NO PUEDE VOLVER A QUEDAR SIN ABRIR (18/10/2026)
  ================================================================

  El 18/10 la app instalada mostraba "No se puede acceder a este sitio" con ERR_FAILED, con el
  dominio perfecto. La cadena esta contada entera en `proxy.ts` y en `public/sw.js`; aca queda
  custodiada, porque es una falla que no se ve en el escritorio, no la detecta ningun test de
  pantalla y deja a TODOS los telefonos con la app instalada sin poder abrirla.

  Lo que estas pruebas defienden, en una frase cada una:

    1. La raiz contesta una pantalla; no redirige. Con redireccion, el service worker guarda una
       copia marcada como redireccion y Chrome se niega a servirla en una navegacion.
    2. El service worker pide las pantallas SIGUIENDO redirecciones, para que un 307 del servidor
       termine en la pantalla final y no en una respuesta opaca que no se puede dibujar.
    3. Nada marcado como redireccion se entrega a una navegacion: se reconstruye limpio.
    4. El manejador de navegaciones nunca rechaza: si algo falla, se ve nuestra pantalla de "sin
       conexion", nunca la del navegador con el dominio a la vista.
    5. Lo que rescata a los telefonos ya rotos es la capa del servidor, no la del cliente: el
       service worker roto no puede actualizarse a si mismo porque la navegacion falla antes de
       dibujar. Si alguien "simplifica" el middleware volviendo al `redirect`, esos telefonos
       quedan sin salida.
*/

describe("la raiz entrega la app sin redirigir", () => {
  it("no existe un middleware.ts aparte: Next 16 usa proxy.ts y el build falla con los dos", () => {
    assert.equal(
      existsSync(join(root, "middleware.ts")),
      false,
      "Next 16 rechaza el build si conviven middleware.ts y proxy.ts"
    );
    assert.match(soloCodigo("proxy.ts"), /export async function proxy/, "la raiz se resuelve en proxy.ts");
  });

  it("con sesion reescribe a /app, no redirige", () => {
    const proxy = soloCodigo("proxy.ts");
    assert.match(proxy, /NextResponse\.rewrite\(/, "la raiz tiene que reescribirse");
    assert.doesNotMatch(
      proxy,
      /NextResponse\.redirect\(/,
      "un redirect en la raiz es exactamente lo que envenenaba la copia del service worker"
    );
    assert.match(proxy, /destino\.pathname\s*=\s*"\/app"/, "el destino es la pantalla de la app");
    assert.match(proxy, /data\?\.user/, "la condicion es el usuario de verdad, no una cookie vencida");
  });

  it("la portada ya no manda a /app por su cuenta", () => {
    const page = soloCodigo("app/page.tsx");
    assert.doesNotMatch(
      page,
      /redirect\("\/app"\)/,
      "con sesion la raiz no puede redirigir: si el middleware falla, es preferible ver la portada a dejar la app sin abrir"
    );
  });
});

describe("el service worker no entrega redirecciones a una navegacion", () => {
  const sw = soloCodigo("public/sw.js");

  it("pide las pantallas siguiendo redirecciones", () => {
    assert.match(sw, /redirect:\s*"follow"/, "sin follow, un 307 vuelve como respuesta opaca y no se puede dibujar");
    assert.match(sw, /function pedidoDePantalla/, "el pedido de pantalla tiene que estar centralizado");
  });

  it("reconstruye limpia cualquier respuesta marcada como redireccion", () => {
    assert.match(sw, /async function paraNavegar/, "tiene que existir la normalizacion");
    assert.match(sw, /respuesta\.redirected/, "tiene que mirar la marca de redireccion");
    assert.match(sw, /opaqueredirect/, "una redireccion no seguida no sirve como pantalla");
    assert.match(sw, /cabeceras\.delete\("content-encoding"\)/, "el cuerpo ya viene decodificado");
  });

  it("no guarda bajo una direccion la pantalla de otra", () => {
    assert.match(
      sw,
      /limpia\.ok\s*&&\s*!respuesta\.redirected/,
      "guardar la pantalla de /app bajo la clave / es lo que rompio la app"
    );
  });

  it("el manejador de navegaciones nunca rechaza", () => {
    assert.match(
      sw,
      /\}\)\(\)\s*[\s\S]{0,600}?\.catch\(/,
      "si el manejador rechaza, el navegador muestra SU pantalla con el dominio: ERR_FAILED"
    );
    assert.match(sw, /PAGINA_SIN_RED/, "el ultimo respaldo tiene que ser una pantalla nuestra");
  });

  it("el cache lleva version, para que las copias viejas se vayan solas", () => {
    assert.match(sw, /const CACHE_NAME = "fulbito-arena-v(\d+)"/);
    const version = Number(sw.match(/const CACHE_NAME = "fulbito-arena-v(\d+)"/)[1]);
    assert.ok(version >= 39, "este arreglo vive desde la v39: no puede quedar en una version anterior");
  });
});
