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
    /*
      El ancla es el NOMBRE DE LA CONSULTA, no la lista de nombres completa, y eso es a proposito: la lista
      crece cada vez que se agrega una consulta al lote -el 16/10/2026 se sumo `equiposHeredados`-, y un ancla
      escrita con la lista entera se rompe por un cambio que NO rompe la invariante. Lo que hay que encontrar es
      el `Promise.all` del lote grande: se busca hacia atras su `const [` y hacia adelante su cierre.
    */
    const desde = fuente.indexOf("misEquiposMiosResult");
    assert.notEqual(desde, -1, "no se encontro el lote grande de consultas");
    /* El lote es el CUERPO del `Promise.all` -las consultas-, no la lista de nombres que las recibe. */
    const inicioLote = fuente.indexOf("await Promise.all([", desde);
    assert.notEqual(inicioLote, -1, "las consultas por identidad dejaron de viajar en un Promise.all");
    const finLote = fuente.indexOf("]);", inicioLote);
    assert.notEqual(finLote, -1, "no se encontro el cierre del lote paralelo");
    const lote = fuente.slice(inicioLote, finLote);
    assert.match(lote, /\.eq\("owner_id", user\.id\)/, "los equipos propios tienen que ir en el lote paralelo");
    assert.match(lote, /\.eq\("profile_id", user\.id\)/, "las fichas propias tienen que ir en el lote paralelo");
    /*
      Y LA HERENCIA PRO, TAMBIEN ACA ADENTRO. La consulta que le dice al jugador invitado que su equipo pago
      no puede ser una ronda aparte: seria tiempo de carga agregado en la pantalla mas visitada, para un dato
      que se necesita al mismo tiempo que todos los demas. Si alguien la saca del lote, esta prueba lo dice.
    */
    assert.match(
      lote,
      /\.rpc\("equipos_con_pro_del_usuario"\)/,
      "la herencia Pro salio del lote paralelo: la pantalla pagaria una ronda de red de mas"
    );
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
