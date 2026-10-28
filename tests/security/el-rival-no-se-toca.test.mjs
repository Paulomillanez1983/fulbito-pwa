import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const leer = (ruta) => readFileSync(join(raiz, ruta), "utf8");

/* El formato y los esquemas viven desde el 28/10 en el panel, que se mudó a su propio archivo. */
const PANTALLA = leer("components/arena-experience.tsx") + leer("components/formation-panel.tsx");
const BANCO = leer("components/squad-bench-rail.tsx");
const DATOS = leer("lib/arena-data.ts");
const TIPOS = leer("lib/types.ts");

/*
  EL EQUIPO DEL RIVAL SE MIRA, NO SE TOCA (28/10/2026).

  ===========================================================================
  LO QUE SE VIO EN EL TELEFONO
  ===========================================================================
  Partido 5 vs 5, rival "Pechera legendaria". Al entrar al rival la pantalla ofrecia:

    - los tres formatos (5v5 / 7v7 / 11v11) clickeables, con 7v7 marcado aunque el partido era 5v5;
    - los tres esquemas (3-2-1 / 2-3-1 / 2-2-2) clickeables;
    - casilleros con "+" y el texto "toca un puesto libre para sumar jugadores".

  Todo eso, en el equipo de otro. La base NO lo permite: `team_members` y `team_formation_settings`
  solo dan INSERT/UPDATE al dueño del equipo. O sea que el servidor estaba bien y la pantalla mentia:
  ofrecia acciones que no pueden guardar. Para el competidor es peor que un boton roto, porque parece
  que puede meter jugadores en el plantel ajeno.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. El formato y el esquema se eligen solo si `isManager`.
  2. El texto del banco no invita a cargar jugadores cuando no se puede.
  3. El encabezado distingue "tu equipo" de "el equipo de otro".
  4. La falta de escudo y de fotos se explica: es el plan, no una perdida de datos.
 */

describe("mirar el equipo de un rival no ofrece acciones", () => {
  it("el formato y los esquemas dependen de isManager", () => {
    assert.match(PANTALLA, /const puedeEditar = isManager && !lockedMode;/);
    assert.match(PANTALLA, /const fieldModes = puedeEditar \?/, "el formato volvio a estar suelto");
  });

  it("los esquemas no se dibujan para quien no maneja el equipo", () => {
    const presets = PANTALLA.indexOf('className="formation-presets"');
    const antes = PANTALLA.slice(presets - 60, presets);
    assert.match(antes, /\{puedeEditar \? \(/, "los esquemas volvieron a mostrarse siempre");
  });

  it("el encabezado no le habla al rival como si fuera el dueño", () => {
    assert.match(
      PANTALLA,
      /isTeamManager \? "Toca un puesto para ver su carta/,
      "el texto de dueño se muestra siempre"
    );
    assert.match(PANTALLA, /Solo su cuerpo técnico puede cambiarlo/);
  });

  it("el banco no invita a sumar jugadores en un plantel ajeno", () => {
    assert.match(BANCO, /\{canManage\s*\n\s*\? "Sin suplentes\. Toca un puesto libre/);
    assert.match(BANCO, /: "Sin suplentes cargados\."/);
  });
});

describe("lo que falta por el plan se explica, no se disimula", () => {
  it("el equipo sin Equipo Pro queda marcado", () => {
    assert.match(DATOS, /mediosOcultos: true/);
    assert.match(DATOS, /\{ \.\.\.ocultarMedios\(equipo\), mediosOcultos: true \}/);
  });

  it("el jugador sin Equipo Pro tambien queda marcado", () => {
    assert.match(DATOS, /\.\.\.ocultarMedios\(jugador\), mediosOcultos: true/);
  });

  it("la marca existe en los tipos, para que la pantalla pueda leerla", () => {
    assert.match(TIPOS, /mediosOcultos\?: boolean;/);
  });

  it("la pantalla lo dice con todas las letras", () => {
    assert.match(PANTALLA, /El escudo y las fotos se ven con Equipo Pro\./);
  });
});

describe("el ocultamiento sigue siendo el de siempre", () => {
  it("no se revela nada: se sigue ocultando igual", () => {
    /* Este test existe para que nadie "arregle" la falta de fotos mostrandolas: la regla del plan no
       se toca. `ocultarMedios` tiene que seguir limpiando los tres campos de escudo y los de foto. */
    assert.match(DATOS, /badge_url: null/);
    assert.match(DATOS, /photo_url: null/);
    assert.match(DATOS, /card_photo_url: null/);
    assert.match(DATOS, /const jugadoresVisibles = players\.map/);
  });
});
