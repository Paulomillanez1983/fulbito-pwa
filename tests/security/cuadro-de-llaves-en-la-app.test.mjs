import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  EL MISMO TORNEO, DIAGRAMADO UNA SOLA VEZ.

  EL REPORTE DEL DUEÑO, TEXTUAL: "en el sorteo se arma como una llave de octavos de final, pero
  despues, en el mismo torneo, es como una tabla, no como octavos de final".

  La causa era literal: el sorteo (y el tablero que sale al aire) dibujan la eliminacion directa como
  un cuadro, con `lib/cuadro-de-llaves.ts`; la pestaña de torneos, en cambio, caia en la rama de
  clasificacion y mostraba ESE MISMO torneo como una tabla de equipos con cero puntos. Dos diagramas
  para la misma cosa.

  Lo que cuidan estas pruebas:

    1. PARTIDOS usa el torneo elegido. Antes, cuando el torneo no tenia fixture cargado, caia en
       `data.matches` y mostraba los partidos de TODOS los torneos vinculados, sin decir nada.
    2. EL CUADRO ES EL DE KNOCKOUT. Un torneo de eliminacion directa abre en su cuadro y no ofrece
       la pestaña de clasificacion, que no lleva a ninguna parte.
    3. NO HAY UN SEGUNDO MOTOR. La forma del arbol la sigue armando `armarCuadro` y quien pasa de
       ronda lo sigue decidiendo `ganadorDeLlave`: el cuadro de la app es presentacion, no una
       segunda cuenta de la estructura.
    4. LA PANTALLA CON TOPE NO CRECE. El cuadro vive en su propio archivo.
*/

describe("el cuadro de llaves, adentro de la app", () => {
  const experiencia = read("components/arena-experience.tsx");
  const tablero = read("components/torneo/league-board.tsx");
  const cuadro = read("components/torneo/cuadro-de-llaves-board.tsx");

  it("Partidos muestra los partidos del torneo elegido, no los de todos", () => {
    // La rama que listaba TODO (`data.matches`) cuando el torneo no tenia fixture ya no esta: era la
    // que mezclaba copas distintas bajo el titulo de una sola.
    assert.doesNotMatch(
      experiencia,
      /\) : data\.matches\.length && !personalTournamentMatches\.length \? \(/,
      "volvio el calendario de todos los torneos adentro del fixture de uno"
    );
    // Y el estado sin torneo dice que hay que elegir uno, en vez de quedar vacio.
    assert.match(experiencia, /\{!data\.activeTournament \? \(\s*<EmptyState icon=\{<Trophy \/>\} title="Elegí un torneo">/);
    // El fixture sigue siendo el del torneo activo.
    assert.match(experiencia, /const tournamentFixture = tournamentMatches\.filter\(/);
  });

  it("un torneo de eliminacion directa se muestra como cuadro, no como tabla", () => {
    assert.match(experiencia, /const esEliminacionDirecta = data\.activeTournament\?\.format === "knockout";/);
    assert.match(experiencia, /eliminacionDirecta=\{esEliminacionDirecta\}/);
    // El nodo que va a la pestaña es el cuadro, armado con los partidos del torneo activo.
    assert.match(
      experiencia,
      /esEliminacionDirecta \? \(\s*<CuadroDeLlavesBoard equipos=\{rankingTeams\} onAbrirEquipo=\{openTeam\} partidos=\{tournamentMatches\} torneo=\{tournamentName\} \/>/
    );
    // Y abre en el cuadro: la tabla era el reporte.
    assert.match(experiencia, /useState<LeagueView>\(data\.activeTournament\?\.format === "knockout" \? "bracket" : "classification"\)/);
  });

  it("en la vista de torneos, la eliminacion directa no ofrece clasificacion", () => {
    assert.match(tablero, /eliminacionDirecta\?: boolean;/);
    assert.match(tablero, /eliminacionDirecta = false,/);
    // La condicion de la tabla ahora excluye la eliminacion directa.
    assert.match(tablero, /const mostrarClasificacion = !eliminacionDirecta && \(torneoEsLiga \|\| vista === "classification"\);/);
    // Y las pestañas tampoco se muestran, porque "Clasificacion" no lleva a ninguna parte aca.
    assert.match(tablero, /\{\(!eliminacionDirecta && !torneoEsLiga\) \|\| grupos\.length > 1 \? \(/);
    // El cuadro se dibuja ANTES del vacio de tabla: un torneo de llaves con equipos nunca cae en
    // "Sin tabla todavia".
    assert.match(tablero, /\{eliminacionDirecta \? \(\s*eliminatorias \?\? null\s*\) : !ranking\.length \? \(/);
  });

  it("el cuadro reusa el motor del sorteo: no hay una segunda cuenta del arbol", () => {
    assert.match(cuadro, /import \{ armarCuadro, totalDeLlaves, type EquipoDeLlave \} from "@\/lib\/cuadro-de-llaves";/);
    assert.match(cuadro, /import \{ ganadorDeLlave \} from "@\/lib\/fixtures";/);
    assert.match(cuadro, /export function CuadroDeLlavesBoard/);
    // La forma del arbol la arma el mismo modulo del sorteo.
    assert.match(cuadro, /const cuadro = armarCuadro\(/);
    // Quien pasa de ronda lo decide el mismo motor que avanza la llave en la base.
    assert.match(cuadro, /ganadorDeLlave\(partido\.match\)\?\.teamId/);
    // El vocabulario de rondas es el de una copa, de la mas ancha a la final.
    assert.match(cuadro, /const ORDEN_DE_RONDA = \["16avos", "Octavos", "Cuartos", "Semis", "Final"\];/);
    // Y donde no hay equipo, se dibuja la plaza: NUNCA se inventa un clasificado.
    assert.match(cuadro, /shortName: "POR DEFINIR"/);
  });

  it("no agrega una segunda fuente de imagen para el aire", () => {
    // El cuadro de la app es DOM. El lienzo que se transmite sigue siendo uno solo, dibujado por
    // codigo en `draw-machine-canvas`: aca no entra canvas ni la placa del aire.
    assert.doesNotMatch(cuadro, /<canvas|placa-de-llaves|draw-machine-canvas/);
    assert.match(cuadro, /"use client";/);
  });

  it("la pantalla con tope de tamano no crece", () => {
    assert.ok(
      statSync(join(root, "components/arena-experience.tsx")).size < 270000,
      "arena-experience.tsx paso el tope de 270.000 bytes: el cuadro tiene que vivir en su archivo"
    );
  });
});
