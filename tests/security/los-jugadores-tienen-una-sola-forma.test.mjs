import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

function codigo(fuente) {
  return fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/**
 * LOS JUGADORES TIENEN UNA SOLA FORMA (16/10/2026)
 *
 * PEDIDO DEL DUENO, textual: "tenemos opciones de escudo, redondo, hexa y marco, para que sean todas uniformes
 * las cards de las fotos. Dejemos un solo modelo para lo que son jugadores... porque este mismo modelo creo
 * que lo tiene para cargar el escudo del equipo".
 *
 * El diagnostico era correcto, y esta en el codigo: `ImageFrameTuner` ofrece las cuatro formas -Escudo,
 * Redondo, Hexa, Marco- y hasta hoy el `variant` solo cambiaba una clase de CSS. O sea que el MISMO selector
 * con las cuatro formas servia para la foto del jugador y para el escudo del club.
 *
 * LO QUE HACE FALTA SON DOS COSAS, NO UNA, y por eso esta prueba tiene dos partes:
 *
 *   1. Que el jugador NO VEA la eleccion -`formasDelMarco` devuelve vacio para "avatar"-, que es lo que se
 *      pidio.
 *   2. Que la forma se FUERCE en el unico lugar donde se arma el marco. Esta es la que se olvida: los recortes
 *      se generan con la forma que viaja guardada, asi que una ficha vieja con "Marco" reinyectaria su forma
 *      aunque el selector no se vea, y el plantel seguiria mezclando redondos con cuadrados. Sacar el boton no
 *      alcanza cuando el dato viejo sigue vivo.
 *
 * Y el limite: el ESCUDO CONSERVA sus cuatro formas. Un club elige como quiere su marca.
 */
describe("los jugadores tienen una sola forma", () => {
  const controles = codigo(read("components/image-frame-controls.tsx"));
  const acciones = codigo(read("components/arena-actions.tsx"));

  it("el jugador no elige: la lista de formas viene vacia", () => {
    assert.match(
      controles,
      /export const FORMA_DEL_JUGADOR: ImageFrameShape = "circle";/,
      "desaparecio la forma unica del jugador: el disco del plantel ya es un circulo, y la app muestra al " +
        "jugador asi en todos lados"
    );
    assert.match(
      controles,
      /if \(variant === "avatar"\) return \[\] as Array<\{ value: ImageFrameShape; label: string \}>;/,
      "el jugador volvio a recibir la lista de formas: se le estan ofreciendo escudo, redondo, hexa y marco"
    );
  });

  it("la fila de formas no se dibuja cuando no hay nada que elegir", () => {
    assert.match(
      controles,
      /\{options\.length === 0 \? null : \(/,
      "la fila se dibuja aunque la lista este vacia: quedaria un recuadro vacio donde antes estaban las formas"
    );
  });

  it("el ESCUDO conserva sus cuatro formas", () => {
    assert.match(
      controles,
      /return allowNoShape \? \[\{ value: "none" as ImageFrameShape, label: "Foto" \}, \.\.\.shapeOptions\] : shapeOptions;/,
      "las formas del escudo tambien se recortaron: un club tiene que poder elegir como quiere su marca"
    );
    const opciones = controles.match(/const shapeOptions[\s\S]*?\];/)?.[0] ?? "";
    for (const forma of ["shield", "circle", "hex", "rounded"]) {
      assert.match(opciones, new RegExp(`value: "${forma}"`), `el escudo perdio la forma ${forma}`);
    }
  });

  it("la forma se FUERZA en el marco del jugador, no solo se esconde el boton", () => {
    const inicial = acciones.match(/function mediaInitialFrame\([\s\S]*?\n\}/)?.[0];
    assert.ok(inicial, "no se encontro `mediaInitialFrame`");
    assert.match(
      inicial,
      /shape: variant === "avatar" \? FORMA_DEL_JUGADOR : \(stored\.shape as ImageFrameDraft\["shape"\]\),/,
      "una ficha vieja guardada con 'Marco' reinyectaria su forma: el selector no se ve, pero la forma vieja " +
        "se guarda de nuevo y el plantel sigue mezclando redondos con cuadrados"
    );
    /* El encuadre NO se toca: centrar la cara es tarea de la persona. */
    assert.match(inicial, /zoom: stored\.zoom,/, "se perdio el zoom que la persona acomoda");
    assert.match(inicial, /offsetX: stored\.offsetX,/, "se perdio el ajuste horizontal");
    /* Sin coma final: `offsetY` es la ultima propiedad del objeto. */
    assert.match(inicial, /offsetY: stored\.offsetY\b/, "se perdio el ajuste vertical");
  });
});
