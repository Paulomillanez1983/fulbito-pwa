/*
 * Pruebas de la puerta unica de Equipo Pro por equipo (16/10/2026).
 *
 * Se prueba la REGLA que decide que equipos tienen Pro, porque es la que estaba escrita dos veces y la
 * que el jugador invitado alimenta con los equipos que hereda. Las dos cosas que importan: que un
 * beneficio VENCIDO no cuente -vegetariano de foto no puede ver lo que no pago-, y que una fila SIN
 * destino (`target_id` ausente) no abra ningun equipo. Esa fila existe en la base y, si pasara el filtro,
 * habilitaria TODAS las fotos de TODOS los equipos.
 *
 * La vigencia se prueba con `esBeneficioDeEquipoVigente`, que es la unica version del vencimiento: si
 * manana cambia la forma de decidir si un plan rige, cambia aca y estas pruebas lo dicen.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
/* La extension va escrita: estas pruebas corren con `--experimental-strip-types`, que no resuelve
   modulos sin extension. Es la misma forma que usan las otras pruebas de `tests/logic`. */
import {
  equiposConProActivo,
  esBeneficioDeEquipoVigente,
  tieneProDeEquipo,
  type BeneficioDeEquipoConVencimiento
} from "../../lib/beneficios-de-equipo.ts";

/* Fechas relativas a ahora: asi la prueba no envejece. Un dia para cada lado alcanza. */
const unDia = 24 * 60 * 60 * 1000;
const vencido = new Date(Date.now() - unDia).toISOString();
const vigente = new Date(Date.now() + unDia).toISOString();

const equipoPro = (extra: Partial<BeneficioDeEquipoConVencimiento> = {}): BeneficioDeEquipoConVencimiento => ({
  plan_code: "team_pro",
  target_type: "team",
  target_id: "equipo-1",
  ...extra
});

describe("que equipos tienen Equipo Pro", () => {
  it("un Equipo Pro vigente sobre un equipo entra", () => {
    const equipos = equiposConProActivo([equipoPro({ expires_at: vigente })], esBeneficioDeEquipoVigente);
    assert.equal(equipos.has("equipo-1"), true);
    assert.equal(equipos.size, 1);
  });

  it("sin vencimiento rige siempre", () => {
    const equipos = equiposConProActivo([equipoPro({ expires_at: null })], esBeneficioDeEquipoVigente);
    assert.equal(equipos.has("equipo-1"), true);
  });

  it("un Equipo Pro VENCIDO no entra: no se muestra ni se habilita lo que no se paga", () => {
    const equipos = equiposConProActivo([equipoPro({ expires_at: vencido })], esBeneficioDeEquipoVigente);
    assert.equal(equipos.has("equipo-1"), false);
    assert.equal(equipos.size, 0);
  });

  it("un beneficio SIN destino no abre ningun equipo", () => {
    /* El caso que mas importa: `target_id` nulo no puede convertirse en "todos los equipos". */
    const sinDestino = equiposConProActivo(
      [equipoPro({ target_id: null })],
      esBeneficioDeEquipoVigente
    );
    assert.equal(sinDestino.size, 0);
  });

  it("un plan distinto, o un destino que no es un equipo, no cuenta", () => {
    const otroPlan = equiposConProActivo(
      [equipoPro({ plan_code: "professor_pro" })],
      esBeneficioDeEquipoVigente
    );
    assert.equal(otroPlan.size, 0);

    const noEsEquipo = equiposConProActivo(
      [equipoPro({ target_type: "tournament" })],
      esBeneficioDeEquipoVigente
    );
    assert.equal(noEsEquipo.size, 0, "un team_pro sobre un torneo no habilita las fotos de un equipo");
  });

  it("solo se miran los beneficios que rigen, y se juntan los que si", () => {
    const equipos = equiposConProActivo(
      [
        equipoPro({ target_id: "equipo-viejo", expires_at: vencido }),
        equipoPro({ target_id: "equipo-nuevo", expires_at: vigente })
      ],
      esBeneficioDeEquipoVigente
    );
    assert.equal(equipos.has("equipo-viejo"), false);
    assert.equal(equipos.has("equipo-nuevo"), true);
  });

  it("tieneProDeEquipo responde por el conjunto, y un equipo vacio no tiene Pro", () => {
    const equipos = equiposConProActivo([equipoPro()], esBeneficioDeEquipoVigente);
    assert.equal(tieneProDeEquipo(equipos, "equipo-1"), true);
    assert.equal(tieneProDeEquipo(equipos, "equipo-2"), false);
    assert.equal(tieneProDeEquipo(equipos, null), false, "sin equipo no hay Pro que preguntar");
    /* Y la forma que usa la pantalla: la lista de ids que devuelve `getArenaData`. */
    assert.equal(tieneProDeEquipo([...equipos], "equipo-1"), true);
    assert.equal(tieneProDeEquipo([], "equipo-1"), false);
  });
});
