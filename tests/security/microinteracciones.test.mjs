import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/**
 * El bloque de microinteracciones de una hoja: desde su titulo hasta el final.
 * Se recorta para poder mirarlo solo a el: el resto de la hoja tiene miles de
 * transiciones que no son de este cambio, y buscarlas todas seria medir otra cosa.
 */
function bloqueDeMicro(texto, marca) {
  const corte = texto.indexOf(marca);
  assert.ok(corte > 0, `no encontre el bloque de microinteracciones (${marca})`);
  return texto.slice(corte);
}

/*
  MICROINTERACCIONES: QUE SE MUEVA, QUE SE SIENTA, Y QUE NO CUESTE.

  PEDIDO DEL DUEÑO, 07/10/2026: "en la barra inferior se quiere una tecnica nueva: microinteracciones, o
  micromovimientos, para que tengamos una UX, una performance increible, precisisima".

  ---------------------------------------------------------------------------
  LA PARTE QUE NO SE VE Y ES LA QUE MAS IMPORTA
  ---------------------------------------------------------------------------
  Un micromovimiento lindo y caro -que se traba justo cuando el dedo esta tocando- es peor que no tener
  ninguno. Y "caro" no es una opinion: en CSS hay propiedades que el navegador puede mover en la placa de
  video sin volver a calcular nada (`transform`, `opacity`) y propiedades que lo obligan a RECALCULAR LA
  PAGINA ENTERA en cada cuadro (`height`, `width`, `top`, `left`, `margin`, `padding`) o a REPINTAR el
  area (`box-shadow`).

  Por eso la prueba no mira si el efecto es lindo: mira QUE PROPIEDADES SE ANIMAN. Si alguien agrega
  `transition: height` o `transition: box-shadow` al bloque, se pone en rojo. Es la unica forma de que
  "performance increible" sea una promesa verificable y no un adjetivo.

  ---------------------------------------------------------------------------
  Y LO QUE RESPETA A QUIEN NO QUIERE MOVIMIENTO
  ---------------------------------------------------------------------------
  El sistema operativo ya tiene una forma de pedir que no haya animaciones
  (`prefers-reduced-motion`). La prueba exige que el bloque las APAGUE -no que las acorte: un movimiento
  breve sigue siendo movimiento-, y que igual deje visible el indicador de donde estas parado, porque eso
  no es adorno: es la señal.
*/

const PROPIEDADES_CARAS = ["height", "width", "top", "left", "right", "bottom", "margin", "padding", "box-shadow", "filter"];

describe("microinteracciones de la barra, en las dos hojas", () => {
  const globals = read("app/globals.css");
  const critical = read("app/critical.css");

  it("la barra responde al toque y marca donde estas parado, en las DOS hojas", () => {
    /* La barra vive dos veces -la app y el arranque-; ya paso que una quedo atras y la pestaña salia
       distinta segun por donde entraras. */
    for (const [nombre, hoja, marca] of [
      ["globals.css", globals, "MICROINTERACCIONES"],
      ["critical.css", critical, "MICROINTERACCIONES DE LA BARRA"]
    ]) {
      const bloque = bloqueDeMicro(hoja, marca);
      assert.match(bloque, /\.game-tabbar button:active,[\s\S]{0,40}\.game-tabbar a:active \{/, `${nombre}: falta la respuesta al toque`);
      assert.match(bloque, /scale\(\.93\)/, `${nombre}: el toque no se siente`);
      assert.match(bloque, /\.game-tabbar button::after,[\s\S]{0,40}\.game-tabbar a::after \{/, `${nombre}: falta el indicador de la pestaña activa`);
      assert.match(bloque, /\.game-tabbar button:focus-visible,[\s\S]{0,40}\.game-tabbar a:focus-visible \{/, `${nombre}: falta el foco para quien navega con teclado`);
    }
  });

  it("NADA DE LO QUE SE ANIMA ES UNA PROPIEDAD CARA", () => {
    /* Esta es la prueba que sostiene la palabra "performance". */
    for (const [nombre, marca, hoja] of [
      ["globals.css", "MICROINTERACCIONES", globals],
      ["critical.css", "MICROINTERACCIONES DE LA BARRA", critical]
    ]) {
      const bloque = bloqueDeMicro(hoja, marca);
      for (const declaracion of bloque.match(/transition:\s*[^;]+;/g) ?? []) {
        for (const propiedad of PROPIEDADES_CARAS) {
          assert.doesNotMatch(
            declaracion,
            new RegExp(`(^|[\\s,])${propiedad}[\\s,]`),
            `${nombre}: no se puede animar "${propiedad}" -> obliga al navegador a recalcular o repintar en cada cuadro`
          );
        }
      }
    }
  });

  it("solo se permite la curva que hace que un movimiento chico se sienta bien", () => {
    for (const [nombre, marca, hoja] of [
      ["globals.css", "MICROINTERACCIONES", globals],
      ["critical.css", "MICROINTERACCIONES DE LA BARRA", critical]
    ]) {
      const bloque = bloqueDeMicro(hoja, marca);
      const conBezier = bloque.match(/transition:[^;]*cubic-bezier\([^;]*;/g) ?? [];
      assert.ok(conBezier.length > 0, `${nombre}: no hay ninguna transicion con curva`);
      for (const declaracion of conBezier) {
        assert.match(declaracion, /cubic-bezier\(\.22, 1, \.36, 1\)/, `${nombre}: aparecio una curva distinta de la elegida`);
      }
    }
  });

  it("quien pidio que no haya movimiento, no tiene movimiento", () => {
    for (const [nombre, marca, hoja] of [
      ["globals.css", "MICROINTERACCIONES", globals],
      ["critical.css", "MICROINTERACCIONES DE LA BARRA", critical]
    ]) {
      const bloque = bloqueDeMicro(hoja, marca);
      const reduced = bloque.slice(bloque.indexOf("prefers-reduced-motion"));
      assert.ok(reduced.length > 0, `${nombre}: falta el bloque de movimiento reducido`);
      assert.match(reduced, /transform: none !important;/, `${nombre}: hay que APAGAR las transformaciones, no acortarlas`);
      assert.match(reduced, /\.game-tabbar \.is-active::after \{\n\s*transform: translateX\(-50%\) !important;/, `${nombre}: el indicador tiene que seguir VIENDOSE aunque no se anime`);
    }
  });

  it("las transiciones que animan `transform` usan DOS clases, porque con una sola pierden la cascada", () => {
    /*
      ESTA PRUEBA SALE DE UN DEFECTO REAL, ENCONTRADO MIDIENDO Y NO LEYENDO.

      El 07/10/2026, con `getComputedStyle` en el telefono, la transicion de `.seguinos__logo` no estaba
      aplicada: el elemento quedaba con `background-color, border-color, color, opacity`, sin `transform`.
      El toque se saltaba de golpe en vez de animarse, y una captura no lo muestra: los dos estados se ven
      iguales, lo que cambia es como se llega de uno al otro.

      La causa no estaba en este archivo. En otra hoja -cargada despues- hay una regla general para todo lo
      clickeable, `[role="button"], a[class], button`, con `transition` de cuatro propiedades. `a[class]`
      pesa (0,1,1) y `.seguinos__logo` pesa (0,1,0): gana la general.

      Por eso las reglas que tienen que animar el `transform` llevan DOS clases -(0,2,0)-, que le ganan a
      cualquier regla general de una clase o de una clase con atributo, sin depender del orden de las
      hojas. Si alguien las baja a una sola clase, esto se pone en rojo.
    */
    const bloque = bloqueDeMicro(globals, "MICROINTERACCIONES");
    assert.match(bloque, /\.seguinos__logos \.seguinos__logo \{/, "la transicion del canal necesita dos clases");
    assert.match(bloque, /\.start-quick-switch \.start-quick-switch__button,/, "la del boton de que hacer tambien");
    assert.match(bloque, /\.start-mode-grid \.start-mode-card \{/, "y la de las tarjetas de modo");
    assert.doesNotMatch(
      bloque,
      /^\.seguinos__logo \{/m,
      "una sola clase pierde contra la regla general de otra hoja, y el transform deja de animarse sin que nada avise"
    );
  });

  it("los botones de Inicio que se pidieron quedaron con su respuesta al toque", () => {
    const bloque = bloqueDeMicro(globals, "MICROINTERACCIONES");
    assert.match(bloque, /\.seguinos__logo:active/, "falta el toque de YouTube y Kick");
    assert.match(bloque, /\.seguinos__logo--youtube:hover/, "el canal no se ilumina con su color");
    assert.match(bloque, /\.start-quick-switch__button:active,[\s\S]{0,30}\.start-mode-card:active/, "falta el toque de los botones de que hacer");
    assert.match(bloque, /\.start-quick-switch__button svg \{/, "falta el movimiento de la flecha");
  });

  it("y no se rompio nada de lo que la barra ya tenia", () => {
    /* La barra tiene reglas vigiladas por `bottom-tabbar`: seis pestañas en una fila. Agregar estilos al
       final de la hoja no puede haberlas pisado. */
    for (const hoja of [globals, critical]) {
      const tabbar = hoja.slice(hoja.indexOf(".game-tabbar {"), hoja.indexOf(".game-tabbar {") + 900);
      assert.match(tabbar, /grid-auto-flow: column;/);
      assert.match(tabbar, /grid-auto-columns: 1fr;/);
    }
  });
});
