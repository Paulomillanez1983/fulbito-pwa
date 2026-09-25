import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

const read = (ruta) => readFileSync(ruta, "utf8");

/** El tramo de un archivo entre dos marcas, para mirar solo la parte que importa. */
function tramo(texto, desde, hasta) {
  const inicio = texto.indexOf(desde);
  assert.ok(inicio >= 0, `no se encontro el inicio: ${desde}`);
  const fin = texto.indexOf(hasta, inicio + desde.length);
  assert.ok(fin > inicio, `no se encontro el fin: ${hasta}`);
  return texto.slice(inicio, fin);
}

/**
 * Cada bloque `<Campo>` con su contenido.
 *
 * Se corta en el cierre de cada uno: sin eso, un bloque se lleva puesto todo lo que viene
 * despues -incluidos los controles del campo siguiente y de las etiquetas que ya existian- y la
 * cuenta da cualquier cosa.
 */
function camposDe(region) {
  return region
    .split(/<Campo\b/)
    .slice(1)
    .map((bloque) => bloque.slice(0, bloque.indexOf("</Campo>")))
    .filter((bloque) => bloque.length > 0);
}

const panel = read("components/admin-payments-panel.tsx");
const formularioDeAnuncio = tramo(panel, "function AdminAdFields(", "export function AdminAdCampaignPanel(");
const formularioDelVivo = tramo(panel, 'className="admin-live-metrics-form"', "</form>");

describe("cada campo del panel con su nombre", () => {
  it("la etiqueta es un label de verdad, con el nombre adentro", () => {
    // No alcanza con `aria-label`: el nombre tiene que verse. El texto de ejemplo no sirve como
    // nombre porque desaparece al escribir, y en el telefono con el teclado abierto no queda
    // ninguna indicacion de que era ese campo.
    const componente = read("components/admin-field.tsx");
    assert.match(componente, /<label className="admin-field">/);
    assert.match(componente, /<span className="admin-field__nombre">\{etiqueta\}<\/span>/);
    assert.match(componente, /\{children\}/);
    // El nombre va en la etiqueta, no escondido en un atributo.
    assert.doesNotMatch(componente, /aria-label/);
    assert.doesNotMatch(componente, /placeholder/);
  });

  it("cada Campo del formulario de publicidad tiene nombre y un control", () => {
    const campos = camposDe(formularioDeAnuncio);
    assert.ok(campos.length >= 16, `se esperaban al menos 16 campos con nombre, hay ${campos.length}`);

    for (const campo of campos) {
      assert.match(campo, /etiqueta="[^"]{2,}"/, "un campo quedo sin nombre");
      assert.match(campo, /<(input|select)\b/, "un campo quedo sin control");
      // Un Campo con dos controles adentro le daria el mismo nombre a los dos.
      const controles = campo.match(/<(input|select)\b/g) || [];
      assert.equal(controles.length, 1, "un Campo con mas de un control comparte el nombre");
    }
  });

  it("no quedo ningun control suelto en la grilla del anuncio", () => {
    // La cuenta: los controles del tramo son los que pasan por `Campo` mas los dos que ya venian
    // con su propia etiqueta -el deslizador del tamano del arte y la casilla de pantalla
    // completa-. El cargador del logo tambien tiene etiqueta, pero la arma adentro de su propio
    // componente, que se define mas arriba en el archivo: por eso su control no aparece aca.
    // Si alguien agrega un control crudo a la grilla, la cuenta deja de cerrar.
    const campos = (formularioDeAnuncio.match(/<Campo\b/g) || []).length;
    const controles = (formularioDeAnuncio.match(/<(input|select)\b/g) || []).length;
    assert.equal(controles, campos + 2, `controles=${controles} campos=${campos}: hay un control sin nombre`);
    // Y los tres con etiqueta propia siguen teniendola.
    assert.match(formularioDeAnuncio, /<label className="admin-ad-range-field">/);
    assert.match(formularioDeAnuncio, /<label className="admin-ad-check-field">/);
    assert.match(formularioDeAnuncio, /<AdminAdLogoFrameField/);
  });

  it("los dos numeros del vivo, que no tenian nombre, ahora lo tienen", () => {
    // Este era el caso que la especificacion marcó: se cargaban a mano y se indicaban solo con
    // "Views" y "Pico" en gris.
    assert.match(formularioDelVivo, /etiqueta="Vistas \(manual\)"/);
    assert.match(formularioDelVivo, /etiqueta="Pico de espectadores"/);
    assert.doesNotMatch(formularioDelVivo, /placeholder="Views"/);
    assert.doesNotMatch(formularioDelVivo, /placeholder="Pico"/);

    const campos = (formularioDelVivo.match(/<Campo\b/g) || []).length;
    const controles = (formularioDelVivo.match(/<(input|select|textarea)\b/g) || []).length;
    assert.equal(campos, 5, "el vivo tiene cinco campos con nombre");
    assert.equal(controles, campos, "quedo un control del vivo sin nombre");
  });

  it("el texto de ejemplo acompana al nombre en vez de repetirlo", () => {
    // Si el ejemplo dice lo mismo que el nombre, no agrega nada y confunde: parece un dato.
    for (const campo of [...camposDe(formularioDeAnuncio), ...camposDe(formularioDelVivo)]) {
      const etiqueta = (campo.match(/etiqueta="([^"]+)"/) || [])[1] || "";
      const ejemplo = (campo.match(/placeholder="([^"]+)"/) || [])[1] || "";
      if (!ejemplo) continue;
      assert.notEqual(
        ejemplo.toLowerCase(),
        etiqueta.toLowerCase(),
        `"${etiqueta}": el ejemplo repite el nombre`
      );
    }
  });
});
