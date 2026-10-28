import assert from "node:assert/strict";
import { mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { sonidosLocales } from "../../scripts/social/sonido.mjs";

/*
  LO QUE PASÓ (28/10/2026) — y por qué este test existe.

  El 27/10 se cambió `sonidosLocales` para que ordenara por fecha de modificación, y se usó
  `statSync` sin importarlo. `node --check` pasó: valida sintaxis, no identificadores. El test
  `sonido-por-red` pasó 8/8: prueba `planDeSonido`, que recibe la biblioteca ya resuelta y nunca
  llama a esta función. La corrida real salió en VERDE con CERO reels: los cinco renders murieron
  con `ReferenceError: statSync is not defined` y cada uno se imprimió como una línea más.

  Un import que falta no se detecta leyendo el archivo ni comprobando la sintaxis: se detecta
  LLAMANDO a la función. Por eso este test la llama de verdad, sobre archivos de verdad.
*/

describe("sonidosLocales", () => {
  it("devuelve los archivos de audio, los más nuevos primero", () => {
    const carpeta = mkdtempSync(join(tmpdir(), "sonidos-"));
    const viejo = join(carpeta, "efecto-viejo.mp3");
    const nuevo = join(carpeta, "efecto-nuevo.wav");
    writeFileSync(viejo, "x");
    writeFileSync(nuevo, "x");
    /* Se fuerzan las fechas para no depender del reloj de la máquina. */
    utimesSync(viejo, new Date("2026-01-01T00:00:00Z"), new Date("2026-01-01T00:00:00Z"));
    utimesSync(nuevo, new Date("2026-10-27T00:00:00Z"), new Date("2026-10-27T00:00:00Z"));

    const listado = sonidosLocales(carpeta);

    assert.equal(listado.length, 2, "no vio los dos archivos de audio");
    assert.ok(listado[0].endsWith("efecto-nuevo.wav"), "el más nuevo no quedó primero");
    assert.ok(listado[1].endsWith("efecto-viejo.mp3"), "el más viejo no quedó segundo");
  });

  it("ignora lo que no es audio", () => {
    const carpeta = mkdtempSync(join(tmpdir(), "sonidos-"));
    writeFileSync(join(carpeta, "leeme.txt"), "x");
    writeFileSync(join(carpeta, "portada.png"), "x");
    writeFileSync(join(carpeta, "golpe.m4a"), "x");

    const listado = sonidosLocales(carpeta);

    assert.equal(listado.length, 1, `devolvió ${listado.length} archivos y solo hay uno de audio`);
    assert.ok(listado[0].endsWith("golpe.m4a"));
  });

  it("una carpeta que no existe devuelve lista vacía, no un error", () => {
    assert.deepEqual(sonidosLocales(join(tmpdir(), "no-existe-esta-carpeta-9f3a")), []);
  });
});
