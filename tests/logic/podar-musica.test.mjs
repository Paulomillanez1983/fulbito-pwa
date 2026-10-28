import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mkdtempSync, writeFileSync, readdirSync, utimesSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { podarBiblioteca } from "../../scripts/social/jamendo.mjs";

/*
  LA BIBLIOTECA DE MÚSICA TIENE TECHO, PERO NO DEJA DE CRECER.

  ===========================================================================
  LO QUE ESTABA MAL (27/10/2026)
  ===========================================================================
  `jamendo.mjs` tenía dos frenos:

  · una descarga por día (`DIAS_ENTRE_DESCARGAS`), y
  · un tope de 60 archivos que **cortaba las descargas**.

  La pieza consume **cuatro** pistas por corrida —una por red—. Con un alta por día, la biblioteca
  crecía más lento de lo que se gastaba: la música se repetía aunque el registro de usadas fuera
  largo. Y al llegar a 60 archivos dejaba de entrar música nueva para siempre.

  ===========================================================================
  LO QUE HACE AHORA
  ===========================================================================
  Se bajan las que hacen falta y después se **poda**: se borran las más viejas hasta dejar el techo.
  Borrar el archivo no borra la música de ninguna pieza publicada —el audio ya está mezclado dentro
  del mp4— y el registro guarda los `id`, así que una pista podada tampoco se vuelve a bajar.
*/

const carpetaTemporal = () => mkdtempSync(join(tmpdir(), "musica-"));

describe("la biblioteca de música se poda, no se frena", () => {
  it("deja el techo y borra las más viejas", () => {
    const carpeta = carpetaTemporal();
    const base = Date.now() / 1000 - 10_000;
    for (let i = 0; i < 6; i += 1) {
      const nombre = `jamendo-${i}.m4a`;
      writeFileSync(join(carpeta, nombre), "x");
      utimesSync(join(carpeta, nombre), base + i * 100, base + i * 100);
    }

    const resultado = podarBiblioteca(carpeta, 3);

    assert.equal(resultado.borradas, 3, "tendría que haber borrado 3");
    assert.deepEqual(readdirSync(carpeta).sort(), ["jamendo-3.m4a", "jamendo-4.m4a", "jamendo-5.m4a"]);
    rmSync(carpeta, { recursive: true, force: true });
  });

  it("si no llega al techo, no borra nada", () => {
    const carpeta = carpetaTemporal();
    writeFileSync(join(carpeta, "jamendo-1.m4a"), "x");
    const resultado = podarBiblioteca(carpeta, 10);
    assert.equal(resultado.borradas, 0);
    assert.equal(resultado.quedan, 1);
    rmSync(carpeta, { recursive: true, force: true });
  });

  it("una carpeta que no existe no rompe", () => {
    const resultado = podarBiblioteca(join(tmpdir(), "no-existe-jamas-123"), 5);
    assert.equal(resultado.borradas, 0);
  });

  it("no toca archivos que no son audio", () => {
    const carpeta = carpetaTemporal();
    writeFileSync(join(carpeta, "LICENCIAS.txt"), "x");
    writeFileSync(join(carpeta, "jamendo-1.m4a"), "x");
    podarBiblioteca(carpeta, 1);
    assert.deepEqual(readdirSync(carpeta).sort(), ["LICENCIAS.txt", "jamendo-1.m4a"]);
    rmSync(carpeta, { recursive: true, force: true });
  });
});
