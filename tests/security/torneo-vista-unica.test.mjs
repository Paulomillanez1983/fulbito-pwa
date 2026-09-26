import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

/*
  La pantalla de torneos se mudo de `arena-experience.tsx` a `components/torneo/league-board.tsx`.
  Mudar una vista es la forma mas facil de perder cosas sin que nada falle: el codigo compila, la
  pantalla se ve, y lo que ya estaba simplemente no esta mas.

  Al mudarla se perdieron dos cosas, las dos repuestas despues: el podio compacto (`StandingCompact`)
  y -en las copas por grupos- el podio de la vista "Clasificacion". Estas pruebas fijan lo que tiene
  que seguir estando, para que la proxima mudanza no lo deje afuera de nuevo.
*/
describe("la vista unica de torneos", () => {
  const board = read("components/torneo/league-board.tsx");
  const css = read("app/app/torneo-menu.css");
  const experience = read("components/arena-experience.tsx");

  it("el podio compacto se ve en toda clasificacion, no solo en las ligas", () => {
    // La condicion original, en `arena-experience.tsx`, era
    // `isLeagueTournament || leagueView === "classification"`, y las dos ramas mostraban el podio.
    assert.match(board, /<PodioCompacto equipos=\{ranking\} onAbrirEquipo=\{onAbrirEquipo\} \/>/);
    assert.doesNotMatch(
      board,
      /torneoEsLiga \? <PodioCompacto/,
      "el podio quedo condicionado a las ligas: en la vista Clasificacion de una copa desaparece"
    );
    // Las clases son las originales, que siguen definidas en globals.css: se ve como se veia.
    assert.match(board, /className="standings-compact league-podium"/);
    assert.match(board, /className="standings-row"/);
  });

  it("la copa por grupos conserva sus dos vistas", () => {
    assert.match(board, /aria-label="Vista de la competicion"/);
    const pestanias = board.slice(board.indexOf('className="tm-pestanias"'));
    const labels = [...pestanias.matchAll(/>\s*(Clasificacion|Eliminatorias)\s*</g)].map((match) => match[1]).slice(0, 2);
    assert.deepEqual(labels, ["Clasificacion", "Eliminatorias"]);
  });

  it("la columna de puntos no se va de la pantalla del telefono", () => {
    // Con las nueve columnas siempre visibles, PUNTOS -la que la mayoria mira- quedaba fuera de la
    // pantalla hasta deslizar. Las secundarias se apagan segun el ancho real del contenedor.
    for (const columna of ["G", "E", "P", "GF", "GC"]) {
      assert.match(
        board,
        new RegExp(`tm-col-sec[^>]*>\\s*${columna}\\s*<`),
        `la columna ${columna} no esta marcada para apagarse en pantalla angosta`
      );
    }
    const query = css.slice(css.indexOf("@container menu-torneo (max-width: 620px)"));
    assert.match(query.slice(0, 200), /\.tm-col-sec/);
    assert.match(query.slice(0, 200), /display:\s*none/);
    // Y la de puntos se marca aparte para que no se apague nunca.
    assert.match(board, /tm-puntos/);
    assert.match(css, /\.tm-puntos/);
  });

  it("la tabla no hereda el ancho minimo de las tablas del panel", () => {
    /*
      `globals.css` tiene una regla generica `table { width: 100%; min-width: 760px }`, que existe
      para las tablas anchas del panel de administracion.

      Sin neutralizarla, la tabla de posiciones mide 760px adentro de un telefono de 360: se ve el
      puesto y el equipo, y PUNTOS queda fuera de la pantalla hasta deslizar de costado. Medido con
      las dos hojas reales: 760px de contenido contra 334px visibles; con `min-width: 0`, 334px
      contra 334px en todos los anchos de telefono.

      Es justo el tipo de choque que no se ve leyendo el componente: las dos reglas son correctas
      por separado.
    */
    assert.match(read("app/globals.css"), /table\s*\{[^}]*min-width:\s*760px/);
    const bloque = css.slice(css.indexOf(".tm-tabla {"), css.indexOf(".tm-tabla {") + 1600);
    assert.notEqual(bloque.indexOf("min-width: 0"), -1, "la tabla de posiciones no neutraliza el min-width global");
  });

  it("la vista de torneos no usa formularios", () => {
    // Fue un pedido explicito: mejorar la parte de torneos sin caer en formularios.
    assert.doesNotMatch(board, /<form[\s>]/);
    assert.doesNotMatch(board, /<(?:input|textarea|select)[\s>]/);
  });

  it("la pantalla se dibuja desde una sola pieza", () => {
    // Una sola copia de la vista: si vuelve a aparecer adentro de `arena-experience.tsx`, hay dos
    // tablas que se pueden desincronizar.
    assert.match(experience, /import \{ LeagueBoard \} from "@\/components\/torneo\/league-board";/);
    assert.doesNotMatch(experience, /function StandingCompact\(/);
    assert.doesNotMatch(experience, /function ClassificationTables\(/);
    assert.doesNotMatch(experience, /function LeagueRoundPanel\(/);
    assert.doesNotMatch(experience, /function CompetitionTabs\(/);
  });
});
