import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

import {
  agruparPendientes,
  claveDeRecordatorio,
  diasDeEspera,
  escalonDeEspera,
  escalonesDeEspera,
  seccionesDelPanel,
  textoDeRecordatorio,
  tiposDeTrabajoDelAdministrador
} from "../../lib/notifications/aging.ts";
import { notificationRegistry } from "../../lib/notifications/registry.ts";

describe("el recordatorio de lo que quedo esperando", () => {
  it("no avisa por lo que se resuelve el mismo dia y escala por tramos", () => {
    assert.equal(escalonDeEspera(0), 0);
    assert.equal(escalonDeEspera(1), 0);
    assert.equal(escalonDeEspera(2), 1);
    assert.equal(escalonDeEspera(4), 1);
    assert.equal(escalonDeEspera(5), 2);
    assert.equal(escalonDeEspera(9), 2);
    assert.equal(escalonDeEspera(40), escalonesDeEspera.length);
    assert.equal(escalonDeEspera(9999), escalonesDeEspera.length);
    assert.equal(escalonDeEspera(Number.NaN), 0);
  });

  it("la clave cambia cuando cambia el estado y no cuando sigue igual", () => {
    const base = claveDeRecordatorio("comercial", 2, 1);
    assert.equal(claveDeRecordatorio("comercial", 2, 1), base);
    // Un pendiente mas: es otro estado, tiene que volver a avisar.
    assert.notEqual(claveDeRecordatorio("comercial", 3, 1), base);
    // El mismo pendiente, mas viejo: tambien es otro estado.
    assert.notEqual(claveDeRecordatorio("comercial", 2, 2), base);
    // Otra seccion con los mismos numeros no se pisa con esta.
    assert.notEqual(claveDeRecordatorio("contenido", 2, 1), base);
  });

  it("el barrido no se cuenta a si mismo", () => {
    // Si los avisos de recordatorio entraran en la lista de trabajo, cada corrida contaria
    // los recordatorios de la corrida anterior y el sistema se retroalimentaria solo.
    const trabajo = tiposDeTrabajoDelAdministrador(notificationRegistry);
    assert.ok(trabajo.length > 0, "tiene que haber trabajo del administrador en el contrato");
    for (const tipo of trabajo) {
      assert.ok(!tipo.startsWith("admin_pendientes_"), `${tipo}: un recordatorio no puede ser trabajo pendiente`);
    }
    assert.ok(trabajo.includes("admin_venue_pending"), "las fichas por verificar son trabajo del administrador");
    assert.ok(trabajo.includes("admin_payment_request"), "los comprobantes son trabajo del administrador");
    assert.ok(!trabajo.includes("campaign"), "una novedad no es trabajo del administrador");
  });

  it("las secciones del panel no incluyen los avisos de la propia persona", () => {
    const secciones = seccionesDelPanel(notificationRegistry);
    assert.ok(!secciones.includes("app"));
    assert.ok(secciones.includes("comercial"));
    assert.ok(secciones.includes("contenido"));
  });

  it("el texto dice bien si es uno o son varios", () => {
    const uno = textoDeRecordatorio({ seccion: "contenido", cantidad: 1, diasDelMasViejo: 4, escalon: 1, familia: "contenido", ejemplo: "Ficha de Nico" });
    assert.match(uno.title, /un asunto/i);
    assert.match(uno.body, /1 asunto espera/);
    assert.match(uno.body, /Ficha de Nico/);

    const varios = textoDeRecordatorio({ seccion: "comercial", cantidad: 3, diasDelMasViejo: 11, escalon: 3, familia: "comercial", ejemplo: null });
    assert.match(varios.title, /3 asuntos/i);
    assert.match(varios.body, /3 asuntos esperan/);
    assert.doesNotMatch(varios.body, /El mas viejo: /, "sin ejemplo no se inventa uno");
  });

  it("mide la espera con datos rotos sin romperse", () => {
    const ahora = new Date("2026-09-25T12:00:00.000Z");
    assert.equal(diasDeEspera("2026-09-23T12:00:00.000Z", ahora), 2);
    assert.equal(diasDeEspera(null, ahora), 0);
    assert.equal(diasDeEspera("no es una fecha", ahora), 0);
  });

  it("el recordatorio toma el destino del contrato, no de un valor escrito aparte", () => {
    // Esta es la sincronizacion hecha codigo: si el destino se escribiera de nuevo aca, el
    // dia que cambie la ruta del contrato el aviso seguiria llevando a la vieja.
    const fuente = readFileSync("lib/notifications/aging-run.ts", "utf8").replace(/\r\n/g, "\n");
    assert.match(fuente, /actionUrl:\s*contrato\.ruta/);
    assert.match(fuente, /notificationRegistry\[tipo\]/);
  });

  it("agrupa por seccion, toma el mas viejo y descarta lo que todavia no espera", () => {
    const ahora = new Date("2026-09-25T12:00:00.000Z");
    const resumen = agruparPendientes(
      notificationRegistry,
      [
        { notification_type: "admin_venue_pending", title: "Cancha nueva", created_at: "2026-09-24T12:00:00.000Z" },
        { notification_type: "admin_professor_pending", title: "Ficha de Nico", created_at: "2026-09-21T12:00:00.000Z" },
        { notification_type: "admin_store_pending", title: "Comercio del barrio", created_at: "2026-09-18T12:00:00.000Z" },
        { notification_type: "match_score", title: "Marcador", created_at: "2026-09-01T12:00:00.000Z" }
      ],
      ahora
    );

    // Las tres fichas son la misma seccion y el aviso es uno solo; el marcador es de la
    // app y no es trabajo del administrador, por mas viejo que sea.
    assert.equal(resumen.length, 1);
    assert.equal(resumen[0].seccion, "contenido");
    assert.equal(resumen[0].cantidad, 3);
    assert.equal(resumen[0].diasDelMasViejo, 7);
    assert.equal(resumen[0].ejemplo, "Comercio del barrio");
    assert.equal(resumen[0].escalon, 2);

    // Todo lo que se resuelve el mismo dia queda afuera: no tiene que sonar.
    const fresco = agruparPendientes(
      notificationRegistry,
      [{ notification_type: "admin_store_pending", title: "Recien entrado", created_at: "2026-09-25T09:00:00.000Z" }],
      ahora
    );
    assert.equal(fresco.length, 0);
  });

  it("cada seccion tiene su tipo de aviso declarado en el contrato", () => {
    for (const seccion of seccionesDelPanel(notificationRegistry)) {
      const tipo = `admin_pendientes_${seccion}`;
      assert.ok(notificationRegistry[tipo], `falta declarar ${tipo} en el registro de destinos`);
      assert.ok(notificationRegistry[tipo].ruta, `${tipo}: un aviso sin destino no se puede mandar`);
    }
  });
});
