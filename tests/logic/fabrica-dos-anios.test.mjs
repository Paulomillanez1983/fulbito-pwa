import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { ANOS_MINIMOS, cobertura, guionesPorEscena, simular } from "../../scripts/social/cobertura.mjs";
import { prng } from "../../scripts/social/motor.mjs";
import { ENFRIAMIENTO, diasEntre } from "../../scripts/social/planificador.mjs";

/*
  LA PRUEBA DE LOS DOS AÑOS (22/12/2026).

  Corre el planificador de verdad durante 730 días seguidos y contesta:
    · ninguna firma se repite (0 repetidas de N días chat),
    · cada eje respeta su enfriamiento (chat 3 días, personaje 8, situación 11, ángulo 6),
    · la fábrica (3.840 guiones por escena) cubre muchos más de 2 años,
    · el banco clásico que queda en `historial.json` también cubre 2 años o más.

  Si mañana se cambia el planificador o se gasta el banco clásico, este test se pone en rojo
  antes de que el problema llegue a producción.
*/

describe("la fábrica tiene 2+ años de producción sin repetir", () => {
  const c = cobertura({ dias: 730, desde: "2026-12-23", semilla: 20261222 });
  const s = c.simulacion;

  it("el certificado de 730 días alcanza y lo dice", () => {
    assert.equal(c.alcanza, true);
    assert.ok(c.aniosMinimos >= ANOS_MINIMOS, `alcance ${c.aniosMinimos} años`);
  });

  it("en 730 días ninguna firma se repite", () => {
    assert.equal(s.dias, 730);
    assert.ok(s.chats > 100, `muy pocos días chat: ${s.chats}`);
    assert.equal(s.firmasRepetidas, 0);
    assert.equal(s.firmasUnicas, s.chats);
  });

  it("respeta los enfriamientos: chat cada 3 días mínimo, personaje 8, situación 11, ángulo 6", () => {
    assert.ok(s.minimos.chat >= ENFRIAMIENTO.chatDias + 1, `chat cada ${s.minimos.chat} días`);
    assert.ok(s.minimos.personaje >= ENFRIAMIENTO.personaje + 1, `personaje cada ${s.minimos.personaje} días`);
    assert.ok(s.minimos.situacion >= ENFRIAMIENTO.situacion + 1, `situación cada ${s.minimos.situacion} días`);
    assert.ok(s.minimos.angulo >= ENFRIAMIENTO.angulo + 1, `ángulo cada ${s.minimos.angulo} días`);
  });

  it("la fábrica (16 × 24 × 10 = 3.840) cubre de sobra los dos años", () => {
    assert.equal(guionesPorEscena(), 16 * 24 * 10);
    assert.equal(c.chat.guiones, 3840);
    assert.ok(c.chat.anios >= 5, `la fábrica cubre ${c.chat.anios.toFixed(1)} años`);
  });

  it("el banco clásico que queda también cubre dos años o más", () => {
    assert.ok(c.clasico.libres > 0);
    assert.ok(c.clasico.anios >= ANOS_MINIMOS, `el clásico cubre ${c.clasico.anios.toFixed(1)} años`);
  });

  it("cinco años simulados tampoco repiten una firma", () => {
    const s5 = simular({ dias: 1825, desde: "2026-12-23", rng: prng(20261222) });
    assert.equal(s5.firmasRepetidas, 0, `${s5.firmasRepetidas} firmas repetidas en 1825 días`);
    assert.ok(s5.chats > 400, `muy pocos días chat en 5 años: ${s5.chats}`);
  });
});

describe("la memoria real de la fábrica tampoco repite", () => {
  const ruta = join(process.cwd(), "contenido", "guiones-usados.json");

  it("si ya hay días registrados: firmas únicas y enfriamientos respetados", () => {
    if (!existsSync(ruta)) {
      /* Todavía no hubo ningún día generado con la fábrica (arranca el 23/12/2026). */
      assert.ok(true);
      return;
    }
    const estado = JSON.parse(readFileSync(ruta, "utf8"));
    const chats = (estado.usados ?? []).filter((u) => u.escena === "chat").sort((a, b) => a.fecha.localeCompare(b.fecha));
    const firmas = chats.map((u) => u.firma).filter(Boolean);
    assert.equal(new Set(firmas).size, firmas.length, "hay una firma repetida en produccion");

    for (const [eje, frialdad] of Object.entries({
      personaje: ENFRIAMIENTO.personaje,
      situacion: ENFRIAMIENTO.situacion,
      angulo: ENFRIAMIENTO.angulo
    })) {
      const visto = new Map();
      for (const c of chats) {
        if (visto.has(c[eje])) {
          const d = diasEntre(visto.get(c[eje]), c.fecha);
          assert.ok(d > frialdad, `${eje} ${c[eje]} volvio a los ${d} dias`);
        }
        visto.set(c[eje], c.fecha);
      }
    }
    for (let i = 1; i < chats.length; i += 1) {
      assert.ok(diasEntre(chats[i - 1].fecha, chats[i].fecha) > ENFRIAMIENTO.chatDias, "dos dias chat demasiado cerca");
    }
  });
});
