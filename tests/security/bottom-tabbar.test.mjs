import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/** Las etiquetas de la barra, en el orden en que se ven. */
const expectedOrder = ["Inicio", "Partidos", "Torneos", "Equipo", "Canchas", "Profes"];

describe("fila de pestañas de abajo", () => {
  const experience = read("components/arena-experience.tsx");
  const boot = read("components/home-boot-shell.tsx");
  const loader = read("components/arena-experience-loader.tsx");

  it("respeta el orden y las etiquetas de la maqueta", () => {
    // La maqueta muestra Torneos en plural, y Canchas antes que Equipo. La app
    // tenia "Torneo" y Equipo antes que Canchas.
    // El recorte arranca en `const tabs:` porque el archivo tiene OTROS arreglos
    // con `label:` (las sub-pestañas de la plantilla) que no son la barra.
    const tabsBlock = experience.slice(experience.indexOf("const tabs:"));
    const labels = [...tabsBlock.matchAll(/label: "(\w+)"/g)].map((match) => match[1]).slice(0, 6);
    assert.deepEqual(labels, expectedOrder);
    assert.doesNotMatch(tabsBlock.slice(0, 900), /label: "Torneo"/);
  });

  it("la home sin sesion usa el mismo orden", () => {
    const homeLabels = [...boot.matchAll(/<span>(\w+)<\/span>/g)].map((match) => match[1]);
    assert.deepEqual(homeLabels, expectedOrder);
  });

  it("el arranque de la app usa el mismo orden", () => {
    // El arranque tiene dos barras (la de carga y la de la home): las dos.
    assert.match(loader, /\["Inicio", "Partidos", "Torneos", "Equipo", "Canchas", "Profes"\]\.map/);
    const bootBar = [...loader.matchAll(/\{ (?:className: "[\w -]*", )?label: "(\w+)"/g)].map((match) => match[1]);
    assert.deepEqual(bootBar, expectedOrder);
  });

  it("en la maqueta la fila tiene pintada una sola pestaña", () => {
    // Las tres hojas tienen que neutralizar el color propio de las pestañas que
    // NO estan seleccionadas: si no, Canchas y Profes se ven "activas" siempre y
    // la fila muestra tres seleccionadas a la vez.
    for (const file of ["app/critical.css", "app/globals.css"]) {
      const css = read(file);
      assert.match(css, /\.is-venue-tab:not\(\.is-active\)/, `${file} no apaga Canchas cuando no esta activa`);
      assert.match(css, /\.is-professors-tab:not\(\.is-active\)/, `${file} no apaga Profes cuando no esta activa`);
    }
  });

  it("la home pinta la pestaña de Profes como la app", () => {
    // En la home, Profes salia gris porque el estilo solo existia en globals.css.
    assert.match(read("app/critical.css"), /\.game-tabbar \.is-professors-tab \{/);
  });

  it("las seis pestañas entran en una sola fila en las DOS hojas", () => {
    // Con `repeat(5, ...)` y seis pestañas, la sexta caia en una segunda fila y la
    // barra, que es position fixed, crecia hacia abajo fuera de la pantalla. Una
    // hoja ya lo tenia arreglado y la otra habia quedado con el bug.
    for (const file of ["app/critical.css", "app/globals.css"]) {
      const css = read(file);
      const tabbar = css.slice(css.indexOf(".game-tabbar {"), css.indexOf(".game-tabbar {") + 900);
      assert.match(tabbar, /grid-auto-flow: column;/, `${file} no reparte las columnas solo`);
      assert.match(tabbar, /grid-auto-columns: 1fr;/, `${file} no reparte las columnas solo`);
      assert.doesNotMatch(tabbar, /grid-template-columns: repeat\(5,/, `${file} sigue con cinco columnas para seis pestañas`);
    }
  });
});
