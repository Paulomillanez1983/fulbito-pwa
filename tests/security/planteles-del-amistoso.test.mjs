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
  LOS PLANTELES DEL AMISTOSO, PLEGADOS - NO BORRADOS.

  EL CASO. El dueño, sobre la pantalla de Partidos: "hay muchas cosas que me parece que estan por demas:
  el plantel, por jugar, sin partidos...".

  MEDIDO EN EL TELEFONO EL 07/10/2026, abriendo el amistoso BN15 vs CRK:

      detalle del amistoso COMPLETO  = 1.672 px  = 3,2 pantallas   (un solo bloque)
      bloque de planteles            =   269 px  (8% del detalle)
      total de la pantalla           = 3.403 px  = 4,5 pantallas

  POR QUE SE PLIEGA Y NO SE SACA. "Formaciones" es una funcion del producto -esta en la descripcion del
  proyecto: "torneos barriales, canchas, equipos, fixture, tablas y formaciones"-, y el plantel del RIVAL
  no aparece en ningun otro lado: la pestaña Equipo muestra el tuyo. Borrar el bloque perderia ese dato.
  Plegado, cerrado cuesta un renglon y sigue estando a un toque.

  ES EL MISMO PATRON QUE YA USA LA APP: la pestaña Equipo pliega su plantel con un `<details>` y un
  `<summary>` que dice "Ver plantel" (`.team-roster-admin`). No se invento nada nuevo.

  QUE PROTEGE ESTA PRUEBA
    1. Que los DOS planteles se sigan dibujando, con sus datos. Plegar no es borrar.
    2. Que esten dentro de un `<details>` con su `<summary>`, que es lo que los hace costar un renglon.
    3. Que si no hay jugadores no se dibuje NADA: antes mostraba dos tarjetas diciendo "Sin jugadores
       cargados para mostrar", que es gastar pantalla para no decir nada.
*/

describe("los planteles del amistoso estan plegados, no borrados", () => {
  const detalle = read("components/friendly-match-detail.tsx");
  const css = read("app/globals.css");

  it("los dos planteles siguen dibujandose, con sus formaciones y sus jugadores", () => {
    assert.match(
      detalle,
      /<LineupSummary formation=\{homeFormation\} players=\{homePlayers\} team=\{match\.homeTeam\} \/>/,
      "el plantel del local no puede desaparecer"
    );
    assert.match(
      detalle,
      /<LineupSummary formation=\{awayFormation\} players=\{awayPlayers\} team=\{match\.awayTeam\} \/>/,
      "el plantel del rival no puede desaparecer: no esta en ningun otro lado"
    );
  });

  it("estan dentro de un <details> con su <summary>, que es lo que los pliega", () => {
    /* La etiqueta ahora lleva ademas `hidden={pestana !== "ficha"}` -el 07/10/2026 el detalle se repartio
       en tres pestañas y este bloque quedo en "Ficha"-, asi que se busca sin cerrar el `>`: lo que esta
       prueba cuida es que el envoltorio plegable EXISTA, no que no tenga atributos. */
    assert.match(detalle, /<details className="friendly-match-planteles"/, "falta el envoltorio plegable");
    assert.match(detalle, /<summary>Ver los planteles<\/summary>/, "falta el renglon que se ve cuando esta cerrado");
  });

  it("si no hay jugadores cargados, no se dibuja ni el renglon", () => {
    /* Antes: dos tarjetas vacias diciendo "Sin jugadores cargados para mostrar". */
    assert.match(
      detalle,
      /\{homePlayers\.length \|\| awayPlayers\.length \? \(/,
      "sin jugadores no hay nada que mostrar: no gastes un renglon en el boton"
    );
  });

  it("el estilo del <summary> sigue al que ya usa la app, y el grid de adentro no se toco", () => {
    assert.match(css, /\.friendly-match-planteles > summary \{/, "falta el estilo del renglon plegable");
    assert.match(css, /\.friendly-match-planteles\[open\] > summary::after \{/, "falta el giro de la flecha al abrir");
    assert.match(css, /\.friendly-match-planteles > \.friendly-match-lineups \{/, "el contenido del `<details>` necesita su respiro");
    // El grid de las dos tarjetas es el de siempre: plegar no cambio como se ven abiertas.
    assert.match(css, /\.friendly-match-lineups \{\n  display: grid;\n  gap: 10px;\n\}/, "el grid de los dos planteles no se toco");
  });
});
