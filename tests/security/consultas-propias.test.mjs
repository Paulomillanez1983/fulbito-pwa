import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  P0.1 · LO PROPIO NO PUEDE DEPENDER DEL RECORTE (11/10/2026)

  El defecto que esto fija, y que reporto el dueno: los equipos se pedian con un recorte global
  (`limit(360)`, por fecha de creacion) y RECIEN DESPUES se filtraba por usuario, igual que las fichas
  (`limit(1400)`) y los partidos (`limit(800)`). Un equipo que quedaba fuera de ese recorte no
  aparecia ni para su propio dueno, sin ningun error; y el invitado sin sesion veia un conjunto
  distinto que el logueado.

  Lo que se vigila aca, en orden de importancia:
    1. que existan las dos consultas por IDENTIDAD (equipos por `owner_id`, fichas por `profile_id`);
    2. que viajen en el MISMO `Promise.all` que el resto (en paralelo no cuesta tiempo; una ronda
       aparte si costaria);
    3. que si alguno de esos identificadores no vino en la ventana se pidan sus dependientes;
    4. y que el arreglo solo SUME: nunca filtre ni descarte lo que ya estaba.
*/

describe("P0.1 · lo propio del usuario no depende del recorte global", () => {
  const fuente = read("lib/arena-data.ts");

  it("pregunta por identidad los equipos propios y las fichas propias", () => {
    assert.match(fuente, /\.from\("teams"\)\s*\n?\s*\.select\("\*"\)\s*\n?\s*\.eq\("owner_id", user\.id\)/);
    assert.match(fuente, /\.from\("team_members"\)\s*\n?\s*\.select\("\*"\)\s*\n?\s*\.eq\("profile_id", user\.id\)/);
    assert.match(fuente, /misEquiposMiosResult/);
    assert.match(fuente, /misFichasMiasResult/);
  });

  it("las dos consultas por identidad viajan en el mismo Promise.all (sin ronda extra)", () => {
    /* El ancla tiene que ser la del LOTE GRANDE y no la del arranque sin sesion: las dos empiezan
       parecido y la primera aparicion de `adCampaignsResult` pertenece al lote del invitado. */
    const ancla = "misEquiposMiosResult, misFichasMiasResult] = await Promise.all([";
    const desde = fuente.indexOf(ancla);
    assert.notEqual(desde, -1, "no se encontro el lote grande de consultas");
    const lote = fuente.slice(desde, fuente.indexOf("]);", desde));
    assert.match(lote, /\.eq\("owner_id", user\.id\)/, "los equipos propios tienen que ir en el lote paralelo");
    assert.match(lote, /\.eq\("profile_id", user\.id\)/, "las fichas propias tienen que ir en el lote paralelo");
  });

  it("si lo propio no vino en la ventana, pide sus dependientes", () => {
    assert.match(fuente, /const faltantes = \[\.\.\.idsPropios\]\.filter/);
    assert.match(fuente, /\.from\("team_members"\)\.select\("\*"\)\.in\("team_id", faltantes\)/);
    assert.match(fuente, /\.from\("team_formation_settings"\)\.select\("\*"\)\.in\("team_id", faltantes\)/);
    assert.match(fuente, /\.from\("matches"\)\.select\("\*"\)\.in\("home_team_id", faltantes\)/);
    assert.match(fuente, /\.from\("matches"\)\.select\("\*"\)\.in\("away_team_id", faltantes\)/);
    assert.match(fuente, /\.from\("friendly_matches"\)\.select\("\*"\)\.in\("home_team_id", faltantes\)/);
    assert.match(fuente, /\.from\("tournament_teams"\)/);
  });

  it("y despues las copas donde juegan esos equipos, mas las que organiza", () => {
    assert.match(fuente, /copasPropias/);
    assert.match(fuente, /\.from\("tournaments"\)\.select\("\*"\)\.in\("id", copasPropias\)/);
    assert.match(fuente, /\.from\("tournaments"\)\.select\("\*"\)\.eq\("organizer_id", user\.id\)/);
  });

  it("solo suma: nunca quita lo que ya estaba", () => {
    assert.match(fuente, /const sumarPor = <T>\(actuales: T\[\], nuevos: T\[\], clave: \(fila: T\) => string\): T\[\] => \{/);
    assert.match(fuente, /return \[\.\.\.actuales, \.\.\.nuevos\.filter/);
    assert.match(fuente, /rawTeams = sumarPor\(rawTeams/);
    assert.match(fuente, /rawPlayers = sumarPor\(rawPlayers/);
    assert.match(fuente, /rawMatches = sumarPor\(/);
    assert.match(fuente, /rawTournaments = sumarPor\(/);
  });

  it("las formaciones se suman por equipo + modo + posicion, porque no tienen id propio", () => {
    assert.match(fuente, /rawTeamFormations = sumarPor\(/);
    assert.match(fuente, /`\$\{fila\.team_id\}:\$\{fila\.field_mode\}:\$\{fila\.slot_order\}`/);
  });
});
