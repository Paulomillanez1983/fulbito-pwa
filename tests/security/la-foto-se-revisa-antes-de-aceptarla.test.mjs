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
 * LA FOTO SE REVISA ANTES DE ACEPTARLA (16/10/2026).
 *
 * DECISION DEL DUENO, textual: "lo que tenes que hacer para que el usuario, cuando suba una foto, quede
 * perfecta... si es una captura de pantalla y vos determinas que no deben ser capturas de pantalla, entonces
 * que no permita subir esa foto".
 *
 * EL DEFECTO QUE CIERRA, medido en las fotos reales del equipo de prueba: de tres jugadores con foto, DOS
 * habian subido una foto de una pantalla -una captura del celular con la barra de estado y la de navegacion
 * de Android adentro, y una foto de la pantalla de un videojuego con las lineas de escaneo-. En un circulo de
 * 34 px eso es una mancha. Y el recorte de fondo encima le ACERTABA a esas dos -el segmentador encuentra "una
 * persona", la que esta dentro de la pantalla- y fallaba en la unica foto real: sin este filtro, la app
 * premiaba lo que hay que rechazar.
 *
 * QUE MIRA ESTA PRUEBA. El filtro en si se prueba con casos en
 * `tests/logic/foto-de-pantalla.test.ts` -incluidos los que NO deben rechazarse, que son los que mas
 * importan-. Aca se vigila el ENGANCHE, y sobre todo las dos cosas que lo harian inutil o peligroso:
 *
 *   1. Que valga SOLO para la foto del jugador (`avatar`). El escudo del equipo (`crest`) es un PNG sin datos
 *      de camara POR NATURALEZA: si la regla se aplicara tambien ahi, la app no dejaria subir escudos.
 *   2. Que el rechazo sea REVERSIBLE y que la foto vuelva al input. Si el archivo se sacara del input y no
 *      volviera, alguien elegiria "usar igual" y la foto NO se guardaria: peor que el problema original.
 */
describe("la foto se revisa antes de aceptarla", () => {
  const acciones = codigo(read("components/arena-actions.tsx"));
  const detector = codigo(read("lib/foto-de-pantalla.ts"));
  const css = read("app/globals.css");

  it("el campo de foto usa el detector", () => {
    assert.match(
      acciones,
      /import \{ MOTIVO_CAPTURA_DE_PANTALLA, medirSenalesDeLaFoto, pareceCapturaDePantalla \} from "@\/lib\/foto-de-pantalla";/,
      "el campo de foto dejo de revisar lo que se sube"
    );
    assert.match(acciones, /const senales = await medirSenalesDeLaFoto\(file\);/, "no se miden las senales de la foto");
    assert.match(acciones, /if \(pareceCapturaDePantalla\(senales\)\) \{/, "la captura de pantalla volvio a entrar");
  });

  it("vale SOLO para la foto del jugador, nunca para el escudo", () => {
    assert.match(
      acciones,
      /if \(variant === "avatar" && !sinRevisar\) \{/,
      "el filtro dejo de estar limitado a la foto del jugador: aplicado al escudo -un PNG sin datos de " +
        "camara por naturaleza- la app no dejaria subir escudos"
    );
    assert.doesNotMatch(
      acciones,
      /if \(variant === "crest"[\s\S]{0,80}pareceCapturaDePantalla/,
      "el filtro se aplico al escudo del equipo"
    );
  });

  it("la foto rechazada NO viaja con el formulario", () => {
    const rechazo = acciones.indexOf("if (pareceCapturaDePantalla(senales)) {");
    const bloque = acciones.slice(rechazo, rechazo + 700);
    assert.match(
      bloque,
      /inputRef\.current\.value = "";/,
      "la foto rechazada quedaria dentro del input: viajaria con el formulario y se guardaria igual, o sea " +
        "que el rechazo no rechazaria nada"
    );
    assert.match(bloque, /setPreview\(/, "la previa de la foto rechazada quedaria a la vista");
  });

  it("el rechazo es reversible y la foto VUELVE al input al elegir 'usar igual'", () => {
    assert.match(acciones, /Usar igual/, "desaparecio la salida: un falso positivo dejaria a la persona sin poder subir su foto");
    assert.match(
      acciones,
      /setInputFile\(archivo\);\s*\n\s*void setPreviewFromFile\(archivo, true\);/,
      "la foto no vuelve al input antes de aceptarse: al elegir 'usar igual' se veria la previa y la foto no " +
        "se guardaria, que es peor que el problema que esto viene a resolver"
    );
  });

  it("el motivo se lee en una linea y sin culpar a nadie", () => {
    assert.match(detector, /export const MOTIVO_CAPTURA_DE_PANTALLA =/, "desaparecio el motivo que se le muestra a la persona");
    const motivo = read("lib/foto-de-pantalla.ts").match(/export const MOTIVO_CAPTURA_DE_PANTALLA =\s*\n?\s*"([^"]+)"/)?.[1] ?? "";
    assert.match(motivo, /parece/i, "el motivo afirma en vez de sugerir: el detector no tiene certeza");
    assert.match(motivo, /Sacate una foto/i, "el motivo no dice QUE hacer: un rechazo sin salida es un callejon");
  });

  it("el aviso se ve como un consejo pegado al cargador", () => {
    assert.match(css, /\.media-field-rechazo \{/, "el aviso quedo sin estilos propios");
    assert.match(
      css,
      /\.media-field-rechazo button \{/,
      "la salida 'usar igual' quedo sin estilos: tiene que verse sin competir con la accion principal"
    );
  });
});
