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
      assert.match(bloque, /\.game-tabbar button:focus-visible,[\s\S]{0,40}\.game-tabbar a:focus-visible \{/, `${nombre}: falta el foco para quien navega con teclado`);
    }
  });

  it("la pestaña activa se marca con TINTE, y no con una barrita que no se ve", () => {
    /*
      ESTA AFIRMACION REEMPLAZA A OTRA, Y EL MOTIVO ES UN ERROR PROPIO.

      La primera version del cambio agregaba una barrita dorada arriba de la pestaña activa para marcar
      donde estabas. Medida y MIRADA en una captura del telefono real, era INVISIBLE: dorada arriba de una
      pildora dorada. Agregaba un elemento, se veia exactamente igual que antes, y competia con el fondo.

      La prueba la exigia, asi que la prueba tambien estaba custodiando algo que no servia. Ahora custodia
      lo que si: una sola señal por pestaña -tinte, anillo y color del icono-, y que la barrita no vuelva.
    */
    for (const [nombre, hoja, marca] of [
      ["globals.css", globals, "MICROINTERACCIONES"],
      ["critical.css", critical, "MICROINTERACCIONES DE LA BARRA"]
    ]) {
      const bloque = bloqueDeMicro(hoja, marca);
      assert.match(bloque, /\.game-tabbar button\.is-active,[\s\S]{0,40}\.game-tabbar a\.is-active \{/, `${nombre}: falta el tinte de la pestaña activa`);
      assert.match(bloque, /rgba\(241, 199, 91, \.24\)/, `${nombre}: el tinte tiene que ser translucido, no un bloque lleno`);
      assert.match(bloque, /\.game-tabbar button\.is-active svg,[\s\S]{0,120}color: var\(--gold|color: var\(--critical-gold/, `${nombre}: el icono de la activa va en dorado`);
      assert.doesNotMatch(
        bloque,
        /\.game-tabbar (button|a)::after/,
        `${nombre}: la barrita invisible no puede volver: dorado sobre dorado no se ve`
      );
      /* Y las cuatro comunes bajan el tono, dejando afuera a Canchas y Profes para no apagarles el color. */
      assert.match(bloque, /:not\(\.is-active\):not\(\.is-venue-tab\):not\(\.is-professors-tab\)/, `${nombre}: las comunes tienen que bajar el tono sin tocar a Canchas ni Profes`);

      /*
        Y SE APLANAN DE VERDAD: sin fondo y con el borde transparente.

        Es lo que arregla la lectura de "SEIS BOTONES SUELTOS" que se vio en la captura del telefono.
        Si alguien las vuelve a llenar con un fondo apenas visible, la barra deja de leerse como una
        barra y el dorado tiene que competir contra cinco cajas. Se cambia el COLOR del borde, no su
        grosor: las seis celdas tienen que seguir midiendo lo mismo.
      */
      assert.match(
        bloque,
        /border-color: transparent;\s*\n\s*background: transparent;/,
        `${nombre}: las comunes tienen que quedar planas -borde transparente y sin fondo-`
      );
    }
  });

  it("la pestaña elegida hace un pequeño movimiento, en las DOS hojas", () => {
    /*
      EL MICROMOVIMIENTO QUE EL DUEÑO PIDIO POR SU NOMBRE.

      07/10/2026: "necesitamos una tecnica que lei, como que si tiene pequeños movimientos... a los
      usuarios les gusta mas". Lo que habia antes -el icono subia 1 px y crecia 8%- es un cambio de
      estado, no un movimiento: pasa una vez, sin recorrido, y a simple vista no se ve.

      Lo que se exige ahora es un `@keyframes`, que si TIENE recorrido -sube de mas y vuelve-, y que
      se REPITE en cada eleccion. Se exige en las dos hojas porque la barra vive dos veces.

      Tambien se exige que el pico vaya en el icono y la llegada en la etiqueta: son las dos partes de
      la pestaña, y sin la segunda el texto aparece seco mientras el icono rebota.
    */
    for (const [nombre, hoja, marca] of [
      ["globals.css", globals, "MICROINTERACCIONES"],
      ["critical.css", critical, "MICROINTERACCIONES DE LA BARRA"]
    ]) {
      const bloque = bloqueDeMicro(hoja, marca);
      assert.match(bloque, /@keyframes fa-tab-pop/, `${nombre}: falta el pico del icono`);
      assert.match(
        bloque,
        /\.game-tabbar \.is-active svg \{[\s\S]{0,200}animation: fa-tab-pop/,
        `${nombre}: el pico esta declarado pero no se aplica a la pestaña activa`
      );
      assert.match(bloque, /@keyframes fa-tab-label/, `${nombre}: falta la llegada de la etiqueta`);
      assert.match(
        bloque,
        /\.game-tabbar \.is-active > span \{[\s\S]{0,200}animation: fa-tab-label/,
        `${nombre}: la etiqueta no tiene su micromovimiento`
      );
      /* El ultimo fotograma del pico tiene que ser EXACTAMENTE el estado final del icono: si no, el
         icono da un saltito al terminar la animacion. Es el error mas facil de cometer al tocarlo. */
      assert.match(
        bloque,
        /100% \{ transform: translateY\(-1px\) scale\(1\.08\); \}/,
        `${nombre}: el ultimo fotograma del pico no coincide con el estado final del icono`
      );
    }
  });

  it("el nombre de los dos botones principales se ve, y la flecha esta a la derecha", () => {
    /*
      ESTA PRUEBA NACE DE UN DEFECTO MEDIDO, NO LEIDO.

      El dueño dijo: "uno dice 'ya lo abrimos' y el otro dice 'no, no, no'... no comprendo lo que
      dicen". No era el texto: era que EL NOMBRE DEL BOTON NO SE VEIA. El boton es un grid de TRES
      columnas y el componente escribe CUATRO hijos -icono, nombre, bajada y flecha-, asi que la flecha
      caia a una segunda fila y la columna del medio, la del nombre, se quedaba en CERO.

      Medido con `getBoundingClientRect` en el telefono: el `<strong>` que dice "Amistoso" tenia
      `width: 0`. En la pantalla se leia solo "Crear o ver amistosos" al lado de "8 torneos
      vinculados": dos bajadas sin sujeto y una flecha suelta abajo a la izquierda.

      Lo que se fija: que los cuatro hijos esten PUESTOS A MANO en la grilla -el nombre en la columna
      del medio, la flecha en la tercera abarcando las dos filas-. Si alguien los deja al flujo
      automatico otra vez, el nombre vuelve a desaparecer sin que nada avise.
    */
    const bloque = bloqueDeMicro(globals, "MICROINTERACCIONES");
    assert.match(bloque, /\.start-quick-switch \.start-quick-switch__button > strong \{[\s\S]{0,120}grid-column: 2;/, "el nombre tiene que ir en la columna del medio");
    assert.match(bloque, /\.start-quick-switch \.start-quick-switch__button > small \{[\s\S]{0,120}grid-column: 2;/, "la bajada tiene que ir debajo del nombre");
    assert.match(bloque, /\.start-quick-switch \.start-quick-switch__button > svg \{[\s\S]{0,120}grid-column: 3;/, "la flecha tiene que ir en la tercera columna");
    assert.match(bloque, /\.start-quick-switch \.start-quick-switch__button \{[\s\S]{0,200}grid-template-rows: auto auto;/, "la grilla necesita declarar sus dos filas");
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
      /*
        Y TAMBIEN LAS ANIMACIONES. El pico del icono activo y la llegada de la etiqueta son
        `@keyframes`, y un `@keyframes` NO lo apaga `transition: none`: sin esta linea, quien pidio no
        ver movimiento seguiria viendo el rebote en cada toque. Es la clase de detalle que hace que la
        promesa de accesibilidad sea real y no decorativa.
      */
      assert.match(reduced, /animation: none !important;/, `${nombre}: las animaciones tambien se apagan, no solo las transiciones`);
      /*
        No hace falta ninguna excepcion para que se siga viendo donde estas parado, y ese es justamente el
        motivo por el que el tinte es mejor que la barrita: el tinte es COLOR, no movimiento, asi que el
        bloque de movimiento reducido no lo toca. La señal sobrevive sola.
      */
      assert.doesNotMatch(reduced, /::after/, `${nombre}: no puede quedar ninguna excepcion para un elemento que ya no existe`);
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

  it("los dos canales dicen que hacen, y el estado no se cuenta con un cartel encima del boton", () => {
    /*
      EL DEFECTO, EN LAS PALABRAS DEL DUEÑO: "uno dice 'ya lo abrimos', y el otro dice 'no, no, no'.
      O sea, no comprendo lo que dicen".

      Los dos recuadros tenian un texto fijo, y YouTube cambiaba el suyo DESPUES de tocarlo. Quedaban
      dos formas distintas de contar lo mismo, y la que cambiaba ya no decia que hacia el boton: se leia
      un estado donde tenia que leerse una accion. Ahora los dos dicen la accion arriba y la plataforma
      abajo -"Suscribite / YouTube" y "Seguí el canal / Kick"-, y el texto no cambia NUNCA. El "ya
      estuve" se cuenta con una clase -un anillo-, no con palabras dentro del boton.

      Sigue siendo cierto lo de siempre y no se promete de mas: la app no puede verificar una
      suscripcion, asi que el anillo no dice "estas suscripto", dice "abriste el canal".
    */
    /* Se miran los archivos SIN comentarios, y no es un detalle: el comentario que explica el defecto
       NOMBRA el cartel que se saco, asi que un chequeo sobre el texto crudo lo encontraria en su propia
       explicacion. Es la misma trampa que ya se documento en `source-invariants`. */
    const sinComentarios = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
    const seguinos = sinComentarios(read("components/torneo/seguinos-en-fulbito.tsx"));
    assert.doesNotMatch(seguinos, /ya lo abrimos/, "el cartel que no se entendia no puede volver");
    assert.match(seguinos, /<strong>Suscribite<\/strong>\s*\n\s*<small>YouTube<\/small>/, "YouTube tiene que decir la accion y despues la plataforma");
    assert.match(seguinos, /<strong>Seguí el canal<\/strong>\s*\n\s*<small>Kick<\/small>/, "Kick tiene que decir lo mismo, en el mismo orden: si no, los dos recuadros se leen distinto");
    assert.match(seguinos, /is-visto/, "el estado de 'ya lo abri' tiene que seguir existiendo, como anillo");
    assert.match(read("app/globals.css"), /\.seguinos__logos \.seguinos__logo\.is-visto \{/, "el anillo tiene que estar dibujado en la hoja");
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
