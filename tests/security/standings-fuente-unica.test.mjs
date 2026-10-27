import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/** Se miran los archivos SIN comentarios: el comentario que explica por que se saco una copia nombra el codigo viejo. */
function sinComentarios(texto) {
  return texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/*
  UNA SOLA IMPLEMENTACION DE LA TABLA DE POSICIONES, Y ES `lib/standings.ts`.

  El 09/10/2026 se revisaron los lugares que todavia calculaban posiciones por su cuenta. Habia tres
  candidatos: `lib/demo.ts`, `components/admin-tournaments-panel.tsx` y `components/arena-experience.tsx`.

  Los dos ultimos NO son la tabla y NO se unificaron:
    - `admin-tournaments-panel.tsx` (`computeTournamentRanking`) calcula un RANKING con un puntaje
      propio (`scoreFor`/`rating`, con bonus de campeon). Ordena por ese rating primero: no es el
      motor de la tabla y no se puede mudar sin cambiar lo que ve el organizador.
    - `arena-experience.tsx` (`computeTeamRating`) calcula un RATING de equipo que ademas mezcla los
      amistosos con otro peso. No es la tabla.

  `lib/demo.ts` SI era una copia: el mismo acumulador de puntos (3/1), los mismos partidos finales, y
  solo desempataba por puntos y diferencia de gol. Se reemplazo por una llamada al motor unico,
  declarando esos dos criterios a mano para conservar EXACTAMENTE el mismo orden. Esta prueba impide
  que la copia vuelva.
*/
describe("una sola fuente de verdad para la tabla de posiciones", () => {
  it("el demo delega el calculo de posiciones en el motor unico", () => {
    const demo = read("lib/demo.ts");
    assert.match(demo, /import \{ computeStandings as \w+ \} from "\.\/standings\.ts";/);
    // Llama al motor unico y declara sus desempates a mano (puntos y diferencia de gol).
    assert.match(demo, /computeStandingsDelMotor\(\{[\s\S]{0,200}tieBreakers: \["points", "goalDiff"\]/);
  });

  it("no queda el acumulador de puntos duplicado en el demo", () => {
    const codigo = sinComentarios(read("lib/demo.ts"));
    assert.doesNotMatch(codigo, /home\.points = \(home\.points \?\? 0\) \+ 3/, "el demo volvio a acumular puntos a mano");
    assert.doesNotMatch(codigo, /const table = new Map<string, ArenaTeam>\(\)/, "el demo volvio a armar su propia tabla");
  });

  it("la clasificacion del fixture y las llaves sale del motor unico", () => {
    for (const archivo of ["lib/fixtures.ts", "lib/tournament-structure.ts"]) {
      assert.match(read(archivo), /import \{ qualifiedFromGroup \} from "\.\/standings\.ts";/, `${archivo} no usa el motor unico`);
    }
    assert.match(
      sinComentarios(read("lib/tournament-structure.ts")),
      /return qualifiedFromGroup\(groupTeams, groupMatches, slots\);/
    );
    assert.match(
      sinComentarios(read("lib/fixtures.ts")),
      /qualifiers\.push\(\.\.\.qualifiedFromGroup\(groupTeams, groupMatches, 2\)\);/
    );
  });

  it("la pagina publica del torneo dibuja la tabla del motor unico", () => {
    const pagina = read("app/t/[slug]/page.tsx");
    assert.match(pagina, /import \{ computeStandings \} from "@\/lib\/standings";/);
    assert.match(pagina, /return computeStandings\(\{ teams, matches \}\);/);
  });

  it("el panel de admin y la pantalla de arena NO se declaran motor de la tabla", () => {
    // No son la tabla: uno arma un ranking con rating y el otro un rating con amistosos. Se dejan
    // como estan (ver informe-p1-standings.md); lo unico que se fija es que no se muden al motor.
    assert.doesNotMatch(read("components/admin-tournaments-panel.tsx"), /from "@\/lib\/standings"/);
    assert.doesNotMatch(read("components/arena-experience.tsx"), /from "@\/lib\/standings"/);
  });
});
