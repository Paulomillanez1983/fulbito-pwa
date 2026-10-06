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
    /*
      El texto cambio el 06/10/2026, y el motivo manda: "Mi agenda" ahora dice "partidos por jugar"
      porque ademas se la filtro para que muestre SOLO lo que falta jugar. Antes encabezaba un partido
      del 29 de septiembre que nunca se jugo. Lo que esta prueba protege sigue siendo lo mismo: que el
      estado vacio EXISTA, y que sacarlo sea una decision y no un descuido.
    */
    assert.match(experience, /Todavia no tenes partidos por jugar/);
    assert.match(experience, /Sin fixture adicional/);
  });

  it("los caminos para empezar siguen a la vista", () => {
    // Sacar la agenda vacia no deja al usuario nuevo sin saber que hacer: el bloque de abajo es el
    // que da las tres formas de empezar.
    assert.match(experience, /title="¿Qué querés hacer\?">/);
    assert.match(experience, /<StartGuidePanel/);
  });

  it("la tienda se alcanza desde la tarjeta del inicio y desde la barra", () => {
    /*
      La tarjeta del inicio existe porque, estando adentro de la app, la seccion no se alcanzaba
      desde ningun lado. Despues se probo moverla a un boton en la barra de arriba y no se pudo,
      pero la razon que se anoto era la equivocada: el intento metia un cuarto hijo en un grid de
      TRES columnas, asi que la barra se abria en DOS filas -medido con la hoja real a 384 px:
      122 px de alto contra 72, con la marca y los accesos superpuestos 130 px-. No era el ancho,
      y por eso esconder el nombre de la app no arreglaba nada.

      Ahora la barra tiene su boton -adentro del grupo de accesos, que es donde el grid sigue
      teniendo tres hijos- y la tarjeta se queda: es el segundo camino, el que encuentra quien no
      esta buscando la tienda. Perder los dos dejaria la seccion inalcanzable desde adentro.
    */
    assert.match(experience, /<ModeCardGrid entries=\{\[\{ key: "stores", onClick: \(\) => setActiveTab\("stores"\) \}\]\} \/>/);
    assert.match(read("components/topbar-store-access.tsx"), /className="game-topbar__acceso"/);
    assert.match(css, /\.game-topbar__acceso \{/);
  });
});
