import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

/* El fin de linea se normaliza a proposito: en Windows el working copy puede ser CRLF. */
function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  PARA MIRAR EL CODIGO HAY QUE SACAR LOS COMENTARIOS PRIMERO.

  Los comentarios de este proyecto CITAN el codigo que se saco -es su forma de dejar escrito el porque-, y
  este archivo cita justamente las dos lineas que este cambio elimina:

      ?? personalFriendlyMatches[0]
      ?? personalTournamentMatches[0]

  Sin sacar los comentarios, una prueba que busca esas lineas las encuentra en la explicacion de que se
  sacaron, y da un falso positivo. La primera version de esta prueba fallo exactamente por eso.

  Se sacan los bloques de comentario -con `[\s\S]` para que crucen lineas- y las lineas que empiezan con
  doble barra. El ancla del principio de linea es a proposito: una direccion como "https" con doble barra
  adentro de una cadena no se toca, porque no arranca la linea.
*/
function soloCodigo(texto) {
  return texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/*
  LA PANTALLA DE PARTIDOS NO DICE LO MISMO DOS VECES.

  EL CASO. El dueño, el 07/10/2026, mirando su celular: "es como que se repite tambien un poco mas de lo
  mismo, porque arriba tienes Full Live, pero despues, cuando presionas el amistoso, tambien lo tienes en
  vivo y replay. Podemos simplificar todo."

  ===========================================================================
  1. EL BLOQUE COMPACTO PROMOCIONABA UN PARTIDO YA TERMINADO
  ===========================================================================
  La causa era el ULTIMO RECURSO de dos cadenas de `find`:

      ?? personalFriendlyMatches[0]
      ?? personalTournamentMatches[0]

  Ese `[0]` agarra CUALQUIER partido cuando no hay uno pendiente -incluido uno terminado-. Asi, el mismo
  amistoso finalizado aparecia DOS veces en la misma pantalla: promocionado arriba como si fuera a
  transmitirse, y listado abajo en "Anteriores" con su replay. Y el bloque de arriba miente un poco,
  porque su subtitulo invita a transmitir algo que ya se jugo.

  El bloque compacto es un acceso directo a lo que hay que atender AHORA. Un partido terminado no necesita
  atencion: su lugar es la lista de abajo.

  ===========================================================================
  2. EL ENCABEZADO REPETIA EL ESTADO VACIO
  ===========================================================================
  Sin partidos por jugar, el renglon decia "Sin partidos tuyos por jugar" y justo abajo el estado vacio
  repetia "Todavia no tenes partidos tuyos por jugar". El mismo mensaje dos veces, en una pantalla que el
  dueño ya habia marcado como muy cargada. El estado vacio es el que explica Y ofrece la salida, asi que el
  mensaje se queda ahi.

  ===========================================================================
  3. LO QUE PARECE REDUNDANTE Y NO SE TOCA
  ===========================================================================
  Los sub-encabezados "Partidos de torneo" y "Amistosos" de la lista se ven repetidos con el
  "ANTERIORES / 1 partido" de arriba, pero NO son un descuido: los pidio el dueño del canal -"tendrias que
  diferenciar entre partidos de torneo y partidos amistosos... hacer una division"-, y el codigo aclara que
  la division tiene que verse TAMBIEN cuando solo hay amistosos, que es el caso mas comun.

  Esta prueba los protege para que un futuro "limpiemos lo que se repite" no deshaga una decision pedida.
  Lo que se simplifica es lo que se repite por descuido, no lo que se repite a proposito.
*/

describe("Partidos no repite el mismo mensaje", () => {
  const pantalla = soloCodigo(read("components/arena-experience.tsx"));

  it("el bloque compacto ya no puede agarrar un partido terminado como ultimo recurso", () => {
    assert.doesNotMatch(
      pantalla,
      /\?\? personalFriendlyMatches\[0\]/,
      "ese `[0]` es lo que promocionaba un amistoso ya jugado"
    );
    assert.doesNotMatch(
      pantalla,
      /\?\? personalTournamentMatches\[0\]/,
      "y lo mismo del lado de los partidos de torneo"
    );
    /* Y tiene que seguir pudiendo decir "no hay nada que promocionar". */
    assert.match(
      pantalla,
      /const liveTournamentTarget = personalTournamentMatches\.find\(\(match\) => match\.status !== "final"\) \?\? null;/,
      "sin el `?? null` la cadena volveria a caer en un partido cualquiera"
    );
  });

  it("el bloque compacto sigue apareciendo con lo PENDIENTE: no se apago la funcion", () => {
    /* La otra mitad: que la simplificacion no haya dejado el bloque sin dibujarse nunca. */
    assert.match(
      pantalla,
      /status === "accepted" \|\| status === "scheduled" \|\| status === "result_pending"/,
      "los amistosos pendientes se siguen promocionando"
    );
    assert.match(
      pantalla,
      /personalTournamentMatches\.find\(\(match\) => match\.status !== "final"\)/,
      "los partidos de torneo sin terminar tambien"
    );
    assert.match(pantalla, /!selectedFriendlyMatch && !matchAbierto && liveFriendlyTarget \? \(/, "y el bloque tiene su porton");
  });

  it("el encabezado de 'Por jugar' no repite el mensaje del estado vacio", () => {
    assert.doesNotMatch(
      pantalla,
      /<strong>\{cuantosPorJugar \? `\$\{cuantosPorJugar\} por jugar` : cuantosAnteriores \? "Sin partidos tuyos por jugar"/,
      "el mensaje del vacio se dice una sola vez, y es en el estado vacio"
    );
    assert.match(
      pantalla,
      /<strong>\{cuantosPorJugar \? `\$\{cuantosPorJugar\} por jugar` : ""\}<\/strong>/,
      "sin nada por jugar, el renglon queda vacio"
    );
    /* Y el estado vacio -que explica Y ofrece la salida- sigue estando. */
    assert.match(pantalla, /Todavia no tenes partidos tuyos por jugar/, "el estado vacio se quedo");
    assert.match(pantalla, /className="empty-arena-state__ver-fixture"/, "y su salida al fixture");
  });

  it("los sub-encabezados de la lista NO se tocan: son un pedido, no un descuido", () => {
    /* Pedidos por el dueño del canal: "tendrias que diferenciar entre partidos de torneo y partidos
       amistosos... hacer una division", y visible AUNQUE solo haya amistosos. */
    const lista = read("components/torneo/tarjetas-de-partido.tsx");
    assert.match(lista, /<span>Partidos de torneo<\/span>/, "la division de torneo no se puede sacar");
    assert.match(lista, /<span>Amistosos<\/span>/, "ni la de amistosos");
    assert.match(
      lista,
      /\{amistosos\.length \? \(\n\s*<header className="fixture-subhead">/,
      "la division tiene que verse tambien cuando solo hay amistosos, que es el caso mas comun"
    );
  });
});
