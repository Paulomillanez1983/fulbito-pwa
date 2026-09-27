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
*/
describe("el inicio no muestra huecos", () => {
  const experience = read("components/arena-experience.tsx");
  const css = read("app/globals.css");

  it("la agenda solo existe cuando hay partido", () => {
    // El bloque entero queda detras de `nextMatch`, no solo su contenido.
    assert.match(experience, /!showModeFocus && nextMatch \? \(\s*<HomeSection hint="Lo que viene" title="Tu agenda">/);
    // Y el estado vacio que ocupaba el primer lugar ya no esta.
    assert.doesNotMatch(experience, /Tu calendario empieza vacio/);
  });

  it("el resto de los estados vacios de la app siguen existiendo", () => {
    // Esto era del inicio, no de todos: hay pantallas donde el vacio tambien informa, y ahi se
    // queda. Si alguna se saca, tiene que ser una decision, no un efecto de este cambio.
    assert.match(experience, /Todavia no tenes fixture personal/);
    assert.match(experience, /Sin fixture adicional/);
  });

  it("los caminos para empezar siguen a la vista", () => {
    // Sacar la agenda vacia no deja al usuario nuevo sin saber que hacer: el bloque de abajo es el
    // que da las tres formas de empezar.
    assert.match(experience, /title="¿Qué querés hacer\?">/);
    assert.match(experience, /<StartGuidePanel/);
  });

  it("la tarjeta de la tienda sigue estando", () => {
    /*
      Se intento mover la tienda a un boton fijo en la barra de arriba, para liberar este lugar.
      No se pudo: con la marca mas los cuatro accesos que ya hay, la fila se parte en dos lineas en
      un telefono de 384 px -medido en el dispositivo-, y una barra partida se ve peor que una
      tarjeta de mas. Moverla necesita reestructurar la barra, y eso no se hace a medias.

      Esta prueba queda para que la tarjeta no desaparezca sin que nadie lo note: la tienda se
      alcanza desde aca y desde el menu de la cuenta, y perder los dos caminos dejaria la seccion
      inalcanzable estando adentro de la app.
    */
    assert.match(experience, /<ModeCardGrid entries=\{\[\{ key: "stores", onClick: \(\) => setActiveTab\("stores"\) \}\]\} \/>/);
    assert.match(css, /\.game-topbar \{/);
  });
});
