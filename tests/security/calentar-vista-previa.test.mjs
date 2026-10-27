import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  LA PLACA TIENE QUE ESTAR EN LA COPIA ANTES DE QUE LA PIDA EL RASTREADOR.

  LO QUE SE MIDIO EL 06/10/2026, pidiendo las placas como las pide WhatsApp (sin JavaScript):

      placa ya en la copia del CDN .......  80 a 235 ms
      primer pedido de esa placa .........  2.044 a 2.340 ms
      y la copia se VACIA en cada publicacion de la aplicacion

  El rastreador de WhatsApp mira cada enlace UNA sola vez y guarda la tarjeta: si le toca el primer
  pedido, la vista previa llega tarde o no llega. Por eso la placa se pide antes: al crear la
  invitacion y al abrir la pagina, despues de responder.

  QUE PROTEGE ESTA PRUEBA
    1. Que el calentado siga siendo DESPUES de la respuesta (`after`), y no algo que la gente espere.
    2. Que no pueda romper la pantalla: sin `throw`, con tope de tiempo, y devolviendo en vez de tirar.
    3. Que las direcciones de imagen salgan del HTML de la pagina (`og:image` y `twitter:image`) y no de
       una lista escrita a mano, que se desincronizaria sola.
    4. Que el cuerpo de la imagen se LEA. Cortar la conexion sin consumirlo puede dejar al CDN sin copia,
       que es exactamente lo que esta funcion viene a evitar.
*/
describe("la placa queda lista antes de que la pida el rastreador", () => {
  const helper = read("lib/calentar-vista-previa.ts");
  const amistoso = read("app/f/[code]/page.tsx");
  const invitacion = read("app/i/[code]/page.tsx");
  const ruta = read("app/api/invite-links/route.ts");

  it("se calienta DESPUES de responder, no antes", () => {
    assert.match(amistoso, /after\(\(\) => calentarVistaPrevia\(paginaDeAmistoso\(/);
    assert.match(invitacion, /after\(\(\) => calentarVistaPrevia\(paginaDeInvitacion\(/);
    assert.match(ruta, /after\(\(\) => calentarVistaPrevia\(paginaDeInvitacion\(/);
    // Y no hay ninguna llamada esperada en el cuerpo de la respuesta.
    for (const [nombre, fuente] of [["amistoso", amistoso], ["invitacion", invitacion], ["ruta", ruta]]) {
      assert.doesNotMatch(fuente, /await calentarVistaPrevia\(/, `${nombre}: esperarla sumaria su tiempo a la pantalla`);
    }
  });

  it("no puede romper la pantalla: ni tira, ni se cuelga", () => {
    assert.doesNotMatch(helper, /throw /, "el calentado no puede tumbar una pagina");
    // El tope de tiempo vive en un solo lugar (`pedir`) y cada llamada le pasa el suyo.
    assert.match(helper, /AbortSignal\.timeout\(topeMs\)/);
    assert.match(helper, /pedir\(pagina, TOPE_PAGINA_MS\)/);
    assert.match(helper, /pedir\(url, TOPE_IMAGEN_MS\)/);
    // Un fallo se registra y se sigue, no se propaga.
    assert.match(helper, /console\.warn\(/);
    assert.match(helper, /catch \{\s*return null;/);
  });

  it("las imagenes salen del HTML de la pagina, no de una lista escrita a mano", () => {
    assert.match(helper, /metaDe\(html, "og:image"\)/);
    assert.match(helper, /metaDe\(html, "twitter:image"\)/);
    // Se lee el cuerpo de la imagen: sin eso el CDN puede quedarse sin copia.
    assert.match(helper, /await imagen\.arrayBuffer\(\)/);
  });

  it("la invitacion se calienta al crearla Y cuando se reusa", () => {
    // Al crear: es el momento en que el organizador todavia no la compartio.
    assert.match(ruta, /invite as \{ code\?: string \}/);
    // Y al reusar: una publicacion pudo vaciar la copia desde la ultima vez.
    assert.match(ruta, /if \(reusable\.code\) after\(/);
  });
});
