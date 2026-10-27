import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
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
    /*
      El bloque entero queda detras de la tira, no solo su contenido. El 07/10/2026 el dueño pidio que
      la agenda fuera una tira que se desliza -el partido que viene adelante, un anterior para volver,
      puntitos abajo- asi que la condicion dejo de ser `nextMatch`: ahora es la lista armada por
      `lib/agenda-del-inicio.ts`, que puede traer solo el anterior cuando no queda nada por jugar.
      Lo que esta prueba protege sigue siendo lo mismo: que la agenda no sea un bloque vacio.
    */
    assert.match(experience, /!showModeFocus && itemsDeLaAgenda\.length \? \(\s*<HomeSection hint="Lo que viene" title="Tu agenda">\s*<AgendaDelInicio/);
    assert.match(experience, /posicionInicial=\{posicionInicialDeLaAgenda\(agenda\)\}/);
    // Y el estado vacio que ocupaba el primer lugar ya no esta.
    assert.doesNotMatch(experience, /Tu calendario empieza vacio/);
  });

  it("el resto de los estados vacios de la app siguen existiendo", () => {
    // Esto era del inicio, no de todos: hay pantallas donde el vacio tambien informa, y ahi se
    // queda. Si alguna se saca, tiene que ser una decision, no un efecto de este cambio.
    /*
      El texto cambio dos veces, y el motivo manda. El 06/10/2026 porque se filtro la lista para que muestre
      SOLO lo que falta jugar -antes encabezaba un partido del 29 de septiembre que nunca se jugo-. El
      07/10/2026 se le agrego "tuyos", porque el estado vacio se contradecia con la pantalla: decia "sin
      partidos por jugar" arriba y abajo estaban las siete tarjetas "POR JUGAR" del fixture de la copa. No
      eran los mismos partidos -el fixture es de todos, este bloque es de tu equipo- y el texto no lo decia.

      Lo que esta prueba protege sigue siendo lo mismo: que el estado vacio EXISTA, y que sacarlo sea una
      decision y no un descuido.
    */
    assert.match(experience, /Todavia no tenes partidos tuyos por jugar/);
    assert.match(experience, /Sin fixture adicional/);
  });

  it("los caminos para empezar siguen a la vista", () => {
    // Sacar la agenda vacia no deja al usuario nuevo sin saber que hacer: el bloque de abajo es el
    // que da las tres formas de empezar.
    assert.match(experience, /title="¿Qué querés hacer\?">/);
    assert.match(experience, /<StartGuidePanel/);
  });

  it("la tienda se alcanza desde el boton de la barra, y ya no hay tarjeta en el cuerpo", () => {
    /*
      CAMBIO DEL 07/10/2026, pedido por el dueño: "donde dice tiendas, compra y vendé, lo saquemos porque
      ya lo tenemos al botón en la barra superior". La tarjeta del inicio habia sido NECESARIA mientras la
      barra no tenia su boton -estando adentro de la app, la seccion no se alcanzaba desde ningun lado-.
      El intento de moverla habia fallado por una razon que no era el ancho: metia un cuarto hijo en un
      grid de TRES columnas, y la barra se abria en dos filas (122 px de alto contra 72, con la marca y
      los accesos superpuestos 130 px). Ese problema ya esta resuelto -el boton vive adentro del grupo de
      accesos-, asi que el segundo camino repetia en el cuerpo lo que ya estaba a un toque arriba.

      Lo que esta prueba tiene que cuidar ahora es que QUEDE UNO: si los dos desaparecen, Tiendas no se
      alcanza desde adentro de la app.
    */
    assert.doesNotMatch(experience, /<ModeCardGrid/, "la tarjeta de tiendas salio del inicio");
    assert.match(read("components/topbar-store-access.tsx"), /className="game-topbar__acceso"/);
    assert.match(css, /\.game-topbar__acceso \{/);
  });
});
