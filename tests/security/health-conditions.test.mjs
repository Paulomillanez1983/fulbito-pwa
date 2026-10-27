import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

import {
  claveDeSalud,
  condicionesConAlerta,
  condicionesResueltas,
  esCheckoutDemorado,
  esCheckoutVencido,
  esErrorDeProveedor,
  esPagoEnCurso,
  prefijoDeClaveDeSalud,
  prioridadDeSalud,
  saludDePagos,
  textoDeHoras,
  ventanaDeRevisionDePagos
} from "../../lib/health/conditions.ts";
import { notificationRegistry } from "../../lib/notifications/registry.ts";
import { tiposDeTrabajoDelAdministrador } from "../../lib/notifications/aging.ts";

const read = (ruta) => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");
const ahora = new Date("2026-09-25T12:00:00.000Z");

/**
 * Las 15 filas que la base tenia el 25 de septiembre de 2026, leidas del SQL Editor.
 *
 * Son el caso que motivó todo el bloque: cuatro de ellas hacian que el monitor mostrara
 * "atencion inmediata" para siempre, y las cuatro ya estaban canceladas desde junio. Si vuelven
 * a contar como pendientes, esta prueba falla.
 */
const pagosReales = [
  { id: "57bec106", provider_status: "checkout_abandoned_by_user", status: "cancelled", created_at: "2026-09-21T02:16:20Z" },
  { id: "8918598e", provider_status: "checkout_abandoned_by_user", status: "cancelled", created_at: "2026-09-14T06:38:18Z" },
  { id: "beab7227", provider_status: "checkout_abandoned_by_user", status: "cancelled", created_at: "2026-09-11T23:57:17Z" },
  { id: "72d6a086", provider_status: "checkout_abandoned_by_user", status: "cancelled", created_at: "2026-09-03T12:54:53Z" },
  { id: "f9fbb984", provider_status: "checkout_expired_without_provider", status: "cancelled", created_at: "2026-06-27T14:37:21Z" },
  { id: "03229d32", provider_status: "checkout_abandoned_by_user", status: "cancelled", created_at: "2026-06-26T22:42:44Z" },
  { id: "f7c411d1", provider_status: "checkout_abandoned_by_user", status: "cancelled", created_at: "2026-06-26T21:03:00Z" },
  { id: "8c314218", provider_status: "checkout_abandoned_by_user", status: "cancelled", created_at: "2026-06-26T20:59:43Z" },
  { id: "4ae41629", provider_status: "approved", status: "approved", created_at: "2026-06-26T16:42:54Z" },
  { id: "34ad2478", provider_status: "checkout_abandoned_by_user", status: "cancelled", created_at: "2026-06-26T16:23:16Z" },
  { id: "501dc149", provider_status: "checkout_abandoned_by_user", status: "cancelled", created_at: "2026-06-26T15:02:02Z" },
  { id: "2b9a7bec", provider_status: "checkout_abandoned_by_user", status: "cancelled", created_at: "2026-06-26T12:49:28Z" },
  { id: "5584cab6", provider_status: "checkout_expired_preapproval_plan", status: "cancelled", created_at: "2026-06-24T23:12:01Z" },
  {
    id: "d486c1ce",
    provider_status: "preapproval_error",
    status: "cancelled",
    created_at: "2026-06-24T22:32:18Z",
    admin_note: "Mercado Pago devolvio un error temporal al crear la suscripcion."
  },
  {
    id: "4d3d08b4",
    provider_status: "preapproval_error",
    status: "cancelled",
    created_at: "2026-06-24T22:32:11Z",
    admin_note: "Mercado Pago devolvio un error temporal al crear la suscripcion."
  }
].map((pago) => ({ payment_provider: "mercadopago", ...pago }));

const buscar = (salud, clave) => salud.find((condicion) => condicion.clave === clave);

describe("la salud de los pagos: que cuenta y que no", () => {
  it("solo lo que sigue en curso es trabajo: lo cerrado es historia", () => {
    assert.equal(esPagoEnCurso({ id: "a", status: "checkout_pending" }), true);
    assert.equal(esPagoEnCurso({ id: "b", status: "pending_review" }), true);
    assert.equal(esPagoEnCurso({ id: "c", status: "approved" }), false);
    assert.equal(esPagoEnCurso({ id: "d", status: "rejected" }), false);
    assert.equal(esPagoEnCurso({ id: "e", status: "cancelled" }), false);
    assert.equal(esPagoEnCurso({ id: "f", status: null }), false);
  });

  it("no cuenta como alerta las cuatro filas viejas que tenian el monitor en rojo", () => {
    // Este es el hallazgo del bloque, con los datos reales: dos errores del proveedor y dos
    // checkouts vencidos, los cuatro de junio y cancelados. No hay nada que hacer con ellos.
    const salud = saludDePagos(pagosReales, ahora);
    assert.equal(buscar(salud, "proveedor-error").cantidad, 0);
    assert.equal(buscar(salud, "vencidos").cantidad, 0);
    // Y con las dos condiciones en cero, la bandeja y el monitor por fin dicen lo mismo.
    assert.deepEqual(condicionesConAlerta(salud), []);
    assert.equal(condicionesResueltas(salud).length, 2);
  });

  it("si el error sigue abierto, si cuenta", () => {
    const abierto = [
      { id: "nuevo-1", payment_provider: "mercadopago", provider_status: "preapproval_error", status: "pending_review", created_at: "2026-09-25T10:00:00Z" }
    ];
    const salud = saludDePagos(abierto, ahora);
    assert.equal(buscar(salud, "proveedor-error").cantidad, 1);
    assert.equal(buscar(salud, "proveedor-error").referencia, "nuevo-1");
  });

  it("la activacion pendiente no se cuenta dos veces: tiene su propio aviso", () => {
    // El cobro ya emite un aviso por pago cuando queda en ese estado. Si ademas contara como
    // error de proveedor, el mismo problema apareceria dos veces en la misma pantalla.
    const pago = {
      id: "act-1",
      payment_provider: "mercadopago",
      provider_status: "approved_activation_pending",
      status: "pending_review",
      created_at: "2026-09-25T10:00:00Z"
    };
    assert.equal(esErrorDeProveedor(pago), false);
    assert.equal(buscar(saludDePagos([pago], ahora), "proveedor-error").cantidad, 0);
  });

  it("un checkout que sigue esperando y ya paso el tiempo razonable es trabajo", () => {
    const hace10 = new Date(ahora.getTime() - 10 * 60 * 1000).toISOString();
    const hace90 = new Date(ahora.getTime() - 90 * 60 * 1000).toISOString();
    const base = { payment_provider: "mercadopago", status: "checkout_pending" };

    assert.equal(esCheckoutDemorado({ id: "x", ...base, created_at: hace10 }, ahora), false);
    assert.equal(esCheckoutDemorado({ id: "y", ...base, created_at: hace90 }, ahora), true);
    // Un pago que ya cerro no se demora: cerro.
    assert.equal(esCheckoutDemorado({ id: "z", ...base, status: "cancelled", created_at: hace90 }, ahora), false);
    // Y una transferencia manual no es un checkout del proveedor.
    assert.equal(esCheckoutDemorado({ id: "w", ...base, payment_provider: "manual", created_at: hace90 }, ahora), false);
  });

  it("un vencimiento tampoco cuenta si el pago ya cerro", () => {
    const vencido = { id: "v", payment_provider: "mercadopago", provider_status: "checkout_expired_without_provider" };
    assert.equal(esCheckoutVencido({ ...vencido, status: "cancelled" }), false);
    assert.equal(esCheckoutVencido({ ...vencido, status: "checkout_pending" }), true);
  });
});

describe("la salud de los pagos: cuando avisa", () => {
  it("la clave es la misma mientras el problema siga igual", () => {
    const pagos = [
      { id: "a", payment_provider: "mercadopago", provider_status: "preapproval_error", status: "pending_review", created_at: "2026-09-24T10:00:00Z" },
      { id: "b", payment_provider: "mercadopago", provider_status: "preapproval_error", status: "pending_review", created_at: "2026-09-25T10:00:00Z" }
    ];
    const hoy = buscar(saludDePagos(pagos, ahora), "proveedor-error");
    const manana = buscar(saludDePagos(pagos, new Date("2026-09-26T12:00:00Z")), "proveedor-error");

    // Con la misma cantidad y el mismo caso mas viejo, la clave no cambia: la base lo ignora y
    // el administrador no recibe el mismo aviso todos los dias.
    assert.equal(claveDeSalud(hoy), claveDeSalud(manana));
  });

  it("la clave cambia cuando aparece un caso nuevo", () => {
    const uno = [{ id: "a", payment_provider: "mercadopago", provider_status: "preapproval_error", status: "pending_review", created_at: "2026-09-24T10:00:00Z" }];
    const dos = [
      ...uno,
      { id: "b", payment_provider: "mercadopago", provider_status: "preapproval_error", status: "pending_review", created_at: "2026-09-25T10:00:00Z" }
    ];

    const antes = claveDeSalud(buscar(saludDePagos(uno, ahora), "proveedor-error"));
    const despues = claveDeSalud(buscar(saludDePagos(dos, ahora), "proveedor-error"));
    assert.notEqual(antes, despues, "un problema que crecio tiene que poder avisarse");
  });

  it("un incidente nuevo con la misma cantidad vuelve a avisar", () => {
    // El caso que romperia una clave sin referencia: en junio se arregla, en septiembre vuelve
    // a pasar con la misma cantidad, y el aviso tiene que salir de nuevo.
    const junio = [{ id: "junio", payment_provider: "mercadopago", provider_status: "preapproval_error", status: "pending_review", created_at: "2026-06-01T10:00:00Z" }];
    const septiembre = [{ id: "septiembre", payment_provider: "mercadopago", provider_status: "preapproval_error", status: "pending_review", created_at: "2026-09-01T10:00:00Z" }];

    assert.notEqual(
      claveDeSalud(buscar(saludDePagos(junio, ahora), "proveedor-error")),
      claveDeSalud(buscar(saludDePagos(septiembre, ahora), "proveedor-error"))
    );
  });

  it("la escalera decide la prioridad: lo que interrumpe va primero", () => {
    assert.equal(prioridadDeSalud("interrupcion"), "high");
    assert.equal(prioridadDeSalud("aviso"), "normal");
    assert.equal(prioridadDeSalud("cola"), "low");

    const conError = saludDePagos(
      [{ id: "a", payment_provider: "mercadopago", provider_status: "preapproval_error", status: "pending_review", created_at: "2026-09-25T10:00:00Z" }],
      ahora
    );
    assert.equal(buscar(conError, "proveedor-error").severidad, "interrupcion");
    assert.equal(buscar(conError, "vencidos").severidad, "aviso");
  });

  it("el aviso dice que paso y que hacer, y no manda a revisar el panel", () => {
    const salud = saludDePagos(
      [
        { id: "a", payment_provider: "mercadopago", provider_status: "preapproval_error", status: "pending_review", created_at: "2026-09-25T00:00:00Z" },
        { id: "b", payment_provider: "mercadopago", status: "checkout_pending", created_at: "2026-09-25T00:00:00Z" }
      ],
      ahora
    );

    const error = buscar(salud, "proveedor-error");
    assert.match(error.titulo, /Mercado Pago/);
    assert.match(error.cuerpo, /Reconciliar/, "tiene que decir cual es la accion que lo resuelve");
    assert.match(error.cuerpo, /hace 12 h/, "la antiguedad es un dato, no un detalle");
    assert.doesNotMatch(error.cuerpo, /revis[aá] el panel/i);

    const vencidos = buscar(salud, "vencidos");
    assert.match(vencidos.cuerpo, /Reconciliar/);
    assert.doesNotMatch(vencidos.cuerpo, /revis[aá] el panel/i);
  });

  it("la antiguedad se dice como la diria una persona", () => {
    assert.equal(textoDeHoras(0), "hace 1 h");
    assert.equal(textoDeHoras(5), "hace 5 h");
    assert.equal(textoDeHoras(30), "hace 1 dia");
    assert.equal(textoDeHoras(72), "hace 3 dias");
    assert.equal(textoDeHoras(Number.NaN), "hace 1 h");
  });

  it("el patron para cerrar los avisos viejos no toca los de otra condicion", () => {
    assert.equal(prefijoDeClaveDeSalud("proveedor-error"), "salud:proveedor-error:");
    assert.ok("salud:proveedor-error:2:abc:usuario".startsWith(prefijoDeClaveDeSalud("proveedor-error")));
    assert.equal("salud:vencidos:2:abc:usuario".startsWith(prefijoDeClaveDeSalud("proveedor-error")), false);
  });
});

describe("la sincronizacion del barrido de salud", () => {
  it("los dos avisos de salud estan en el contrato, con destino y con rotulo en el panel", () => {
    for (const tipo of ["admin_salud_proveedor", "admin_salud_vencidos"]) {
      const contrato = notificationRegistry[tipo];
      assert.ok(contrato, `${tipo}: tiene que estar en el contrato`);
      assert.ok(contrato.ruta, `${tipo}: sin destino no se manda`);
      assert.notEqual(contrato.seccion, "app", `${tipo}: es trabajo del panel`);
      assert.ok(contrato.asunto.trim().length > 3, `${tipo}: le falta el asunto`);
    }

    // Y son trabajo del administrador: la bandeja los va a listar.
    const trabajos = tiposDeTrabajoDelAdministrador(notificationRegistry);
    assert.ok(trabajos.includes("admin_salud_proveedor"));
    assert.ok(trabajos.includes("admin_salud_vencidos"));
  });

  it("el tipo que declara cada condicion es el que el barrido encola", () => {
    // Si la condicion dijera un tipo y el contrato tuviera otro, el aviso no tendria destino y
    // el barrido lo saltearia en silencio.
    const salud = saludDePagos(
      [{ id: "a", payment_provider: "mercadopago", provider_status: "preapproval_error", status: "pending_review", created_at: "2026-09-25T10:00:00Z" }],
      ahora
    );
    for (const condicion of salud) {
      assert.ok(notificationRegistry[condicion.tipo], `${condicion.clave}: el tipo ${condicion.tipo} no esta en el contrato`);
    }
  });

  it("el barrido corre en el cron diario y arma su clave con la condicion", () => {
    const route = read("app/api/notifications/dispatch/route.ts");
    assert.match(route, /import \{ avisarSaludDePagos \} from "@\/lib\/health\/sweep"/);
    assert.match(route, /const salud = await avisarSaludDePagos\(supabase\)/);
    // La salud viaja en la respuesta del cron: sin eso no hay nada que mirar cuando alguien
    // pregunta por que llego o no llego un aviso.
    assert.match(route, /espera,\s*\n\s*salud/);

    const barrido = read("lib/health/sweep.ts");
    assert.match(barrido, /dedupeKey: claveDeSalud\(condicion\)/);
    assert.match(barrido, /actionUrl: contrato\.ruta/, "la ruta sale del contrato, no de aca");
    assert.doesNotMatch(barrido, /actionUrl: "\//, "el barrido no puede escribir una ruta a mano");
  });

  it("el barrido cierra lo que ya no es trabajo, y deja uno solo vivo por condicion", () => {
    const barrido = read("lib/health/sweep.ts");
    // Cuando la condicion se resuelve, cierra todos sus avisos: si no, la bandeja seguiria
    // mostrando un trabajo que ya no existe.
    assert.match(barrido, /condicionesResueltas\(salud\)/);
    // Y cuando sigue con alerta, cierra los viejos salvo el actual: si no, el mismo problema
    // apareceria dos veces en la bandeja.
    assert.match(barrido, /cerrarAvisos\(supabase, condicion\.clave, claveDeSalud\(condicion\)\)/);
    assert.match(barrido, /\.update\(\{ status: "dismissed" \}\)/);
    assert.match(barrido, /prefijoDeClaveDeSalud\(clave\)/);
  });

  it("la pantalla y el barrido miran la misma ventana de pagos", () => {
    const page = read("app/admin/page.tsx");
    assert.match(page, /\.limit\(ventanaDeRevisionDePagos\)/);
    assert.doesNotMatch(page, /payment_requests"\)\.select\("\*"\)[\s\S]{0,120}limit\(80\)/);

    const barrido = read("lib/health/sweep.ts");
    assert.match(barrido, /\.limit\(ventanaDeRevisionDePagos\)/);
    assert.ok(ventanaDeRevisionDePagos > 0);
  });

  it("el monitor usa la misma definicion y no vuelve a escribirla", () => {
    const panel = read("components/admin-payments-panel.tsx");
    assert.match(panel, /saludDePagos\(request, new Date\(ahora\)\)/);
    assert.match(panel, /from "@\/lib\/health\/conditions"/);
    // El regex viejo vivia en el panel con `activation_pending` adentro, asi que un pago en
    // activacion pendiente se contaba dos veces. No puede volver.
    assert.doesNotMatch(panel, /activation_pending\|/i);
    assert.doesNotMatch(panel, /function isMercadoPagoError/);
    assert.doesNotMatch(panel, /function isCheckoutDelayed/);
    assert.doesNotMatch(panel, /function isMercadoPagoRequest/);
    // Y la espera se mide una sola vez: el instante llega por propiedad y no de un reloj propio.
    assert.match(panel, /<AdminPaymentMonitor\s*\n\s*ahora=\{ahora\}/);
  });
});
