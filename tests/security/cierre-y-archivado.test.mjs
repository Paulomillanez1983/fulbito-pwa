import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  P1.1 + P1.2 · DOS HUECOS DE LA MAQUINA DE ESTADOS DEL TORNEO (11/10/2026)

  P1.1 · Des-archivar rompia: escribia `status: "published"`, que NO existe en el enum
         `tournament_status` (`draft`, `registration`, `active`, `completed`, `archived`). La base
         rechazaba el valor, la respuesta era un 500 y el torneo quedaba archivado para siempre.
  P1.2 · El cierre desde el vivo era el unico camino que escribia `status: "final"` sin pasar por
         `sePuedeCerrarElActa`: en una eliminatoria se podia cerrar un partido empatado y dejarlo `final`
         SIN ganador, trabando el cuadro en silencio.

  Estas pruebas fijan las dos cosas: que el estado que se escribe exista, y que ningun camino pueda
  cerrar un partido de eliminatoria sin ganador.
*/

describe("P1.1 · des-archivar escribe un estado que existe", () => {
  const esquema = read("supabase/migrations/20260608133909_init_fulbito_arena_schema.sql");
  const ruta = read("app/api/tournaments/[tournamentId]/route.ts");

  it("el enum de estados del torneo no tiene `published`", () => {
    const bloque = esquema.slice(
      esquema.indexOf("create type public.tournament_status"),
      esquema.indexOf("create type public.tournament_status") + 200
    );
    assert.match(bloque, /'draft'/);
    assert.match(bloque, /'archived'/);
    assert.doesNotMatch(bloque, /'published'/, "si algun dia se agrega al enum, esta prueba hay que revisarla");
  });

  it("el archivado usa `archived` y el des-archivado vuelve a `active`", () => {
    /* Ojo: el COMENTARIO de la correccion cita el valor viejo para explicar el defecto, asi que la
       prueba tiene que mirar solo el codigo. */
    const codigo = ruta.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.match(codigo, /update\(\{ status: body\.archived \? "archived" : "active" \}\)/);
    assert.doesNotMatch(codigo, /"published"/, "`published` no existe en el enum: la base lo rechaza con 500");
  });
});

describe("P1.2 · ningun cierre puede dejar una eliminatoria sin ganador", () => {
  const vivo = read("app/api/live/score/route.ts");

  it("el cierre desde el vivo usa la misma regla que el panel", () => {
    assert.match(vivo, /import \{ sePuedeCerrarElActa \} from "@\/lib\/fixtures"/);
    assert.match(vivo, /sePuedeCerrarElActa\(actaDelCierre\)/);
    assert.match(vivo, /if \(!actaLegal\.ok\) return NextResponse\.json\(\{ error: actaLegal\.motivo \}, \{ status: 409 \}\)/);
  });

  it("el acta se arma con el marcador que se va a escribir y los penales guardados", () => {
    assert.match(vivo, /phase: match\.phase/);
    assert.match(vivo, /home_score: correccion\.valores \? correccion\.valores\.home_score : match\.home_score/);
    assert.match(vivo, /home_penalties: match\.home_penalties \?\? null/);
    assert.match(vivo, /away_penalties: match\.away_penalties \?\? null/);
  });

  it("la consulta del partido trae los datos que la regla necesita", () => {
    assert.match(
      vivo,
      /\.select\("id,tournament_id,venue_id,home_team_id,away_team_id,scheduled_at,status,home_score,away_score,home_penalties,away_penalties,phase,result_locked_at"\)/,
      "sin phase ni los penales, la regla no se puede evaluar"
    );
  });

  it("el panel sigue aplicando la misma regla (las dos puertas, una sola verdad)", () => {
    const panel = read("app/api/admin/match-results/review/route.ts");
    assert.match(panel, /sePuedeCerrarElActa/);
  });
});
