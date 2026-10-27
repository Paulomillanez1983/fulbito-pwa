import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  LA PANTALLA DE PARTIDOS NO ENCABEZA CON UN PARTIDO QUE YA NO SE JUEGA.

  EL CASO REAL (reporte del dueño, 06/10/2026): entrando a "Partidos", el bloque de arriba -el que esta
  bajo el titulo AGENDA / PARTIDOS- mostraba "Seleccion Sub 13 - Colon VS Seleccion Sub 13 - del Sur,
  mar 29 sep, 09:45". Ese dia era 6 de octubre. Ese partido nunca se jugo.

  POR QUE PASABA: el partido abierto se elegia UNA sola vez, al crear el estado, con

      data.matches.find((match) => match.status !== "final")?.id ?? data.matches[0]?.id

  o sea "el primero del arreglo que no este cerrado" -que es el mas viejo-, sin mirar la fecha. Y cuando
  no habia nada que mostrar, el respaldo era otra vez `data.matches[0]`: el mas viejo.

  QUE PROTEGE ESTA PRUEBA
    1. Que esa eleccion no vuelva: no hay respaldo "el primero del arreglo".
    2. Que "Mi agenda" quede partida entre lo que viene y lo anterior, sin esconder lo anterior: el que
       quedo sin resultado es justo el que alguien tiene que cargar.
    3. Que las tarjetas vivan en su archivo. Eso es lo que hace que la pantalla grande baje de peso, y
       el tope de 270.000 bytes lo vigilan ocho pruebas: sacarlas de ahi es el camino, no subirlo.
*/
describe("la pantalla de partidos no encabeza con un partido que ya no se juega", () => {
  const experience = read("components/arena-experience.tsx");
  const tarjetas = read("components/torneo/tarjetas-de-partido.tsx");
  const css = read("app/globals.css");

  it("el partido abierto no se elige por orden del arreglo", () => {
    // El unico id que se acepta de entrada es el del enlace: lo demas depende de la hora.
    assert.match(experience, /useState\(requestedMatchId\)/);
    assert.doesNotMatch(experience, /matchPorDefecto/, "el respaldo 'el primero del arreglo' no puede volver");
    assert.doesNotMatch(experience, /data\.matches\[0\]/, "elegir el primero del arreglo es lo que mostraba el 29 de septiembre");
    /*
      Y el partido que viene se calcula POR FECHA, despues de montar, y con el MISMO corte que el inicio.

      CAMBIO DEL 07/10/2026, reporte del dueño: "en el menu partidos veo que dice agenda y esta
      desactualizada". Entrando a la pestaña sin elegir nada, el bloque de arriba era un partido del LUNES
      05/10 -dos dias atras- con el boton "Compartir proximo partido". `useProximoPartido` no alcanzaba:
      filtra por "pendiente" y ordena por fecha, pero NO mira si la fecha ya paso -y un partido que quedo sin
      resultado sigue pendiente para siempre, que es lo correcto, porque es justo el que alguien tiene que
      cargar-. Encabezar con el un bloque que dice "proximo" era el error, no el partido.
    */
    assert.doesNotMatch(experience, /useProximoPartido/, "el 'proximo' que encabezaba con el 05/10 no puede volver");
    assert.match(experience, /const proximosDelCalendario = useAgendaDelInicio\(data\.matches\);/);
    assert.match(
      experience,
      /const nextMatch = proximosDelCalendario\.proximos\[0\] \?\? null;/,
      "el que viene sale de la misma regla que el inicio: el mas cercano DE HOY EN ADELANTE"
    );
    assert.match(
      experience,
      /const selectedMatch = data\.matches\.find\(\(match\) => match\.id === selectedMatchId\) \?\? nextMatch;/,
      "lo elegido manda; si no hay nada elegido, manda el que viene por fecha, y si no se sabe la hora todavia, ninguno"
    );
  });

  it("Mi agenda no esconde los anteriores: los muestra abajo y etiquetados", () => {
    assert.match(experience, /const friendlyAnteriores = personalFriendlyMatches\.filter\(\(match\) => !esPendiente\(match, hora\)\)/);
    assert.match(experience, /const torneoAnteriores = personalTournamentMatches\.filter\(\(match\) => !esPendiente\(match, hora\)\)/);
    assert.match(experience, /className="fixture-subhead"/);
    assert.match(experience, /<span>Anteriores<\/span>/);
    // El estado vacio de "lo que viene" sigue existiendo: sacarlo tiene que ser una decision, no un
    // efecto de este cambio (lo vigila tambien inicio-sin-huecos).
    // "tuyos" desde el 07/10/2026: el estado vacio decia lo mismo que la pantalla del fixture que tiene
    // abajo, y esas son dos listas distintas -el fixture es de todos-. Ver `inicio-sin-huecos`.
    assert.match(experience, /Todavia no tenes partidos tuyos por jugar/);
    assert.match(css, /\.fixture-section > header\.fixture-subhead/);
  });

  it("sin hora a mano se puede partir igual, sin mirar la fecha", () => {
    // El primer dibujado tiene que ser identico en el servidor y en el navegador (el error #418), asi que
    // la particion usa el tiempo minimo posible hasta que se sepa la hora.
    assert.match(experience, /const hora = ahora \?\? Number\.NEGATIVE_INFINITY;/);
    assert.match(experience, /personalFriendlyMatches\.filter\(\(match\) => esPendiente\(match, hora\)\)/);
  });

  it("las tarjetas de partido viven en su archivo, y la pantalla las importa", () => {
    assert.match(tarjetas, /export function MatchTile\(/);
    assert.match(tarjetas, /export function FriendlyMatchTile\(/);
    assert.match(experience, /import \{ FriendlyMatchTile, ListaDePartidos, MatchTile \} from "@\/components\/torneo\/tarjetas-de-partido";/);
    /*
     * CAMBIO DEL 07/10/2026, reporte del dueño: "despues tenes el fixture del torneo, un partido bajo el
     * otro. Eso tenemos que mejorarlo". Medido en el telefono, ese bloque media 1.228 px -mas que la ficha
     * entera de un partido- porque cada partido repetia su fecha y su ronda, que son las mismas para todos
     * los de la fecha.
     *
     * Ahora el fixture lo dibuja `FixturePorFecha`: agrupa por fecha y arma una linea por partido, con la
     * fecha y la ronda subidas al encabezado del grupo. Las listas de "Por jugar" y "Anteriores" siguen
     * usando `MatchTile`, que ahi si tiene sentido: son pocos partidos, de fechas distintas, y de cada uno
     * importa la cancha y la fecha.
     *
     * O sea que ahora hay dos dibujos A PROPOSITO, para dos cosas distintas. Lo que esta prueba cuidaba
     * -que no haya dos copias del MISMO bloque, que es como se desincronizan dos listas- se mantiene, y
     * ademas ahora se cumple donde mas importa: las REGLAS -que es una fecha, que dice el estado de un
     * partido, como se escribe el marcador- viven en UN solo lugar, `lib/fixture-por-fecha.ts`, y tanto las
     * lineas del fixture como las tarjetas las comparten. La precedencia del estado la fija
     * `tests/logic/fixture-por-fecha.test.ts`; la de las tarjetas, `agenda-separada.test.mjs`.
     */
    assert.match(experience, /<FixturePorFecha partidos=\{tournamentFixture\}/, "el fixture tiene que dibujarse agrupado por fecha");
    assert.doesNotMatch(
      experience,
      /tarjetasDeTorneo\(tournamentFixture\)/,
      "el fixture ya no se apila con la tarjeta completa: eran 1.228 px, el bloque mas grande de la pantalla"
    );
    /*
     * La parte de "lo que falta jugar" ahora se dibuja con un ayudante propio que ADEMAS rotula las dos
     * clases de partido -los de torneo y los amistosos, cada uno con su subtitulo-: ver
     * `tests/security/agenda-separada.test.mjs`. Lo que esta prueba cuida se mantiene igual: una sola
     * funcion dibuja cada lista, y no hay dos copias del mismo bloque.
     */
    assert.match(experience, /amistosos=\{friendlyPorJugar\}/);
    assert.match(experience, /tarjetaDeTorneo=\{tarjetaDeTorneo\}/, "las listas personales siguen usando la tarjeta completa");
    assert.ok(
      statSync(join(root, "components/arena-experience.tsx")).size < 270000,
      "la pantalla no puede pasar el tope de 270.000 bytes"
    );
  });
});
