import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/** El codigo, sin comentarios: las aserciones miran lo que se EJECUTA, no lo que se explica. */
function codigo(fuente) {
  return fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

const MIGRACION = "supabase/migrations/20261016150000_cupos_reales_y_herencia_pro_del_jugador.sql";

/**
 * EL CUPO DEL PLANTEL EXISTE, Y NO VIVE EN EL ENLACE (16/10/2026).
 *
 * Regla del dueno, textual: "solamente van a poder jugar los 8 primeros que se inscriban y paguen. Entonces, no
 * podemos recibir mas de 8 invitaciones." El enlace se reparte a mil -eso esta bien-: lo que se limita es la
 * ACEPTACION.
 *
 * POR QUE NO SE PONE EN `max_uses`, que era lo primero que uno intenta: `use_count` solo SUBE, nunca baja. Un
 * enlace con `max_uses` igual al tope del plantel queda agotado PARA SIEMPRE, y entonces un equipo que pierde un
 * jugador no puede volver a llenar ese lugar con el mismo enlace que ya repartio. Ademas el enlace agotado se
 * leeria "esta invitacion no sirve" cuando lo que corresponde decir es "Equipo completo".
 *
 * DONDE SI VIVE: en la ACEPTACION, con DOS guardias. El trigger de la base
 * (`app_private.validar_cupo_del_plantel`) que corta la ficha de mas, y `public.cupo_de_la_invitacion`, que es la
 * que deja que la pantalla diga "Equipo completo" con los numeros reales.
 *
 * LOS NUMEROS SON UNO SOLO. La base los declara (10/11/16) y `lib/roster.ts` los declara; esta prueba exige que
 * digan LO MISMO, porque si se separan, la pantalla y la base empiezan a mentir distinto.
 */
describe("el cupo del plantel se declara una sola vez y coincide entre la app y la base", () => {
  const ruta = read("app/api/invite-links/route.ts");
  const codigoRuta = codigo(ruta);
  const migracion = read(MIGRACION);
  const roster = read("lib/roster.ts");

  it("el enlace del plantel ya no nace con un tope de usos inventado", () => {
    assert.doesNotMatch(
      codigoRuta,
      /max_uses:\s*\d/,
      "algun enlace volvio a nacer con un `max_uses` escrito a mano: `use_count` solo sube, asi que un tope en el enlace lo agota para siempre"
    );
    assert.match(
      codigoRuta,
      /max_uses:\s*null,/,
      "los dos enlaces tienen que nacer SIN tope de usos: el limite es la aceptacion, no el reparto"
    );
    assert.doesNotMatch(
      codigoRuta,
      /max_uses[^\n]*\b35\b/,
      "el 35 suelto volvio: no se corresponde con ningun formato real, porque ningun equipo tiene 35 jugadores"
    );
  });

  it("el tope del plantel lo pone la base, sobre team_members", () => {
    assert.match(
      migracion,
      /create or replace function app_private\.validar_cupo_del_plantel\(\)/,
      "desaparecio el guardia de cupo del plantel: se podria volver a cargar la ficha numero 11 de un 5v5"
    );
    assert.match(
      migracion,
      /create trigger team_members_cupo[\s\S]{0,120}before insert on public\.team_members/,
      "la funcion existe pero no esta enganchada al alta de jugadores: no se aplicaria nunca"
    );
  });

  it("los numeros del plantel de la base son los mismos que los de la pantalla", () => {
    assert.match(
      migracion,
      /when '5v5'::public\.field_mode then 10/,
      "el 5v5 de la base no dice 10"
    );
    assert.match(
      migracion,
      /when '7v7'::public\.field_mode then 11/,
      "el 7v7 de la base no dice 11"
    );
    assert.match(
      migracion,
      /else 16/,
      "el 11v11 de la base no dice 16 -y el default tiene que ser el MAS PERMISIVO, para no bloquear planteles legitimos sin formato guardado-"
    );
    /* La otra mitad: la pantalla. Si estos cambian, la prueba tiene que fallar y enterarnos. */
    assert.match(roster, /"5v5": \{[^}]*maxPlayers: 10 \}/);
    assert.match(roster, /"7v7": \{[^}]*maxPlayers: 11 \}/);
    assert.match(roster, /"11v11": \{[^}]*maxPlayers: 16 \}/);
  });

  it("la pantalla puede decir 'Equipo completo' con los numeros reales", () => {
    assert.match(
      migracion,
      /create or replace function public\.cupo_de_la_invitacion\(p_invite_code text\)/,
      "desaparecio `cupo_de_la_invitacion`: la invitacion de un plantel lleno no tendria como mostrarse como completa"
    );
    assert.match(
      migracion,
      /ocupados integer,\s*hay_lugar boolean/,
      "la funcion perdio los numeros: sin `ocupados` y `hay_lugar` la pantalla no puede mostrar el estado real"
    );
  });

  it("el enlace de torneo no se toco", () => {
    assert.match(
      codigoRuta,
      /kind === "tournament_team" \? activeExpiresAt\(30\) : null/,
      "el enlace de torneo perdio su vencimiento de 30 dias"
    );
  });
});
