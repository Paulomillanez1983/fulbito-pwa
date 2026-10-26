/*
 * LA ACREDITACION A MANO NO SE COBRA NI QUEMA EL DESCUENTO (26/10/2026).
 *
 * Las dos cosas que estas pruebas fijan, y que se midieron con una cuenta nueva real:
 *
 *   1. Un beneficio acreditado desde el panel NO es una compra. Antes, el solo hecho de recibirlo hacia
 *      que el asistente pasara de "$9.000, 50% el primer mes" a "$17.999: ya usaste el descuento", sin que
 *      nadie hubiera pagado nada. `planesQueLaCuentaYaUso` es quien decide a quien se le OFRECE la promo,
 *      y ahora distingue las dos huellas que deja el alta manual (`payment_provider = 'manual'`).
 *   2. El credito sin equipo -Equipo Pro acreditado a alguien que todavia no tiene equipo- tiene que ser
 *      visible para el asistente de alta. Antes solo existia para el servidor: la persona llegaba a
 *      "Paso 3 de 4 - El pago" y se le pedia Mercado Pago por algo que ya tenia.
 *
 * Se prueban las dos funciones puras. El candado de verdad vive en la base; ver la migracion
 * `20261026120000_la_acreditacion_a_mano_no_quema_el_primer_mes.sql`, que aplica el mismo criterio.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
/* La extension va escrita: estas pruebas corren con `--experimental-strip-types`, que no resuelve
   modulos sin extension. Es la misma forma que usan las otras pruebas de `tests/logic`. */
import { creditoDeEquipoPro, esBeneficioDeEquipoVigente } from "../../lib/beneficios-de-equipo.ts";
import { planesQueLaCuentaYaUso } from "../../lib/payments.ts";

const aFuturo = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
const aPasado = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

const pagoManual = { id: "p-manual", plan_code: "team_pro" as const, status: "approved", payment_provider: "manual" };
const pagoReal = { id: "p-real", plan_code: "team_pro" as const, status: "approved", payment_provider: "mercadopago" };

describe("la acreditacion a mano no quema el descuento de primer mes", () => {
  it("un pago manual aprobado no cuenta como uso del plan", () => {
    const usados = planesQueLaCuentaYaUso([], [pagoManual]);
    assert.equal(usados.has("team_pro"), false);
  });

  it("un beneficio que salio de un pago manual tampoco cuenta", () => {
    const beneficios = [{ plan_code: "team_pro" as const, source_payment_request_id: "p-manual" }];
    const usados = planesQueLaCuentaYaUso(beneficios, [pagoManual]);
    assert.equal(usados.has("team_pro"), false);
  });

  it("un pago real aprobado sigue bloqueando: la regla del dueno no se toco", () => {
    const usados = planesQueLaCuentaYaUso([], [pagoReal]);
    assert.equal(usados.has("team_pro"), true);
  });

  it("un beneficio pagado de verdad sigue bloqueando", () => {
    const beneficios = [{ plan_code: "team_pro" as const, source_payment_request_id: "p-real" }];
    const usados = planesQueLaCuentaYaUso(beneficios, [pagoReal]);
    assert.equal(usados.has("team_pro"), true);
  });

  it("un beneficio sin pago detras (carga vieja) sigue contando", () => {
    const beneficios = [{ plan_code: "team_pro" as const, source_payment_request_id: null }];
    const usados = planesQueLaCuentaYaUso(beneficios, []);
    assert.equal(usados.has("team_pro"), true);
  });
});

describe("el credito sin equipo se ve desde la pantalla", () => {
  it("encuentra el credito y devuelve su vencimiento", () => {
    const beneficios = [
      { plan_code: "team_pro", target_type: "team", target_id: null, expires_at: aFuturo }
    ];
    const credito = creditoDeEquipoPro(beneficios, esBeneficioDeEquipoVigente);
    assert.deepEqual(credito, { venceEl: aFuturo });
  });

  it("no confunde un equipo Pro ya activo con un credito sin equipo", () => {
    const beneficios = [
      { plan_code: "team_pro", target_type: "team", target_id: "equipo-1", expires_at: aFuturo }
    ];
    assert.equal(creditoDeEquipoPro(beneficios, esBeneficioDeEquipoVigente), null);
  });

  it("un credito vencido no se ofrece", () => {
    const beneficios = [
      { plan_code: "team_pro", target_type: "team", target_id: null, expires_at: aPasado }
    ];
    assert.equal(creditoDeEquipoPro(beneficios, esBeneficioDeEquipoVigente), null);
  });

  it("un Pro de otro plan no es un credito de equipo", () => {
    const beneficios = [
      { plan_code: "professor_pro", target_type: "team", target_id: null, expires_at: aFuturo }
    ];
    assert.equal(creditoDeEquipoPro(beneficios, esBeneficioDeEquipoVigente), null);
  });
});
