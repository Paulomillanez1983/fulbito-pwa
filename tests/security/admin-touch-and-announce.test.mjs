import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

const read = (ruta) => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");

/** El cuerpo de una regla de CSS, para mirar lo que declara sin depender del resto del archivo. */
function cuerpoDeRegla(css, selector) {
  const coincidencia = css.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}"));
  assert.ok(coincidencia, `no se encontro la regla ${selector}`);
  return coincidencia[1];
}

const globals = read("app/globals.css");
const shell = read("app/admin/admin-shell.css");

describe("el piso de las areas tactiles", () => {
  it("se declara una sola vez, y las reglas lo usan", () => {
    // Medido en el telefono: los campos de los formularios quedaban en 36 px, las etiquetas de
    // busqueda en 38, los chips de la barra en 36 y el enlace de la marca en 40. Ninguno llegaba
    // a 44. El valor se declara una vez y lo demas lo referencia: con el numero repetido, la
    // proxima pantalla nace con el piso viejo.
    assert.match(globals, /--toque: 44px;/);
    assert.match(cuerpoDeRegla(shell, ".admin-sections__item"), /min-height: var\(--toque\)/);
    assert.match(cuerpoDeRegla(globals, ".admin-hero-actions a"), /min-height: var\(--toque\)/);
    assert.match(cuerpoDeRegla(globals, ".admin-ad-check-field"), /min-height: var\(--toque\)/);
    assert.match(globals, /\.admin-ad-form input,\s*\n\.admin-ad-form select \{\s*\n\s*min-height: var\(--toque\)/);
  });

  it("no queda ningun piso viejo escrito en los lugares que lo tenian", () => {
    // Los cuatro lugares donde vivia el piso viejo, uno por uno: si alguno vuelve a su numero
    // suelto, el piso nuevo lo tapa, pero el archivo volveria a decir dos cosas distintas.
    for (const [css, selector] of [
      [globals, ".admin-hero-actions a"],
      [globals, ".admin-ad-check-field"],
      [shell, ".admin-sections__item"]
    ]) {
      const cuerpo = cuerpoDeRegla(css, selector);
      assert.doesNotMatch(cuerpo, /min-height:\s*(?:3[0-9]|4[0-3])px/, `${selector}: quedo el piso viejo`);
    }
    assert.doesNotMatch(globals, /\.admin-ad-form input,\s*\n\.admin-ad-form select \{\s*\n\s*min-height:\s*(?:3[0-9]|4[0-3])px/);
  });

  it("se aplica a todo lo que se toca, desde un solo lugar", () => {
    const bloque = shell.slice(shell.indexOf("EL PISO DE 44 PX"));
    assert.ok(bloque.length > 0, "no esta el bloque del piso");
    // Los campos, los desplegables y las areas de texto.
    assert.match(bloque, /input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\):not\(\[type="hidden"\]\)/);
    assert.match(bloque, /, select, textarea\) \{\s*\n\s*min-height: var\(--toque\)/);
    // Y las piezas con los que se interactua: la barra, la marca, las busquedas.
    for (const clase of [".admin-sections__item", ".admin-brand-link", ".admin-list-controls label", ".admin-search-field"]) {
      assert.ok(bloque.includes(clase), `${clase}: no esta en el piso`);
    }
  });

  it("ninguna regla del panel deja un control por debajo del piso", () => {
    // POR QUE SE REVISAN TODAS LAS REGLAS Y NO SOLO LAS QUE SE VEN
    //
    // La primera medición en el teléfono encontró las anclas del panel en 40 px aunque el piso ya
    // estaba escrito: una regla móvil posterior, con `!important`, fijaba el alto viejo y ganaba
    // sobre el piso nuevo. Y hay superficies que sólo se miden cuando alguien las abre —la
    // campanita, los avisos, los modales—: ahí el dedo también toca, aunque la auditoría no las
    // vea. Por eso la revisión es sobre el archivo, no sobre lo que está a la vista.
    const interactivo = /(^|[\s,>])(a|button|input|select|textarea|summary)([\s,:.{]|$)|__item|hero-actions|list-controls|search-field|ad-check|ad-range|admin-field|request-tabs/;
    // Una sola regla mezcla una insignia con un enlace. La insignia NO lleva el piso -es un dato,
    // no un control, e inflarla la deforma-, y el enlace tiene su propia regla con el piso. Esa
    // regla queda afuera de la revisión, y abajo se exige que la del enlace siga estando.
    const mezclada = ".admin-topbar-actions span,";

    // Los comentarios se descartan antes de mirar: si no, el comentario que explica una regla
    // queda pegado a su selector y la comparacion falla por la explicacion, no por el alto.
    const sinComentarios = (globals + "\n" + shell).replace(/\/\*[\s\S]*?\*\//g, "");

    const faltas = [];
    for (const regla of sinComentarios.match(/[^{}]+\{[^{}]*\}/g) || []) {
      const corte = regla.indexOf("{");
      const selector = regla.slice(0, corte).trim();
      if (!selector.includes("admin-") && !/plan-payment-form|creator-form|payment-thread/.test(selector)) continue;
      if (!interactivo.test(selector)) continue;
      if (selector.replace(/\s+/g, " ").includes(mezclada)) continue;

      for (const [, valor] of regla.slice(corte + 1).matchAll(/min-height:\s*([^;]+);/g)) {
        const limpio = valor.trim();
        if (limpio.includes("var(")) continue;
        const numero = parseInt(limpio, 10);
        // El cero es a propósito en dos casos: el deslizador y la casilla viven dentro de una
        // etiqueta que ya tiene el piso, y agrandarlos los deformaría.
        if (numero === 0) continue;
        if (Number.isFinite(numero) && numero < 44) faltas.push(`${selector.replace(/\s+/g, " ")} -> ${limpio}`);
      }
    }

    assert.deepEqual(faltas, [], `reglas del panel por debajo del piso:\n${faltas.join("\n")}`);
    // Y la excepción no puede quedar como un agujero: el enlace tiene que tener su piso aparte.
    assert.match(globals, /\.admin-topbar-actions a \{\s*\n\s*min-height: var\(--toque\) !important;/);
  });

  it("deja afuera lo que tiene que quedar chico, y dice por que", () => {
    const bloque = shell.slice(shell.indexOf("EL PISO DE 44 PX"));
    // La casilla y el boton de opcion son chicos a proposito: agrandarlos los deforma. Quien
    // recibe el toque es la etiqueta que los envuelve, y esa si tiene el piso.
    assert.match(bloque, /Las casillas y los botones de opción/);
    assert.doesNotMatch(bloque, /min-height: var\(--toque\)[^}]*\}\s*\n\s*\.admin-shell :is\(input\[type="checkbox"\]/);
  });
});

describe("lo que se anuncia al ordenar o filtrar", () => {
  it("la cuenta de la lista es una region viva", () => {
    // Sin region viva, filtrar reordenar la lista en silencio: quien usa un lector de pantalla no
    // se entera de que el resultado cambio.
    const controles = read("components/admin-list-controls.tsx");
    assert.match(controles, /<span aria-live="polite" role="status">\s*\n\s*\{count\} \{label\}/);
    // El numero de pagina cambia en otro momento que la cuenta, asi que tiene la suya.
    assert.match(controles, /<strong aria-live="polite">\{page\}\/\{totalPages\}<\/strong>/);
  });

  it("cada filtro dice cual esta elegido, y no solo con color", () => {
    // Un filtro activo que se distingue solo por el color queda invisible para quien no lo ve: el
    // lector de pantalla lee los cinco botones como si ninguno estuviera elegido. Cuatro paneles
    // ya lo hacian bien; estos cinco no.
    const casos = [
      ["components/admin-advertising-panel.tsx", /aria-pressed=\{filter === value\}/],
      ["components/admin-payments-panel.tsx", /aria-pressed=\{filter === value\}\s*\n\s*className=\{filter === value/],
      ["components/admin-payments-panel.tsx", /aria-pressed=\{filter === value\}\s*\n\s*className=\{filter === value/],
      ["components/admin-tournaments-panel.tsx", /aria-pressed=\{bucket === value\}/],
      ["components/admin-venues-panel.tsx", /aria-pressed=\{filter === value\}/]
    ];
    for (const [archivo, patron] of casos) {
      assert.match(read(archivo), patron, `${archivo}: falta decir cual esta elegido`);
    }

    // Y ningun filtro del panel puede quedar sin decirlo.
    for (const archivo of [
      "components/admin-advertising-panel.tsx",
      "components/admin-payments-panel.tsx",
      "components/admin-tournaments-panel.tsx",
      "components/admin-venues-panel.tsx"
    ]) {
      const fuente = read(archivo);
      const botones = fuente.match(/<button[^>]*className=\{[^}]*=== value \? "is-active"[^>]*>/g) || [];
      const conAria = botones.filter((boton) => boton.includes("aria-pressed"));
      assert.equal(
        conAria.length,
        botones.length,
        `${archivo}: ${botones.length - conAria.length} filtro(s) se distinguen solo por color`
      );
    }
  });
});
