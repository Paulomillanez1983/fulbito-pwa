import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

/*
  EL INICIO NO MUESTRA HUECOS

  La agenda ocupaba el primer lugar del inicio SIEMPRE, y su estado normal era el vacio: lo primero
  que veia alguien que volvia era un bloque que decia "tu calendario empieza vacio". Un bloque cuyo
  contenido es "todavia no" no informa, ocupa: empuja hacia abajo lo que si contesta.

  Y la tienda ocupaba una tarjeta entera para algo que se usa cada tanto.
*/
describe("el inicio no muestra huecos", () => {
  const experience = read("components/arena-experience.tsx");
  const nav = read("components/game-navigation.tsx");
  const css = read("app/globals.css");

  it("la agenda solo existe cuando hay partido", () => {
    // El bloque entero queda detras de `nextMatch`, no solo su contenido.
    assert.match(experience, /!showModeFocus && nextMatch \? \(\s*<HomeSection hint="Lo que viene" title="Tu agenda">/);
    // Y el estado vacio que ocupaba el primer lugar ya no esta.
    assert.doesNotMatch(experience, /Tu calendario empieza vacio/);
    // El resto de los estados vacios de la app siguen existiendo: esto era del inicio, no de todos.
    assert.match(experience, /Todavia no tenes fixture personal/);
  });

  it("la tienda deja de ocupar una tarjeta en el cuerpo del inicio", () => {
    assert.doesNotMatch(experience, /<ModeCardGrid/);
    assert.doesNotMatch(experience, /from "@\/components\/mode-card-grid"/);
  });

  it("la tienda pasa a un acceso fijo en la barra de arriba", () => {
    assert.match(experience, /aria-label="Tiendas"/);
    assert.match(experience, /className="game-topbar__acceso"/);
    assert.match(experience, /onClick=\{\(\) => setActiveTab\("stores"\)\}/);
    // Marcada cuando se esta adentro: la tienda no tiene pestaña propia, asi que la barra de abajo
    // sigue resaltando Inicio y sin la marca parecia que la app se habia perdido.
    assert.match(experience, /aria-current=\{active === "stores" \? "page" : undefined\}/);
    assert.match(css, /\.game-topbar__acceso \{/);
    assert.match(css, /\.game-topbar__acceso\[aria-current="page"\] \{/);
  });

  it("el hueco nuevo de la barra es opcional y va antes del menu del usuario", () => {
    // Opcional: las otras pantallas que usan la barra no tienen que pasar nada.
    assert.match(nav, /actions\?: ReactNode;/);
    const cabecera = nav.slice(nav.indexOf("export function GameTopbar"));
    const orden = cabecera.slice(cabecera.indexOf("<header"), cabecera.indexOf("</header>"));
    assert.ok(
      orden.indexOf("{actions}") < orden.indexOf("{userMenu}"),
      "el acceso fijo tiene que ir antes del menu del usuario"
    );
  });

  it("la barra de abajo sigue con sus seis pestañas", () => {
    // Este trabajo no toca la barra: la garantia esta en `bottom-tabbar.test.mjs`, y aca se deja
    // dicho que el componente compartido cambio solo en el hueco de arriba.
    assert.match(nav, /export function GameTabbar/);
    assert.doesNotMatch(nav, /game-topbar__acceso/);
  });
});
