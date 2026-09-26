import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

/*
  LA PANTALLA DE CARGA

  Mientras el modulo de la app baja, se ve una pantalla que dibuja lo que va a llegar: la portada
  del torneo, el podio y la tabla con sus columnas de verdad. Estas pruebas cuidan las decisiones
  que no se ven en una captura: que sea una promesa y no contenido, que la barra no mienta, y que
  quien pidio menos movimiento no reciba movimiento.
*/
describe("la pantalla de carga", () => {
  const loader = read("components/arena-experience-loader.tsx");
  const css = read("app/globals.css");

  it("dibuja la pantalla que va a llegar, no bloques genericos", () => {
    // La portada, el podio y la tabla, con la columna de puntos marcada aparte.
    for (const pieza of ["fa-carga__portada", "fa-carga__podio", "fa-carga__tabla", "fa-carga__columna-fuerte"]) {
      assert.match(loader, new RegExp(`"${pieza}"`), `falta la pieza ${pieza}`);
    }
    // Tres filas, como una tabla de verdad.
    assert.equal((loader.match(/className="fa-carga__tabla-fila"/g) ?? []).length, 3);
  });

  it("lo que se dibuja no se anuncia", () => {
    // El esqueleto es una promesa visual: si un lector de pantalla lo leyera, anunciaria contenido
    // que no existe. Lo que anuncia el estado real es el indicador, que tiene `role="status"`.
    assert.match(loader, /aria-hidden="true" className="fa-carga"/);
  });

  it("la barra no miente", () => {
    // Nunca llega al 100%: se frena cerca del final, porque nadie sabe cuanto falta de verdad.
    const fotogramas = css.slice(css.indexOf("@keyframes fa-carga-avanza"), css.indexOf("@keyframes fa-carga-avanza") + 200);
    assert.match(fotogramas, /from \{ --fa-carga: \d+%; \}/);
    assert.match(fotogramas, /to \{ --fa-carga: (8[0-9]|9[0-9])%; \}/);
    // Y la curva esta escrita con `linear()`, que es una curva por puntos en una sola declaracion.
    assert.match(css, /animation: fa-carga-avanza 9s linear\(0 0%, \.49 18%, \.82 55%, 1 100%\) forwards/);
    // Para animar el porcentaje hay que declararlo animable: sin `@property` salta de golpe.
    assert.match(css, /@property --fa-carga \{\s*syntax: "<percentage>";/);
  });

  it("no aparece al instante, para no parpadear", () => {
    // Si la carga tarda 80 ms, un esqueleto que aparece y se va se ve peor que no poner nada.
    const inicio = css.indexOf(".fa-carga {");
    const regla = css.slice(inicio, css.indexOf("}", inicio));
    assert.match(regla, /opacity: 0;/);
    assert.match(regla, /animation: fa-carga-entra 240ms ease 250ms forwards/);
  });

  it("el escudo no es un cuadrado redondeado", () => {
    /*
      `corner-shape: squircle` con `border-radius: 50%` deja de ser un circulo y pasa a ser una
      superelipse. Aplicado al escudo, el podio mostraba un cuadrado. Se vio en la captura.
    */
    const bloque = css.slice(css.indexOf("@supports (corner-shape: squircle)"));
    const regla = bloque.slice(0, bloque.indexOf("}"));
    assert.match(regla, /\.fa-carga__portada/);
    assert.doesNotMatch(regla, /\.fa-carga__escudo/, "el escudo volvio a quedar como superelipse");
  });

  it("quien pidio menos movimiento no recibe movimiento", () => {
    const reducido = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
    assert.match(reducido, /\.fa-carga \{[\s\S]{0,80}opacity: 1;\s*animation: none;/);
    assert.match(reducido, /\.fa-carga__barra i \{[\s\S]{0,80}animation: none;/);
    assert.match(reducido, /::after \{\s*display: none;/);
  });

  it("las tecnicas nuevas estan detras de su comprobacion", () => {
    assert.match(css, /@supports \(animation-delay: calc\(sibling-index\(\) \* 1s\)\)/);
    assert.match(css, /@supports \(corner-shape: squircle\)/);
    // Y el ancho de las lineas del titulo se reparte, en vez de dejar una palabra sola abajo.
    assert.match(css, /\.arena-loading-shell \.console-hero-panel--2026 h1 \{\s*text-wrap: balance;/);
  });
});
