/**
 * EL ESCUDO QUE FULBITO DIBUJA, PROBADO DE VERDAD.
 *
 * POR QUE ESTAS PRUEBAS EXISTEN
 *
 * Porque el sorteo de los torneos de la federacion se veia sin identidad: 42 equipos en la base y
 * CERO escudos cargados (los 18 del Provincial ni siquiera tienen dueno, asi que nadie podia subirles
 * uno). La solucion es generar el escudo por codigo, y eso trae tres riesgos concretos que hay que
 * fijar antes de que salgan al aire:
 *
 *   1. El color y los textos entran en un SVG. Si entraran crudos, un nombre con `&`, `<` o comillas
 *      podria romper el archivo -o peor, cerrar un atributo e inyectar contenido-. Se escapan los
 *      textos y se VALIDA el color.
 *   2. El mismo equipo tiene que dar el MISMO escudo siempre: si cambiara entre dos corridas, el
 *      escudo subido no se pareceria al que se dibuja.
 *   3. El nombre tiene que ENTRAR en el escudo. Un nombre largo con un tamano de letra fijo se sale
 *      y queda cortado, que es lo que hace que un grafico parezca roto.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  COLOR_DE_ESCUDO_POR_DEFECTO,
  acortarNombre,
  colorDeEscudo,
  crearEscudoSvg
} from "../../lib/escudo-generado.ts";

test("el mismo equipo da siempre el mismo escudo", () => {
  const equipo = { nombre: "Seleccion Sub 13 - Cordobesa", shortName: "SEL13 CBA", color: "#1f6feb" };
  const uno = crearEscudoSvg(equipo);
  const dos = crearEscudoSvg({ ...equipo });
  assert.equal(uno.svg, dos.svg, "el escudo tiene que ser el mismo entre corridas: se sube a un archivo");
  assert.equal(uno.color, "#1f6feb", "el color propio del equipo se respeta");
  assert.equal(uno.corto, "SEL13 CBA");
});

test("el color solo pasa si es un hexadecimal propio de seis digitos", () => {
  assert.equal(colorDeEscudo("#3BA7FF"), "#3ba7ff", "se normaliza a minusculas");
  // Lo que NO puede pasar: cualquier cosa que se pueda salir del atributo. Cae en un color valido igual.
  for (const valor of ['red" onload="alert(1)', "#fff", "rgb(1,2,3)", null, "", COLOR_DE_ESCUDO_POR_DEFECTO]) {
    assert.match(
      colorDeEscudo(valor, "Villa Cornu"),
      /^#[0-9a-f]{6}$/,
      `${JSON.stringify(valor)} tiene que caer en un color valido`
    );
  }
  // Y el color que termina adentro del SVG es siempre uno valido, nunca el texto crudo.
  const escudo = crearEscudoSvg({ nombre: "Villa Cornu", shortName: "VC", color: 'red" onload="x' });
  assert.match(escudo.color, /^#[0-9a-f]{6}$/);
  assert.ok(!escudo.svg.includes("onload"), "un color invalido no puede meter atributos");
});

test("el color de la casa no se usa para todos: los equipos se ven distintos", () => {
  /*
   * Los 42 equipos de la base tienen el MISMO color cargado: el dorado de la casa. Con eso, un sorteo de
   * 16 se ve como dieciseis escudos iguales. Cuando el color no es propio, se deriva del nombre.
   */
  const equipos = [
    "Colon", "San Francisco", "Riotercerense", "Bellvillense", "del Sur", "Dolorense", "Villamariense",
    "Cordobesa", "General Roca", "Punilla", "Laboulaye", "Beccar Varela", "Ischilin", "San Alberto",
    "Rio Cuarto", "Canals"
  ];
  const colores = equipos.map(
    (nombre) => crearEscudoSvg({ nombre, shortName: nombre, color: COLOR_DE_ESCUDO_POR_DEFECTO }).color
  );
  assert.ok(
    new Set(colores).size >= 12,
    `16 equipos tienen que verse distintos y salieron ${new Set(colores).size} colores`
  );
  assert.ok(!colores.includes(COLOR_DE_ESCUDO_POR_DEFECTO), "el color de la casa no puede quedar como color de escudo");
  // Y sigue siendo el mismo entre corridas: no es azar, es una cuenta.
  const otraVez = equipos.map(
    (nombre) => crearEscudoSvg({ nombre, shortName: nombre, color: COLOR_DE_ESCUDO_POR_DEFECTO }).color
  );
  assert.deepEqual(otraVez, colores, "el color tiene que salir igual siempre");
});

test("los textos se escapan: un nombre con signos no rompe el archivo", () => {
  const escudo = crearEscudoSvg({ nombre: "Independiente & Cia <Norte>", shortName: "INDE & Cia" });
  assert.ok(escudo.svg.includes("Independiente &amp; Cia &lt;Norte&gt;"), "el nombre va escapado");
  assert.ok(escudo.svg.includes("INDE &amp; Cia"), "el nombre corto tambien");
  assert.ok(!escudo.svg.includes("<Norte>"), "no puede quedar un `<` crudo");
  // Y el SVG sigue siendo un solo elemento: no se corto ni se abrio ningun tag de mas.
  assert.ok(escudo.svg.startsWith("<svg"), "el archivo abre con svg");
  assert.ok(escudo.svg.trim().endsWith("</svg>"), "y cierra donde tiene que cerrar");
});

test("el nombre corto sale del equipo y nunca queda vacio", () => {
  assert.equal(acortarNombre("Barrio Norte 2013", "BN13"), "BN13");
  assert.equal(acortarNombre("Barrio Norte 2013", null), "BARRIO NORTE", "sin corto, se recorta el nombre");
  assert.equal(acortarNombre("Barrio Norte 2013", "   "), "BARRIO NORTE", "un corto en blanco no vale");
  const sinNombre = crearEscudoSvg({ nombre: "", shortName: "" });
  assert.ok(sinNombre.corto.length > 0, "el escudo nunca sale sin texto");
  assert.ok(sinNombre.nombre.length > 0, "ni sin nombre");
});

test("el nombre entra en el escudo, no se sale", () => {
  /*
   * El ancho util del escudo son ~420 px de 512. Con un tamano fijo, "SEL13 BELLVILLENSE" se sale y
   * queda cortado. Se compara el tamano de letra elegido para un nombre largo contra uno corto.
   */
  const tamano = (texto: string) => {
    const svg = crearEscudoSvg({ nombre: "Equipo", shortName: texto });
    const encontrado = svg.svg.match(/font-size="(\d+)"/);
    return Number(encontrado?.[1] ?? 0);
  };

  const corto = tamano("CBA");
  const largo = tamano("SEL13 BELLVILLENSE");
  assert.ok(largo < corto, "un nombre largo tiene que salir con letra mas chica");
  assert.ok(largo >= 18, "pero nunca tan chico que no se lea");
  assert.ok(corto <= 140, "y un nombre de tres letras no puede salir gigante");
  assert.ok(!svgRoto(largo), "el tamano siempre es un numero valido");
});

/** Un tamano de letra de cero o NaN dejaria el escudo sin el dato mas importante. */
function svgRoto(tamanoDeLetra: number) {
  return !Number.isFinite(tamanoDeLetra) || tamanoDeLetra <= 0;
}

test("el sorteo guarda el color de cada equipo, no el dorado de la casa", () => {
  /*
   * POR QUE ESTA PRUEBA EXISTE
   *
   * El tablero del torneo no dibuja la tabla: dibuja LA FOTO DEL SORTEO (la fila de `tournament_draws` que
   * se guarda cuando se sortea). Esa foto se guardaba con el color escrito a mano:
   *
   *     primary_color: "#eec15c",
   *
   * Asi que los 16 equipos quedaban del mismo dorado en la foto, aunque cada uno tuviera su color. Y como
   * el tablero lee de la foto, el color propio no llegaba nunca a la pantalla.
   *
   * Ahora el color se resuelve una sola vez en `lib/draw.ts` (misma regla que el escudo generado) y la
   * ruta lo escribe desde ahi. Sin esto, volver a sortear no arreglaria el color: solo la imagen.
   */
  // El equipo del sorteo tiene que llevarse el color cargado (antes no lo llevaba: se perdia).
  const sorteo = readFileSync(new URL("../../lib/draw.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.match(sorteo, /color: team\.primary_color \?\? null/, "el equipo del sorteo tiene que llevar su color");

  // Y quien guarda tiene que aplicar LA MISMA regla que el escudo generado, en las dos ramas.
  const ruta = readFileSync(new URL("../../app/api/tournaments/[tournamentId]/draw/route.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const conReglaDeColor = ruta.match(/primary_color: colorDeEscudo\(team\.color, team\.name\)/g) ?? [];
  assert.equal(conReglaDeColor.length, 2, "las dos ramas (con zonas y sin zonas) tienen que usar la misma regla");
  assert.doesNotMatch(ruta, /primary_color: "#eec15c"/, "el color no puede volver a quedar escrito a mano");
});
