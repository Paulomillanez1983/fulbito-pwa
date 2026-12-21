import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

function codigo(fuente) {
  return fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/**
 * SIN EQUIPO PRO TAMBIEN SE INVITA (21/12/2026)
 *
 * La regla vieja (16/10/2026), pedida por el dueno: sin Equipo Pro no se generaba el link de invitacion.
 * Se cambio a pedido del mismo dueno (21/12/2026): el embudo moria ahi -sin invitados no hay
 * plantel-, asi que el link se arma siempre. Los jugadores que entran a un equipo sin Pro quedan
 * sin foto ni carta; para competir en copas sigue haciendo falta Equipo Pro.
 */
describe("con o sin Equipo Pro se puede invitar jugadores", () => {
  const acciones = codigo(read("components/arena-actions.tsx"));
  const hook = codigo(read("lib/use-team-player-invite.ts"));

  it("el hook del plantel ya no se corta por falta de plan", () => {
    assert.match(hook, /if \(blocked \|\| !origin \|\| !teamId\) \{/, "el hook volvio a exigir equipo pro para armar el link");
    assert.doesNotMatch(hook, /!teamProActive\) \{/, "teamProActive volvio a cortar el link");
  });

  it("el constructor de links de la pantalla del club ya no exige plan", () => {
    assert.match(acciones, /if \(!origin \|\| !team\) return "";/, "el constructor del club volvio a exigir plan");
    assert.doesNotMatch(acciones, /!hasTeamProAccess\(team\.id\)\) return "";/, "volvio el corte por plan en el constructor");
  });

  it("el panel del club dibuja el link de invitar sin plan", () => {
    assert.match(acciones, /\{teamInviteHref\(selectedOwnedTeam\) \? \(/, "el panel del club volvio a esconder el link sin plan");
  });

  it("la tarjeta de invitar ya no queda apagada ni muda", () => {
    assert.match(acciones, /\{mode === "slot" \|\| !teamInviteHref\(\) \? null : \(/, "la tarjeta de invitar volvio a exigir plan");
    assert.doesNotMatch(acciones, /Para sumar jugadores primero el club tiene que activar Equipo Pro/, "volvio el texto que manda a pagar antes de invitar");
  });
});
