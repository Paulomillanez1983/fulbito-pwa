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
  LA AGENDA: CADA CLASE DE PARTIDO CON SU ROTULO, Y EL AMISTOSO CON SU VIVO.
 *
  QUE PIDIO EL DUEÑO DEL CANAL, Y QUE ENCONTRO LA INVESTIGACION

  1. "Tendrias que diferenciar entre partidos de torneo y partidos amistosos... hacer una division". Las
     tarjetas ya decian su tipo, pero iban mezcladas en la misma pila, sin nada que avise donde termina una
     clase y empieza la otra.

  2. Y el caso que lo llevo a mirar: transmitio un AMISTOSO, el vivo estaba, y la pantalla no lo mostraba en
     ningun lado. La causa: de las dos tarjetas, la del amistoso era la UNICA que no recibia `liveEvent`, asi
     que un amistoso transmitido se veia igual que uno que nunca tuvo camara. La de torneo muestra EN VIVO,
     REPLAY o PROGRAMADO desde siempre.

  QUE CUSTODIA ESTA PRUEBA
    a. Que las dos partes de la agenda usen la misma lista rotulada, y que los dos rotulos existan.
    b. Que la lista viva en el archivo de las tarjetas -no en la pantalla grande-, por el tope de peso que
       ocho pruebas vigilan, y que la dependencia siga en una sola direccion.
    c. Que cada lista siga usando SU tarjeta.
    d. Que la tarjeta del AMISTOSO reciba su vivo y muestre los mismos tres estados que la de torneo.
*/

describe("la agenda separa los partidos de torneo de los amistosos", () => {
  const pantalla = read("components/arena-experience.tsx");
  const tarjetas = read("components/torneo/tarjetas-de-partido.tsx");

  it("las dos partes de la agenda usan la misma lista rotulada", () => {
    assert.match(tarjetas, /export function ListaDePartidos\(\{/);
    // La parte de lo que falta jugar y la de lo anterior.
    assert.equal((pantalla.match(/<ListaDePartidos/g) ?? []).length, 2, "las dos partes de la agenda pasan por la lista");
    assert.match(pantalla, /amistosos=\{friendlyPorJugar\}/);
    assert.match(pantalla, /amistosos=\{friendlyAnteriores\}/);
    // Y no quedo ninguna pila con las dos clases sueltas: eso era justo lo que se veia mezclado.
    assert.doesNotMatch(pantalla, /match-stack">\{tarjetasAmistosas\(friendly/);
  });

  it("los dos rotulos existen, con su cuenta", () => {
    assert.match(tarjetas, /<span>Partidos de torneo<\/span>/);
    assert.match(tarjetas, /<span>Amistosos<\/span>/);
    assert.match(tarjetas, /\{deTorneo\.length === 1 \? "1 partido" : `\$\{deTorneo\.length\} partidos`\}/);
    assert.match(tarjetas, /\{amistosos\.length === 1 \? "1 amistoso" : `\$\{amistosos\.length\} amistosos`\}/);
    // El rotulo sale siempre que ese grupo tenga partidos, aunque sea el unico tipo de la lista.
    assert.match(tarjetas, /\{deTorneo\.length \? \(/);
    assert.match(tarjetas, /\{amistosos\.length \? \(/);
  });

  it("el rotulo encabeza su pila, y no cae adentro de la grilla", () => {
    /*
      El rotulo va al nivel de la seccion, hermano de la pila y no adentro: `header.fixture-subhead` es como
      el CSS estila estos cortes -y solo alcanza a los hijos directos de la seccion-, y `.match-stack` es una
      GRILLA (una columna en el telefono, tres en escritorio), asi que un rotulo adentro seria una celda mas
      y correria las tarjetas de lugar.
    */
    assert.match(tarjetas, /<header className="fixture-subhead">\s*\n\s*<span>Partidos de torneo<\/span>[\s\S]{0,220}<div className="match-stack">\{deTorneo\.map\(/);
    assert.match(tarjetas, /<header className="fixture-subhead">\s*\n\s*<span>Amistosos<\/span>[\s\S]{0,220}<div className="match-stack">\{amistosos\.map\(/);
  });

  it("la lista vive en el archivo de las tarjetas y la dependencia va en una sola direccion", () => {
    // Es una pieza de lista, no la pantalla: vive con las tarjetas que dibuja.
    assert.match(pantalla, /import \{ FriendlyMatchTile, ListaDePartidos, MatchTile \} from "@\/components\/torneo\/tarjetas-de-partido";/);
    assert.doesNotMatch(pantalla, /const listaDePartidos = /);
    // Y el archivo de las tarjetas NO importa la pantalla: si lo hiciera, los dos modulos se importarian
    // mutuamente. Recibe los dos dibujos ya armados.
    assert.doesNotMatch(tarjetas, /from "@\/components\/arena-experience"/);
    assert.match(tarjetas, /tarjetaAmistosa: \(match: FriendlyMatch\) => ReactNode;/);
    assert.match(tarjetas, /tarjetaDeTorneo: \(match: ArenaMatch\) => ReactNode;/);
  });

  it("cada lista sigue usando su tarjeta, y la de torneo sigue llevando su vivo", () => {
    assert.match(pantalla, /tarjetaAmistosa=\{tarjetaAmistosa\}/);
    assert.match(pantalla, /tarjetaDeTorneo=\{tarjetaDeTorneo\}/);
    // La tarjeta del partido de torneo es la que sabe si ese partido tiene vivo: si se perdiera el evento,
    // se perderia la etiqueta de REPLAY que se ve en el fixture.
    assert.match(pantalla, /<MatchTile key=\{match\.id\} liveEvent=\{liveEventByMatch\.get\(match\.id\)\}/);
  });

  it("la tarjeta del AMISTOSO recibe su vivo y muestra los mismos tres estados", () => {
    /*
      El arreglo del caso reportado: un amistoso transmitido se veia igual que uno que nunca tuvo camara,
      porque esta tarjeta era la unica que no recibia el evento. Ahora se le pasa -buscado por `match_id` o
      por `friendly_match_id`, ver `eventosPorPartido`- y muestra lo mismo que la de torneo.
    */
    assert.match(tarjetas, /export function FriendlyMatchTile\(\{\s*\n\s*match,\s*\n\s*liveEvent,/);
    assert.match(tarjetas, /liveEvent\?: LiveStreamEvent \| null;/);
    // Los tres estados, con las mismas reglas que la de torneo.
    assert.match(tarjetas, /const isLive = liveEvent\?\.lifecycle_status === "live" \|\| liveEvent\?\.lifecycle_status === "testing";/);
    assert.match(tarjetas, /const hasReplay = liveEvent\?\.lifecycle_status === "complete" && Boolean\(getLiveEventWatchUrl\(liveEvent\)\);/);
    assert.match(tarjetas, /const isScheduledLive = liveEvent\?\.lifecycle_status === "scheduled" \|\| liveEvent\?\.lifecycle_status === "ready";/);
    assert.match(tarjetas, /\{isLive \? "En vivo" : hasReplay \? "Replay" : isScheduledLive \? "Programado" : isOpen \? "Esperando rival" : isFinal \? "Final" : "Confirmado"\}/);
    // Y la pantalla se lo pasa de verdad: es lo que hace que el amistoso transmitido se vea distinto.
    assert.match(pantalla, /liveEvent=\{liveEventByMatch\.get\(match\.id\)\}\s*\n\s*match=\{match\}\s*\n\s*onOpen=\{\(\) => openFriendlyMatch\(match\)\}/);
  });

  it("un amistoso terminado se lee con los dos lados en las TRES pantallas que lo muestran", () => {
    /*
      MEDIDO EN EL TELEFONO EL 06/10/2026. El amistoso BN15 vs CRK estaba 3 - 0 y terminado, y en la base
      el lado del visitante quedo vacio (`away_score` en null). Ese dato faltante se dibujaba de tres
      maneras distintas en el MISMO partido: la tarjeta de Partidos decia "3 - null", el cartel de
      "Resultado final" del detalle decia "VS", y el marcador ya decia 3 - 0. Un partido terminado se lee
      con los dos lados, siempre: si un lado no tiene numero, es un cero, no una duda.
    */
    const detalle = read("components/friendly-match-detail.tsx");
    assert.match(
      detalle,
      /if \(match\.status === "final"\) return `\$\{match\.home_score \?\? 0\} - \$\{match\.away_score \?\? 0\}`;/
    );
    assert.match(detalle, /<strong>\{scoreLabel\(match\)\}<\/strong>/);
    // Las dos tarjetas de la lista: la del amistoso y la del partido de torneo.
    assert.equal(
      [...tarjetas.matchAll(/\{isFinal \? `\$\{match\.home_score \?\? 0\} - \$\{match\.away_score \?\? 0\}`/g)].length,
      2,
      "las dos tarjetas de Partidos tienen que caer al cero"
    );
    // Y el panel del amistoso en la pantalla Partidos.
    assert.match(pantalla, /<b className="friendly-score">\{hydratedMatch\.home_score \?\? 0\} - \{hydratedMatch\.away_score \?\? 0\}<\/b>/);
  });
});
