import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/*
  P1.4 · EL FIXTURE Y LA TABLA SE MANTIENEN AL DIA DENTRO DE LA APP (12/10/2026)

  El portal publico ya lo hacia (`components/torneo/torneo-live.tsx`): escucha los cambios de `matches`
  del torneo y vuelve a pedir la pantalla al servidor. Dentro de `/app` no habia nada, asi que la
  tabla quedaba vieja hasta navegar o recargar.

  Lo que estas pruebas fijan, que es lo que no puede volver a romperse:

    - que el canal escuche los partidos de ESE torneo (filtro por torneo), no de todos;
    - que el refresco tenga FRENO (agrupado + piso de tiempo);
    - que NO recargue la pagina (nada de `window.location.reload()`), porque eso cortaria un pago o
      un vivo: `router.refresh()` actualiza datos, no pantalla;
    - que NO se abra ningun canal si no hay torneo a la vista;
    - que el canal se cierre al desmontar (y no quede duplicado si el componente se remonta);
    - y que `matches` este publicada para Realtime en las migraciones, que es lo que hace emitir.
*/

describe("P1.4 · el torneo a la vista se mantiene al dia solo", () => {
  const componente = read("components/torneo/app-torneo-live.tsx");
  const app = read("components/arena-experience.tsx");

  it("escucha los cambios de `matches` del torneo que se esta mirando", () => {
    assert.match(componente, /"postgres_changes"/);
    assert.match(componente, /schema: "public"/);
    assert.match(componente, /table: "matches"/);
    // El filtro es por torneo: escuchar los partidos de todos los torneos seria traer de mas y
    // filtrar despues en el navegador.
    assert.match(componente, /filter: `tournament_id=eq\.\$\{torneoId\}`/);
  });

  it("el refresco tiene freno: agrupa rafagas y respeta un piso de tiempo", () => {
    assert.match(componente, /const AGRUPAR_MS = \d+/);
    assert.match(componente, /const ESPERA_MINIMA_MS = \d+/);
    // Un solo camino de refresco: si ya hay uno agendado, el aviso se agrupa en ese.
    assert.match(componente, /if \(agendado\.current !== null\) return;/);
    assert.match(componente, /Math\.max\(AGRUPAR_MS, ESPERA_MINIMA_MS - desdeElUltimo\)/);
    assert.match(componente, /window\.setTimeout\(/);
  });

  it("NO recarga la pagina: actualiza datos, no pantalla", () => {
    assert.doesNotMatch(componente, /location\.reload/);
    assert.doesNotMatch(componente, /window\.location\s*=/);
    assert.doesNotMatch(componente, /location\.assign/);
    assert.doesNotMatch(componente, /location\.href\s*=/);
    // El unico camino de actualizacion es el refresco del router.
    assert.match(componente, /router\.refresh\(\)/);
  });

  it("no pide la pantalla en medio de un pago, una carga de resultado o un vivo", () => {
    assert.match(componente, /function hayUnFlujoEnCurso\(\)/);
    // Los indicadores son los que YA existen en la app, no inventados.
    assert.match(componente, /\.enviar\.is-vivo/);
    assert.match(componente, /\.invitacion-wizard/);
    assert.match(componente, /\.payment-console/);
    assert.match(componente, /\.live-score-control/);
    assert.match(componente, /\.draw-broadcast/);
    // Y el freno se aplica de verdad antes de refrescar.
    assert.match(componente, /if \(hayUnFlujoEnCurso\(\)\) return;/);
  });

  it("sin torneo a la vista no se abre ningun canal", () => {
    const guarda = componente.indexOf("if (!torneoId) return;");
    const canal = componente.indexOf(".channel(");
    assert.ok(guarda > 0, "tiene que existir la guarda de 'sin torneo'");
    assert.ok(canal > guarda, "el canal no puede abrirse antes de mirar si hay torneo");
    // El torneo del canal es el que se pidio, no un valor fijo.
    assert.match(componente, /\.channel\(`app-torneo-vivo-\$\{torneoId\}`\)/);
  });

  it("cierra el canal al desmontar y no lo deja duplicado ni huerfano", () => {
    assert.match(componente, /supabase\.removeChannel\(canal\)/);
    // Si se desmonto mientras el cliente se estaba importando, el canal recien creado se cierra.
    assert.match(componente, /if \(!activo\) \{\s*void supabase\.removeChannel\(canal\);\s*return;\s*\}/);
    assert.match(componente, /activo = false;\s*quitar\?\.\(\);/);
  });

  it("esta montado en la app sobre el torneo activo y no dibuja nada", () => {
    assert.match(app, /import \{ AppTorneoLive \} from "@\/components\/torneo\/app-torneo-live";/);
    assert.match(app, /<AppTorneoLive torneoId=\{data\.activeTournament\?\.id \?\? null\} \/>/);
    // No dibuja: es una señal, no una parte de la pantalla.
    assert.match(componente, /return null;/);
  });
});

describe("P1.4 · `matches` esta publicada para Realtime", () => {
  it("la migracion publica la tabla (sin esto, el canal no emite nada)", () => {
    const migracion = read("supabase/migrations/20260926160000_partidos_en_vivo.sql");
    assert.match(migracion, /alter publication supabase_realtime add table public\.matches;/);
    // Y lo hace envuelto en un chequeo, para poder correr en una base que ya la tenga.
    assert.match(migracion, /pg_publication_tables/);
    assert.match(migracion, /tablename = 'matches'/);
  });
});
