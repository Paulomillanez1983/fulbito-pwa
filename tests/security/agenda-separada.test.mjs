import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/*
  El fin de linea se normaliza a proposito: en Windows el working copy es CRLF, y una regex multilinea sin
  normalizar no encuentra nada -o encuentra por casualidad-, asi que el veredicto dependeria del sistema
  operativo. Ver `scripts/revisar-tests-crlf.mjs`.
*/
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  LOS PARTIDOS DE TORNEO Y LOS AMISTOSOS, CADA UNO CON SU ROTULO.

  QUE PIDIO EL DUEÑO DEL CANAL, Y QUE PASA HOY

  Recorriendo la pantalla de Partidos: "tendrias que diferenciar entre partidos de torneo y partidos
  amistosos... hacer una division y poner partidos de amistosos y de torneo". Las tarjetas ya decian su
  tipo -una lleva la etiqueta TORNEO con la fecha, la otra AMISTOSO-, pero iban MEZCLADAS en la misma pila:
  primero todos los amistosos, despues todos los de torneo, sin nada que avise donde termina una clase y
  empieza la otra.

  QUE CUSTODIA ESTA PRUEBA
    1. Que las dos listas -lo que falta jugar y lo anterior- se dibujen con el mismo criterio.
    2. Que el rotulo exista y diga las dos cosas: "Partidos de torneo" y "Amistosos".
    3. Que el rotulo aparezca SOLO cuando hay de los dos tipos: sin nada del otro lado no hay nada que
       separar, y un cartel repetido es ruido.
    4. Que cada lista siga usando SU tarjeta: los amistosos con `FriendlyMatchTile` (que sabe de
       invitaciones y de compartir) y los de torneo con `MatchTile` (que sabe del vivo del partido). Si se
       cruzaran, un amistoso perderia su tarjeta o un partido de torneo su vivo.
*/

describe("la agenda separa los partidos de torneo de los amistosos", () => {
  const pantalla = read("components/arena-experience.tsx");

  it("las dos partes de la agenda usan el mismo dibujo rotulado", () => {
    assert.match(pantalla, /const listaDePartidos = \(amistosos: FriendlyMatch\[\], deTorneo: ArenaMatch\[\]\) => \(/);
    // La parte de lo que falta jugar y la de lo anterior.
    // En la parte de "lo que falta jugar" la llamada es la expresion de un ternario (sin llaves), y en la
    // de anteriores es una hija de JSX (con llaves): las dos formas valen.
    assert.match(pantalla, /listaDePartidos\(friendlyPorJugar, torneoPorJugar\)/);
    assert.match(pantalla, /listaDePartidos\(friendlyAnteriores, torneoAnteriores\)/);
    // Y no quedo ninguna pila con las dos clases sueltas: eso era justamente lo que se veia mezclado.
    assert.doesNotMatch(pantalla, /tarjetasAmistosas\(friendlyPorJugar\)\}\s*\n\s*\{tarjetasDeTorneo\(torneoPorJugar\)/);
    assert.doesNotMatch(pantalla, /tarjetasAmistosas\(friendlyAnteriores\)\}\s*\n\s*\{tarjetasDeTorneo\(torneoAnteriores\)/);
  });

  it("cada rotulo encabeza su propia pila, y no cae adentro de la grilla", () => {
    /*
      El rotulo va al nivel de la seccion, hermano de la pila y no adentro: `header.fixture-subhead` es
      como el CSS estila estos cortes -y solo alcanza a los hijos directos de la seccion-, y `.match-stack`
      es una GRILLA (una columna en el telefono, tres en escritorio), asi que un rotulo adentro seria una
      celda mas y correria las tarjetas de lugar.
    */
    assert.match(pantalla, /<header className="fixture-subhead">\s*\n\s*<span>Partidos de torneo<\/span>[\s\S]{0,200}<div className="match-stack">\{tarjetasDeTorneo\(deTorneo\)\}<\/div>/);
    assert.match(pantalla, /<header className="fixture-subhead">\s*\n\s*<span>Amistosos<\/span>[\s\S]{0,200}<div className="match-stack">\{tarjetasAmistosas\(amistosos\)\}<\/div>/);
  });

  it("los dos rotulos existen y dicen lo que son", () => {
    assert.match(pantalla, /<span>Partidos de torneo<\/span>/);
    assert.match(pantalla, /<span>Amistosos<\/span>/);
    // Con la cuenta, para que el bloque diga cuantos hay de cada clase.
    assert.match(pantalla, /\{deTorneo\.length === 1 \? "1 partido" : `\$\{deTorneo\.length\} partidos`\}/);
    assert.match(pantalla, /\{amistosos\.length === 1 \? "1 amistoso" : `\$\{amistosos\.length\} amistosos`\}/);
  });

  it("el rotulo sale siempre que ese grupo tenga partidos", () => {
    /*
      Aunque sea el unico tipo de la lista: es la unica forma de que la division se vea cuando hay solo
      amistosos, que es el caso mas comun de "Anteriores". Con el grupo vacio no se dibuja nada.
    */
    assert.match(pantalla, /\{deTorneo\.length \? \(/);
    assert.match(pantalla, /\{amistosos\.length \? \(/);
    // Ni una lista ni la otra se dibujan cuando estan vacias.
    assert.doesNotMatch(pantalla, /conRotulos/);
  });

  it("cada lista sigue usando su tarjeta, y la de torneo sigue llevando su vivo", () => {
    assert.match(pantalla, /<FriendlyMatchTile\s*\n\s*key=\{`friendly-\$\{match\.id\}`\}/);
    // La tarjeta del partido de torneo es la que sabe si ese partido tiene vivo: si se perdiera el evento,
    // se perderia la etiqueta de REPLAY que hoy se ve en el fixture.
    assert.match(pantalla, /<MatchTile key=\{match\.id\} liveEvent=\{liveEventByMatch\.get\(match\.id\)\}/);
  });
});
