import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = process.cwd();
const leer = (ruta) => readFileSync(join(raiz, ruta), "utf8");

const PANTALLA = leer("components/arena-experience.tsx");
const ZONA = leer("components/torneo/zona-delicada-del-torneo.tsx");

/*
  ARCHIVAR Y ELIMINAR, DONDE SE BUSCA (28/10/2026).

  ===========================================================================
  EL REPORTE
  ===========================================================================
  El dueño lo dijo dos veces: "tampoco veo la posibilidad de eliminar un torneo" y, buscándolo en la
  pantalla, "el botón eliminar torneo no existe".

  Tenía razón, y no era que no existiera: `ZonaDelicadaDelTorneo` se montaba **solo** dentro del panel
  "Mis torneos" de la consola de pagos. El organizador entra a la pestaña Torneos, abre su torneo y ahí
  no hay ninguna acción de administración. Un botón que está en otro lado se siente igual que uno que no
  existe.

  ===========================================================================
  LO QUE ESTE TEST FIJA
  ===========================================================================
  1. La pestaña Torneos monta la zona delicada, al final del torneo abierto.
  2. Se le pasan los MISMOS números que mira el servidor: equipos anotados y partidos cargados.
  3. Solo se dibuja para quien organiza (o un admin): el resto no ve una puerta que no abre.
  4. El panel de pagos la sigue teniendo: no se movió, se sumó el segundo lugar.
 */

describe("la pestaña Torneos tiene archivar y eliminar", () => {
  it("monta la zona delicada", () => {
    assert.match(
      PANTALLA,
      /import \{ ZonaDelicadaDelTorneo \} from "@\/components\/torneo\/zona-delicada-del-torneo";/
    );
    assert.match(PANTALLA, /<ZonaDelicadaDelTorneo/);
  });

  it("la dibuja al final del torneo abierto, no escondida en otra pantalla", () => {
    const tablero = PANTALLA.indexOf("vista={leagueView}");
    const zona = PANTALLA.indexOf("{zonaDelicada}");
    assert.ok(tablero > 0 && zona > tablero, "quedó fuera del tablero del torneo");
  });

  it("le pasa los números del servidor, no estimaciones", () => {
    assert.match(PANTALLA, /partidosCargados=\{tournamentMatches\.length\}/);
    assert.match(
      PANTALLA,
      /equiposAnotados=\{data\.tournamentTeams\.filter\(\(fila\) => fila\.tournament_id === data\.activeTournament\?\.id\)\.length\}/
    );
  });

  it("solo para quien organiza, o un admin", () => {
    assert.match(PANTALLA, /data\.user\?\.id === data\.activeTournament\.organizer_id/);
    assert.match(PANTALLA, /hasAllowedAdminAccess\(data\.user\.roles, data\.user\.email\)/);
  });

  it("el componente igual se esconde solo si no organizás", () => {
    /* Doble red: aunque el padre se equivoque, el componente no dibuja nada para un tercero. */
    assert.match(ZONA, /if \(!esOrganizador\) return null;/);
  });
});

describe("el panel de pagos no se queda sin la zona", () => {
  it("la sigue montando", () => {
    const pagos = leer("components/payment-tournaments-panel.tsx");
    assert.match(pagos, /<ZonaDelicadaDelTorneo/);
  });
});
