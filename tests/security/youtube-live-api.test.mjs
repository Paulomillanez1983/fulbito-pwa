import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { cambiosDeCierre, filaDelEvento, marcarEventoTerminado, registrarEventoDelVivo } from "../../lib/live-evento.ts";

/**
 * La llamada a YouTube estuvo rota sin que se notara: la direccion llevaba la accion en la
 * ruta (`/liveStreams/insert`), que en la API v3 no existe, y Google respondia 404 con el
 * cuerpo vacio. La pantalla mostraba "Unexpected end of JSON input" y nunca se creaba la
 * transmision. Estas comprobaciones son para que no vuelva.
 */
const root = process.cwd();
const fuente = readFileSync(join(root, "lib/youtube-live.ts"), "utf8").replace(/\r\n/g, "\n");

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
    const ruta = readFileSync(join(root, "app/api/live/events/[id]/ingest/route.ts"), "utf8").replace(/\r\n/g, "\n");
    assert.match(ruta, /datosDeIngesta/);
    assert.doesNotMatch(ruta, /stream_name|ingestionAddress/);
  });
});

/*
  ASENTAR EL PARTIDO QUE SE TRANSMITE.

  Medido en la base el 2026-10-05: `live_stream_events` estaba en CERO filas y la app transmite todos los
  dias. El telefono manda el video, dibuja la placa y cierra la publicacion del canal, pero hasta hoy no
  dejaba registro del partido. Y sin registro, el menu de partidos no puede ofrecer "Ver repeticion" ni
  los enlaces al canal: la funcion ya estaba construida y nunca recibia el dato.
*/
describe("asentar el partido del vivo", () => {
  const datos = { broadcastId: "br-123", urlDelVivo: "https://youtube.com/watch?v=abc" };
  const entrada = {
    partidoId: "partido-1",
    torneoId: "torneo-1",
    usuarioId: "usuario-1",
    titulo: "Sub 13 · Fecha 3",
    datos,
    ahora: "2026-10-05T18:00:00.000Z"
  };

  it("al salir al aire, la fila queda EN VIVO con su enlace y su hora de arranque", () => {
    const fila = filaDelEvento(entrada);
    assert.equal(fila.lifecycle_status, "live");
    assert.equal(fila.actual_started_at, "2026-10-05T18:00:00.000Z");
    // El enlace guardado es lo que despues enciende "Ver repeticion" en la app.
    assert.equal(fila.youtube_watch_url, "https://youtube.com/watch?v=abc");
    assert.equal(fila.watch_url, "https://youtube.com/watch?v=abc");
    assert.equal(fila.youtube_broadcast_id, "br-123");
    assert.equal(fila.match_id, "partido-1");
    assert.equal(fila.tournament_id, "torneo-1");
    // El modo y el tipo tienen que ser los mismos con los que se midio el permiso, o la fila miente.
    assert.equal(fila.mode, "official_auto");
    assert.equal(fila.stream_type, "match");
  });

  it("al cortar, queda TERMINADO con su hora de fin", () => {
    assert.deepEqual(cambiosDeCierre("2026-10-05T20:30:00.000Z"), {
      lifecycle_status: "complete",
      actual_ended_at: "2026-10-05T20:30:00.000Z"
    });
  });

  it("un AMISTOSO se asienta atado al amistoso, sin inventar un torneo", () => {
    /*
      Antes esto devolvia null: la tabla se habia creado con `tournament_id not null` y un amistoso no
      tiene torneo, asi que el insert lo rechazaba la base. La migracion
      `20261005154500_live_sin_torneo_obligatorio.sql` deja el torneo vacio, y la fila se ata al amistoso
      en su propia columna. NO se le inventa un torneo para que entre: un dato inventado en la tabla del
      vivo es peor que un hueco.
    */
    const fila = filaDelEvento({ ...entrada, torneoId: "", amistosoId: "amistoso-9" });
    assert.equal(fila.tournament_id, null, "el amistoso no tiene torneo, y se asienta vacio");
    assert.equal(fila.friendly_match_id, "amistoso-9");
    assert.equal(fila.match_id, null, "y no se cuela como si fuera partido de torneo");
  });

  it("sin torneo NI amistoso no se asienta nada (y tampoco se rompe nada)", () => {
    assert.equal(filaDelEvento({ ...entrada, torneoId: "", amistosoId: "" }), null);
  });

  it("una columna uuid NUNCA queda en cadena vacia: la base rechaza \"\" con 22P02", () => {
    /*
      MEDIDO EN PRODUCCION EL 06/10/2026, en los logs del deploy, cargando un replay:

          22P02 invalid input syntax for type uuid: ""

      Un partido de TORNEO igual llega con `amistosoId` en cadena vacia -es como lo arma la ruta del
      vivo-. Con `?? null` la columna quedaba en `""`, que para la base NO es "vacio": es un uuid
      invalido, y rechaza la fila COMPLETA. El asiento se hacia, la base lo tiraba, y el catch de la
      funcion lo registraba en los logs sin que nadie lo mirara. Eso es lo que explica la tabla en CERO
      filas del 05/10, con la app transmitiendo todos los dias.

      Por eso la prueba usa la cadena vacia a proposito, y no la omite: es la forma real de la llamada.
    */
    const fila = filaDelEvento({ ...entrada, amistosoId: "" });
    assert.equal(fila.friendly_match_id, null, "sin amistoso, la columna va vacia de verdad (null)");
    assert.equal(fila.match_id, "partido-1", "y el partido de torneo sigue atado a SU partido");
    assert.deepEqual(
      Object.entries(fila).filter(([, valor]) => valor === ""),
      [],
      "una cadena vacia en cualquier columna uuid hace fallar el insert entero"
    );
  });

  it("si la base falla, NO se rompe la transmision (devuelve null, no explota)", async () => {
    /*
      ESTA ES LA PRUEBA QUE MAS IMPORTA. Esto corre en el camino por el que el telefono ya esta
      transmitiendo. Si asentar la fila pudiera lanzar un error, el catch de la ruta convertiria la
      respuesta en un 502 y el que filma veria que "no se pudo preparar la transmision" — con el video
      saliendo igual. El asiento no puede costar una transmision.
    */
    const clienteQueRompe = {
      from() {
        throw new Error("la base se cayo");
      }
    };
    assert.equal(await registrarEventoDelVivo(clienteQueRompe, entrada), null);
    assert.equal(await marcarEventoTerminado(clienteQueRompe, { partidoId: "partido-1" }), false);
  });

  it("la ruta que el telefono ya llama asienta y cierra el partido", () => {
    /* La guarda de cableado: sin estas dos llamadas, el archivo de arriba existe y no lo usa nadie —
       que es exactamente el error que dejo la tabla vacia. */
    const ruta = readFileSync("app/api/live/youtube/partido/route.ts", "utf8").replace(/\r\n/g, "\n");
    assert.match(ruta, /registrarEventoDelVivo\(/);
    assert.match(ruta, /marcarEventoTerminado\(/);
    /* Y con la clave de servicio: la leccion ya escrita en auto-create es que con la sesion del usuario
       la escritura choca con RLS, vuelve 403 y nadie mira la respuesta. */
    assert.match(ruta, /createSupabaseServiceClient\(\) \?\? supabase/);
  });
});
