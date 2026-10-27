import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  applyScoreDelta,
  isLiveScoreSide,
  isValidLiveScoreDelta,
  isMatchWindowOpen,
  liveScoreWindowState,
  liveWindowLeadMs,
  liveWindowTailMs
} from "../../lib/live-score.ts";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

const kickoff = new Date("2026-09-21T20:00:00.000Z").getTime();
const scheduledAt = new Date(kickoff).toISOString();
const minute = 60 * 1000;

describe("marcador en vivo en dos toques", () => {
  it("abre la ventana 45 minutos antes del horario y la cierra 4 horas despues", () => {
    assert.equal(liveWindowLeadMs, 45 * 60 * 1000);
    assert.equal(liveWindowTailMs, 4 * 60 * 60 * 1000);
    assert.equal(isMatchWindowOpen(scheduledAt, kickoff - liveWindowLeadMs), true);
    assert.equal(isMatchWindowOpen(scheduledAt, kickoff - liveWindowLeadMs - minute), false);
    assert.equal(isMatchWindowOpen(scheduledAt, kickoff + liveWindowTailMs), true);
    assert.equal(isMatchWindowOpen(scheduledAt, kickoff + liveWindowTailMs + minute), false);
    // Sin horario no hay ventana: un partido a confirmar no habilita carga en vivo.
    assert.equal(isMatchWindowOpen(null, kickoff), false);
  });

  it("despues de la ventana el marcador en vivo queda bloqueado", () => {
    // El candado: pasada la ventana no se carga mas por este camino. Si no, cualquier capitan
    // podria entrar dias despues, cambiar un resultado viejo y dar vuelta la tabla.
    const after = liveScoreWindowState({ scheduledAt, status: "result_pending" }, kickoff + liveWindowTailMs + minute);
    assert.equal(after.open, false);
    assert.match(after.reason, /ya cerro/);
    // Adentro de la ventana el mismo partido si se puede operar.
    assert.equal(liveScoreWindowState({ scheduledAt, status: "scheduled" }, kickoff + minute).open, true);
  });

  it("no reabre un resultado ya cerrado, ni siquiera dentro de la ventana", () => {
    const locked = liveScoreWindowState({ scheduledAt, resultLockedAt: new Date().toISOString(), status: "result_pending" }, kickoff + minute);
    assert.equal(locked.open, false);
    assert.match(locked.reason, /ya quedo cerrado/);
    assert.equal(liveScoreWindowState({ scheduledAt, status: "final" }, kickoff + minute).open, false);
    assert.equal(liveScoreWindowState({ scheduledAt, status: "cancelled" }, kickoff + minute).open, false);
    assert.equal(liveScoreWindowState({ scheduledAt, status: "scheduled" }, kickoff - 2 * 60 * minute).open, false);
  });

  it("un gol de menos nunca deja el marcador en negativo", () => {
    assert.equal(applyScoreDelta(0, -1), 0);
    assert.equal(applyScoreDelta(2, -1), 1);
    assert.equal(applyScoreDelta(3, 1), 4);
    assert.equal(applyScoreDelta(null, -1), 0);
    assert.equal(applyScoreDelta(undefined, 1), 1);
  });

  it("solo acepta un gol por toque, del local o del visitante", () => {
    assert.equal(isLiveScoreSide("home"), true);
    assert.equal(isLiveScoreSide("away"), true);
    assert.equal(isLiveScoreSide("0-3"), false);
    assert.equal(isValidLiveScoreDelta(1), true);
    assert.equal(isValidLiveScoreDelta(-1), true);
    assert.equal(isValidLiveScoreDelta(7), false);
    assert.equal(isValidLiveScoreDelta("1"), false);
  });

  it("el endpoint del marcador pide sesion, permiso y ventana antes de escribir", () => {
    const route = read("app/api/live/score/route.ts");
    // Sesion: sin usuario no se sabe quien es el responsable del marcador.
    assert.match(route, /createSupabaseServerClient/);
    assert.match(route, /supabase\.auth\.getUser\(\)/);
    assert.match(route, /status: 401/);
    // Permiso: el mismo helper que usan los torneos y los equipos del amistoso.
    assert.match(route, /getTournamentAccess/);
    assert.match(route, /managesTeam/);
    assert.match(route, /status: 403/);
    // Candado: la ventana se mira antes de tocar el marcador.
    const windowCheck = route.indexOf("if (!window.open)");
    const tournamentWrite = route.indexOf('.from("matches")');
    assert.ok(windowCheck > 0, "El endpoint tiene que chequear la ventana");
    assert.ok(tournamentWrite > windowCheck, "La ventana se chequea antes de escribir el marcador");
    assert.match(route, /liveScoreWindowState/);
    assert.match(route, /locked: true/);
    // Un solo toque: cambia la columna del equipo que toco el boton. (La variable se llama `lado` desde
    // que el endpoint tambien cierra el resultado: ahi no hay lado ni toque que valga, y el lado se
    // resuelve una sola vez para las dos ramas.)
    assert.match(route, /applyScoreDelta/);
    assert.match(route, /lado === "home" \? \{ home_score: nextSide \} : \{ away_score: nextSide \}/);
    // Y el lado se exige antes de escribir, con el mismo mensaje en las dos ramas.
    assert.match(route, /if \(lado === null \|\| toque === null\) return NextResponse\.json\(\{ error: faltaElGol \}, \{ status: 400 \}\);/);
    // El marcador nunca se escribe en negativo desde el cuerpo del pedido.
    assert.doesNotMatch(route, /home_score: Math\./);
  });

  it("la ventana del partido vive en un solo lugar", () => {
    const friendly = read("components/friendly-match-detail.tsx");
    const control = read("components/live-score-control.tsx");
    assert.match(friendly, /import \{ liveWindowLeadMs, liveWindowTailMs \} from "@\/lib\/live-score";/);
    assert.doesNotMatch(friendly, /const broadcastLeadMs = 45/);
    assert.doesNotMatch(friendly, /const broadcastTailMs = 4/);
    assert.doesNotMatch(control, /45 \* 60 \* 1000/);
    assert.match(control, /liveScoreWindowState/);
  });

  it("el bloque de marcador en vivo se usa en la pantalla del amistoso y en la del torneo", () => {
    assert.match(read("components/friendly-match-detail.tsx"), /kind="friendly"/);
    assert.match(read("components/arena-experience.tsx"), /kind="tournament"/);
  });
});
