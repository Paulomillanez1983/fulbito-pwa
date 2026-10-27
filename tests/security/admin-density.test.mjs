import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

import {
  atributoDeDensidad,
  claveDeDensidad,
  densidadDe,
  densidadPorDefecto,
  descripcionDeDensidad,
  densidades,
  esDensidad,
  guionDeArranqueDeDensidad,
  nombreDeDensidad,
  siguienteDensidad
} from "../../lib/densidad.ts";

const read = (ruta) => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");

/** El cuerpo de una regla de CSS, para mirar lo que declara. */
function cuerpoDeRegla(css, selector) {
  const coincidencia = css.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}"));
  assert.ok(coincidencia, `no se encontro la regla ${selector}`);
  return coincidencia[1];
}

const globals = read("app/globals.css");

describe("la densidad: los tres modos", () => {
  it("son tres, con nombre y con explicacion", () => {
    assert.deepEqual([...densidades], ["compacto", "comodo", "amplio"]);
    for (const densidad of densidades) {
      assert.ok(nombreDeDensidad[densidad]?.trim(), `${densidad}: le falta el nombre`);
      assert.ok(descripcionDeDensidad[densidad]?.trim(), `${densidad}: le falta la explicacion`);
    }
    assert.equal(densidadPorDefecto, "comodo", "el neutro es comodo");
  });

  it("lo guardado en el navegador no se cree: se valida", () => {
    // Lo que hay en el almacenamiento lo puede editar cualquiera, y un valor raro tiene que caer
    // en el modo neutro en vez de dejar la pantalla sin densidad.
    assert.equal(densidadDe("compacto"), "compacto");
    assert.equal(densidadDe("amplio"), "amplio");
    for (const basura of [null, undefined, "", "COMPACTO", "compactísimo", "0", "{}", "comodo "]) {
      assert.equal(densidadDe(basura), densidadPorDefecto, `"${basura}" tiene que caer en el neutro`);
    }
    assert.equal(esDensidad("amplio"), true);
    assert.equal(esDensidad(3), false);
    assert.equal(esDensidad({}), false);
    assert.equal(esDensidad(null), false);
  });

  it("se recorre de a uno y vuelve al principio", () => {
    assert.equal(siguienteDensidad("compacto"), "comodo");
    assert.equal(siguienteDensidad("comodo"), "amplio");
    assert.equal(siguienteDensidad("amplio"), "compacto");
  });

  it("el guion de arranque aplica lo elegido antes del primer pintado", () => {
    const guion = guionDeArranqueDeDensidad();
    // La clave y los valores validos salen de las mismas constantes: si cambian alla, cambian aca.
    assert.ok(guion.includes(JSON.stringify(claveDeDensidad)), "el guion tiene que leer la misma clave");
    assert.ok(guion.includes(JSON.stringify(atributoDeDensidad)), "el guion tiene que poner el mismo atributo");
    for (const densidad of densidades) assert.ok(guion.includes(`"${densidad}"`), `${densidad}: el guion no la acepta`);
    // Un valor guardado que no sirve no puede aplicarse.
    assert.match(guion, /indexOf\(guardada\) !== -1/);
    // Y si el navegador tiene el almacenamiento bloqueado, se pierde recordar la eleccion y nada
    // mas: la pantalla no puede romperse por eso.
    assert.match(guion, /try \{/);
    assert.match(guion, /catch \(error\) \{\}/);
  });
});

describe("la densidad: donde actua y donde no", () => {
  it("los modos mueven el aire, nunca la tipografia", () => {
    // El antipatron que hay que evitar es achicar la letra para entrar mas filas. El modo compacto
    // saca aire, no legibilidad: por eso ninguna regla de densidad puede tocar el tamano de letra.
    for (const selector of ['[data-densidad="compacto"]', '[data-densidad="amplio"]']) {
      const cuerpo = cuerpoDeRegla(globals, selector);
      assert.doesNotMatch(cuerpo, /font-size/, `${selector}: la densidad no puede tocar la tipografia`);
      assert.doesNotMatch(cuerpo, /line-height/, `${selector}: la densidad no puede tocar la tipografia`);
    }
    // Y el piso de las areas tactiles es el mismo en todos los modos.
    assert.doesNotMatch(globals, /\[data-densidad="[a-z]+"\][^{]*\{[^}]*min-height/);
  });

  it("el modo neutro vive en la raiz y los otros dos lo cambian", () => {
    const raiz = globals.slice(globals.indexOf(":root {"), globals.indexOf("* { box-sizing"));
    assert.match(raiz, /--denso-gap: 10px/);
    assert.match(raiz, /--denso-pad: 12px/);
    assert.match(cuerpoDeRegla(globals, '[data-densidad="compacto"]'), /--denso-gap: 7px/);
    assert.match(cuerpoDeRegla(globals, '[data-densidad="amplio"]'), /--denso-gap: 14px/);
  });

  it("actua en las filas que se llevan el alto, no en cualquier lado", () => {
    // Medido antes de elegir: en `/admin` la mitad del contenido son renglones repetidos -las
    // tarjetas de aceptaciones legales, las de equipos, los bloques del vivo-, y en canchas las
    // tarjetas de sede. Ahi esta el alto, asi que ahi actua la densidad.
    const filas = [
      [".admin-legal-list", "--denso-gap"],
      [".admin-legal-card", "--denso-pad"],
      [".admin-team-grid", "--denso-gap"],
      [".admin-team-card", "--denso-pad"],
      [".admin-venue-grid", "--denso-gap"],
      [".admin-live-block", "--denso-gap"],
      [".admin-live-permission-list", "--denso-gap"],
      [".admin-review-panel", "--denso-gap"]
    ];
    for (const [selector, variable] of filas) {
      assert.match(cuerpoDeRegla(globals, selector), new RegExp(`var\\(${variable}\\)`), `${selector}: no usa ${variable}`);
    }
  });
});

describe("la densidad: donde se elige", () => {
  it("el control va con los controles de la lista, y se ve que dice", () => {
    const controles = read("components/admin-list-controls.tsx");
    assert.match(controles, /import \{ DensidadDeLaLista \} from "@\/components\/admin-density"/);
    assert.match(controles, /<DensidadDeLaLista \/>/);
    // La barra tiene cuatro columnas: busqueda, cuenta, paginacion y densidad.
    assert.match(cuerpoDeRegla(globals, ".admin-list-controls"), /grid-template-columns: minmax\(190px, 1fr\) auto auto auto/);

    const control = read("components/admin-density.tsx");
    assert.match(control, /<span className="admin-field__nombre">Densidad<\/span>/, "el control tiene que decir que es");
    assert.match(control, /<select/, "se elige, no se adivina");
    for (const densidad of densidades) assert.match(control, /densidades\.map/, `${densidad}: tiene que ofrecerse`);
  });

  it("la eleccion se recuerda", () => {
    const control = read("components/admin-density.tsx");
    assert.match(control, /window\.localStorage\.getItem\(claveDeDensidad\)/);
    assert.match(control, /window\.localStorage\.setItem\(claveDeDensidad, valor\)/);
    // Con el almacenamiento bloqueado la pantalla igual queda como se pidio.
    assert.match(control, /catch \{\s*\n\s*\/\/ Sin almacenamiento/);
  });

  it("el primer dibujo es el mismo en el servidor y en el navegador", () => {
    // Si el estado inicial leyera el almacenamiento, el servidor dibujaria un modo y el navegador
    // otro: es el error de hidratacion. Por eso arranca en el neutro y la eleccion entra despues,
    // y el salto lo evita el guion del encabezado.
    const control = read("components/admin-density.tsx");
    assert.match(control, /useState<Densidad>\(densidadDe\(null\)\)/);
    assert.doesNotMatch(control, /useState<Densidad>\([^)]*localStorage/);

    const envase = read("app/admin/layout.tsx");
    assert.match(envase, /import \{ guionDeArranqueDeDensidad \} from "@\/lib\/densidad"/);
    assert.match(envase, /dangerouslySetInnerHTML=\{\{ __html: guionDeArranqueDeDensidad\(\) \}\}/);
  });
});
