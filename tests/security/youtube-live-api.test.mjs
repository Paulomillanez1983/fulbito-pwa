import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * La llamada a YouTube estuvo rota sin que se notara: la direccion llevaba la accion en la
 * ruta (`/liveStreams/insert`), que en la API v3 no existe, y Google respondia 404 con el
 * cuerpo vacio. La pantalla mostraba "Unexpected end of JSON input" y nunca se creaba la
 * transmision. Estas comprobaciones son para que no vuelva.
 */
const root = process.cwd();
const fuente = readFileSync(join(root, "lib/youtube-live.ts"), "utf8");

describe("la app le habla a YouTube con las direcciones correctas", () => {
  it("no pone la accion en la ruta: la dice el metodo HTTP", () => {
    // La direccion se arma con `ruta`. Antes se armaba con `${recurso}/${accion}`, y quedaba
    // /liveStreams/insert y /liveStreams/list, que en la v3 no existen.
    assert.match(fuente, /new URL\(`\$\{youtubeApi\}\/\$\{ruta\}`\)/);
    assert.doesNotMatch(fuente, /new URL\(`\$\{youtubeApi\}\/\$\{recurso\}/);
    assert.match(fuente, /const accionesConNombre = new Set\(\["bind", "transition"\]\)/);
  });

  it("lista con GET y el resto con POST", () => {
    // Con POST siempre, "listar" habria creado un stream nuevo en vez de leer el existente.
    assert.match(fuente, /const esListado = accion === "list"/);
    assert.match(fuente, /method: esListado \? "GET" : "POST"/);
  });

  it("programa la publicacion en el futuro, que es lo que YouTube exige", () => {
    assert.match(fuente, /scheduledStartTime: horaProgramada\(programadoPara\)/);
    assert.match(fuente, /Date\.now\(\) \+ 2 \* 60 \* 1000/);
  });

  it("no deja el error opaco cuando Google responde con el cuerpo vacio", () => {
    assert.match(fuente, /async function leerJson/);
    assert.match(fuente, /Google devolvio una respuesta vacia al/);
    assert.doesNotMatch(fuente, /await response\.json\(\)/);
  });

  it("usa las acciones reales de la API", () => {
    assert.match(fuente, /"liveStreams",\s*"insert"/);
    assert.match(fuente, /"liveBroadcasts",\s*"insert"/);
    assert.match(fuente, /"liveBroadcasts",\s*"bind"/);
  });

  it("la clave de ingesta no viaja al navegador: se pide por permiso", () => {
    // La fila de la base guarda el identificador del stream, no la clave.
    const ruta = readFileSync(join(root, "app/api/live/events/[id]/ingest/route.ts"), "utf8");
    assert.match(ruta, /datosDeIngesta/);
    assert.doesNotMatch(ruta, /stream_name|ingestionAddress/);
  });
});
