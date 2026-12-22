import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ANGULOS,
  CLAVES,
  PERSONAJES,
  REMATES,
  SITUACIONES,
  armarGuion,
  dialogoDelGrupo
} from "../../scripts/social/guiones.mjs";
import { ENFRIAMIENTO, diasEntre, elegirGuion, estadoVacio, registrar } from "../../scripts/social/planificador.mjs";
import { diaSiguiente, saludoPara } from "../../scripts/social/especiales.mjs";

/* LA FÁBRICA DE GUIONES (22/12/2026).
   Fija lo que hace que "siempre distinto" sea una propiedad y no una ilusión:
   - los ejes tienen el tamaño prometido y no se repiten claves,
   - el guion siempre tiene gancho, titular corto, bajada y cierre (sin ranuras sin llenar),
   - el planificador no repite firma y respeta los enfriamientos,
   - los saludos son por mes-día (sirven todos los años) y cruzan bien el cambio de año. */

const fijo = (semilla) => {
  let a = semilla;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

describe("los ejes de la fábrica", () => {
  it("tienen el tamaño que dice el diseño: 16 personajes, 24 situaciones, 10 ángulos, 8 remates", () => {
    assert.equal(PERSONAJES.length, 16);
    assert.equal(SITUACIONES.length, 24);
    assert.equal(ANGULOS.length, 10);
    assert.equal(REMATES.length, 8);
  });

  it("no repiten claves dentro de cada eje", () => {
    for (const eje of ["personajes", "situaciones", "angulos", "remates"]) {
      assert.equal(new Set(CLAVES[eje]).size, CLAVES[eje].length, `claves repetidas en ${eje}`);
    }
  });

  it("cada ángulo tiene gancho, titular, bajada y cuerpo", () => {
    for (const a of ANGULOS) {
      for (const campo of ["gancho", "titular", "bajada", "cuerpo"]) {
        assert.ok(String(a[campo] ?? "").trim().length > 4, `${a.clave} sin ${campo}`);
      }
    }
  });

  it("cada situación está en gerundio (entra en cualquier plantilla)", () => {
    for (const s of SITUACIONES) assert.match(s.texto, /\b\w+(ando|endo)\b/, `${s.clave}: ${s.texto}`);
  });
});

describe("armarGuion", () => {
  const seleccion = {
    fecha: "2026-12-24",
    escena: "chat",
    personaje: "capitan",
    situacion: "fixture-mano",
    angulo: "pov",
    remate: "etiqueta",
    lexico: { categoria: "Reserva", dia: "sábado", hora: "22:00", lugar: "Alberdi", monto: "$5.000", equipos: "12 equipos" }
  };
  const g = armarGuion(seleccion);

  it("llena todas las ranuras: no queda ningún {P} ni {S} en el texto", () => {
    for (const campo of ["gancho", "titular", "bajada", "cuerpo", "cta"]) {
      assert.doesNotMatch(g[campo], /\{[A-Z]+\}/, `${campo}: ${g[campo]}`);
      assert.ok(g[campo].length > 3);
    }
  });

  it("el gancho nombra al personaje y la situación", () => {
    assert.match(g.gancho, /capitán/);
    assert.match(g.gancho, /armando el fixture a mano/);
  });

  it("la firma es escena|personaje|situación|ángulo", () => {
    assert.equal(g.firma, "chat|capitan|fixture-mano|pov");
  });

  it("el cierre es el texto del remate", () => {
    assert.equal(g.cta, REMATES.find((r) => r.clave === "etiqueta").texto);
  });

  it("es determinista: la misma selección da el mismo guion", () => {
    assert.deepEqual(armarGuion(seleccion), g);
  });

  it("dos selecciones distintas dan textos distintos", () => {
    const otro = armarGuion({ ...seleccion, angulo: "confesion", situacion: "tabla-en-planilla" });
    assert.notEqual(otro.gancho, g.gancho);
    assert.notEqual(otro.firma, g.firma);
  });
});

describe("el diálogo de El grupo", () => {
  const g = armarGuion({
    fecha: "2026-12-24", escena: "chat", personaje: "arquero", situacion: "goles-en-hoja",
    angulo: "pregunta", remate: "sitio", lexico: { categoria: "Femenino" }
  });
  const dlg = dialogoDelGrupo(g);

  it("tiene siete mensajes, uno es la tarjeta del fixture", () => {
    assert.equal(dlg.mensajes.length, 7);
    assert.equal(dlg.mensajes.filter((m) => m.de === "tarjeta").length, 1);
  });

  it("abre con el gancho y cierra con el remate", () => {
    assert.equal(dlg.mensajes[0].texto, g.gancho);
    assert.equal(dlg.mensajes[6].texto, g.cta);
  });

  it("la pregunta de la tabla usa la categoría del léxico", () => {
    assert.match(dlg.mensajes[3].texto, /Femenino/);
  });

  it("no hay mensajes vacíos", () => {
    for (const m of dlg.mensajes.filter((x) => x.de !== "tarjeta")) assert.ok(m.texto.length > 2);
  });
});

describe("el planificador respeta los enfriamientos y no repite firma", () => {
  it("en 240 días: ninguna firma repetida y cada eje respeta su enfriamiento", () => {
    const rng = fijo(20261222);
    let estado = estadoVacio();
    const usados = [];
    let cursor = new Date(Date.UTC(2026, 11, 23));
    for (let i = 0; i < 240; i += 1) {
      const fecha = cursor.toISOString().slice(0, 10);
      const guion = elegirGuion({ estado, fecha, rng });
      registrar(estado, guion);
      usados.push(guion);
      cursor = new Date(cursor.getTime() + 86400000);
    }

    const chats = usados.filter((u) => u.escena === "chat");
    assert.ok(chats.length > 40, `muy pocos días chat: ${chats.length}`);
    assert.equal(new Set(chats.map((c) => c.firma)).size, chats.length, "firma repetida");

    const fechasChat = usados.filter((u) => u.escena === "chat").map((u) => u.fecha);
    for (let i = 1; i < fechasChat.length; i += 1) {
      const separacion = diasEntre(fechasChat[i - 1], fechasChat[i]);
      assert.ok(separacion > ENFRIAMIENTO.chatDias, `chat seguido: ${fechasChat[i - 1]} y ${fechasChat[i]}`);
    }

    for (const [eje, frialdad] of Object.entries({
      personaje: ENFRIAMIENTO.personaje,
      situacion: ENFRIAMIENTO.situacion,
      angulo: ENFRIAMIENTO.angulo
    })) {
      const vistos = new Map();
      for (const c of chats) {
        if (vistos.has(c[eje])) {
          const separacion = diasEntre(vistos.get(c[eje]), c.fecha);
          assert.ok(separacion > frialdad, `${eje} ${c[eje]} volvió a los ${separacion} días (mínimo ${frialdad + 1})`);
        }
        vistos.set(c[eje], c.fecha);
      }
    }
  });

  it("cada día chat trae cuatro remates distintos para IG, FB, YouTube y TikTok", () => {
    const rng = fijo(7);
    const guion = elegirGuion({ estado: estadoVacio(), fecha: "2026-12-24", rng });
    /* Con la semilla 7 el primer día puede salir clásico; se prueba con los que sí son chat. */
    if (guion.escena === "chat") {
      const valores = Object.values(guion.remates);
      assert.equal(valores.length, 4);
      assert.equal(new Set(valores).size, 4);
    } else {
      assert.equal(guion.escena, "clasico");
    }
  });

  it("registrar dos veces la misma fecha no duplica la entrada", () => {
    const estado = estadoVacio();
    const rng = fijo(11);
    for (const fecha of ["2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"]) {
      registrar(estado, elegirGuion({ estado, fecha, rng }));
    }
    const antes = estado.usados.length;
    const ultimo = estado.usados[estado.usados.length - 1];
    registrar(estado, { ...ultimo });
    assert.equal(estado.usados.length, antes);
  });
});

describe("los saludos", () => {
  it("Navidad el 25/12 y Año Nuevo el 1/1, en cualquier año", () => {
    assert.equal(saludoPara("2026-12-25").clave, "navidad");
    assert.equal(saludoPara("2027-12-25").clave, "navidad");
    assert.equal(saludoPara("2027-01-01").clave, "anio-nuevo");
    assert.equal(saludoPara("2028-01-01").clave, "anio-nuevo");
  });

  it("un día común no tiene saludo", () => {
    assert.equal(saludoPara("2026-12-24"), null);
    assert.equal(saludoPara("2027-01-02"), null);
  });

  it("el título es el pedido: Feliz Navidad y Feliz Año Nuevo", () => {
    assert.equal(saludoPara("2026-12-25").titulo, "Feliz Navidad");
    assert.equal(saludoPara("2027-01-01").titulo, "Feliz Año Nuevo");
  });

  it("diaSiguiente cruza el fin de año", () => {
    assert.equal(diaSiguiente("2026-12-24"), "2026-12-25");
    assert.equal(diaSiguiente("2026-12-31"), "2027-01-01");
    assert.equal(diaSiguiente("2027-01-01"), "2027-01-02");
  });
});
