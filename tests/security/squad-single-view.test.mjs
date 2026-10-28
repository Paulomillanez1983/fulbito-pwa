import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (path) => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");

const css = read("app/globals.css");
/* El panel de la cancha se mudó a components/formation-panel.tsx (28/10/2026): se leen los dos. */
const arena = read("components/arena-experience.tsx") + read("components/formation-panel.tsx");
const bench = read("components/squad-bench-rail.tsx");

/**
 * La reestructuracion del panel del club, pedida por el usuario:
 *
 *  - "Unificamos todo en una sola solapa: menos equipo, tenemos titular, el jugador con editar mi
 *     ficha, abajo el equipo con la formacion."
 *  - "El detalle del jugador (velocidad, gol, pase, red) lo podemos sacar, dado que ya tenemos
 *     cuando presionamos sobre la mini card en la formacion se ven todos esos datos."
 *  - "Compartir plantilla e invitar jugadores del banco los podemos sacar."
 *  - "Aparecerian las cartas de los jugadores en la parte inferior para poder hacer cambios de los
 *     jugadores que estan fuera de la cancha con los que estan dentro."
 *  - "Suponte que en el de 5 vs 5 te falta un jugador: presionas el contorno de la carta que esta
 *     vacia para directamente invitar. Y asi con las otras formaciones."
 *
 * Cada prueba de abajo fija una de esas decisiones para que no se deshagan sin querer.
 */
describe("el panel del club, en una sola vista", () => {
  it("no hay barra de solapas", () => {
    // Cuatro solapas estaban en el techo de lo que alguien escanea, y el contenido era
    // interdependiente: se entra y se sale de una a otra para la misma tarea.
    assert.doesNotMatch(arena, /<SquadSectionTabs/);
    assert.doesNotMatch(arena, /function SquadSectionTabs/);
  });

  it("el detalle del jugador ya no repite lo que la carta muestra", () => {
    assert.doesNotMatch(arena, /<PlayerTacticalCard/);
    assert.doesNotMatch(arena, /function PlayerTacticalCard/);
  });

  it("tu ficha, la cancha y el banco estan en la misma vista", () => {
    const vista = arena.slice(arena.indexOf('<div className="squad-screen-flow">'));
    assert.match(vista, /<PlayerSelfJoinPanel/);
    assert.match(vista, /<section className="squad-tactical-stage">/);
    assert.match(vista, /<SquadBenchRail/);
  });

  it("lo secundario queda plegado, no borrado", () => {
    // El link del plantel, los invitados y las bajas siguen estando, a un toque y fuera del camino.
    assert.match(arena, /<details className="squad-more">/);
    assert.match(arena, /Invitaciones y plantel/);
    assert.match(arena, /activePanel="invite"/);
  });
});

describe("cambiar un suplente por un titular", () => {
  it("el banco son cartas, las mismas que la cancha", () => {
    assert.match(css, /\.squad-bench-rail__card \.mini-carta \{/);
    assert.match(bench, /<PitchMiniCard dorsal=\{player\.jersey_number \?\? "-"\} ovr=\{ratingDe\(player\)\} player=\{player\} \/>/);
  });

  it("el OVR se recibe hecho: una sola definicion de como se calcula", () => {
    assert.match(bench, /ratingDe: \(player: ArenaPlayer\) => number;/);
    assert.match(arena, /ratingDe=\{\(player\) => getPlayerRating\(player, selectedTeam\)\}/);
  });

  it("se cambia eligiendo la carta y despues tocando el puesto", () => {
    assert.match(arena, /const \[benchPickPlayerId, setBenchPickPlayerId\] = useState<string \| null>\(null\);/);
    assert.match(arena, /if \(benchPickPlayerId\) placePickedBenchPlayer\(benchPickPlayerId, index\);/);
  });

  it("el cambio se guarda solo", () => {
    // Acomodar la formacion no es un formulario: no hay boton de guardar que alguien pueda olvidar.
    assert.match(arena, /void persistFormationSlotOrder\(next, "Cambio guardado"\);/);
  });

  it("los puestos se ofrecen como destino mientras hay un suplente en la mano", () => {
    assert.match(arena, /const dropTarget = Boolean\(isManager && benchPickPlayerId\);/);
    assert.match(css, /\.formation-slot\.is-drop-target \.mini-carta \{/);
  });

  it("con un suplente en la mano, el toque no abre la carta", () => {
    assert.match(arena, /if \(player && !dropTarget\) onOpenPlayer\(player\.id, index\);/);
  });
});

describe("invitar donde falta el jugador", () => {
  it("el puesto vacio trae el alta y la invitacion, en el lugar donde falta", () => {
    assert.match(arena, /isTeamManager && !selectedFormationSlotPlayer \? \(/);
    assert.match(arena, /Invitar un \{slotDraft\.position\.toLowerCase\(\)\} por WhatsApp/);
  });

  it("e invitar sigue a mano cuando la cancha esta completa", () => {
    // En 7v7 o 11v11 faltan jugadores que no tienen un puesto vacio que tocar.
    assert.match(bench, /className="squad-bench-rail__invite"/);
    assert.match(bench, /Plantel \$\{totalPlayers\}\/\$\{rosterRule\.maxPlayers\}/);
  });
});

describe("compartir: cada boton donde corresponde", () => {
  it("el equipo entero se comparte desde el club, no desde el banco", () => {
    assert.match(arena, /Compartir equipo/);
    assert.doesNotMatch(arena, /Compartir plantilla/);
  });

  it("y la formacion se guarda a mano, porque cambiarla es elegir, no acomodar", () => {
    assert.match(arena, /Guardar formación/);
    assert.match(arena, /onSaveFormation=\{saveSelectedTeamFormation\}/);
  });
});

describe("los cupos que faltan en el banco", () => {
  it("hay una carta vacia por cada suplente que falta", () => {
    // En 5v5 el banco es de 5: si hay 1 suplente, faltan 4 y se ven 4 cartas vacias.
    assert.match(bench, /Array\.from\(\{ length: vacios \}\)/);
    assert.match(bench, /const cuposLibres = Math\.max\(0, rosterRule\.substitutes - benchPlayers\.length\);/);
    assert.match(bench, /const vacios = canManage \? cuposLibres : 0;/);
  });

  it("cada carta vacia dice el puesto que falta", () => {
    assert.match(bench, /<span>\{puestoDe\(indice\)\}<\/span>/);
    assert.match(bench, /aria-label=\{`Invitar un \$\{puestoDe\(indice\)\.toLowerCase\(\)\}`\}/);
  });

  it("el puesto sale de la formacion elegida", () => {
    // Primero los puestos de la formacion, despues los que ya declaro el plantel.
    assert.match(arena, /const puestosBase = \[\n      \.\.\.currentFormation\.slots\.map\(\(slot\) => positionLabels\[slot\.label\] \?\? slot\.label\),/);
    assert.match(arena, /defaultPositions=\{puestosDelPlantel\}/);
  });

  it("los puestos no se repiten ni por mayusculas", () => {
    // El plantel tenia "MP" y "Mp" y en el selector aparecian como dos puestos distintos.
    assert.match(arena, /const clave = position\.trim\(\)\.toLowerCase\(\);\n      if \(!clave \|\| puestosVistos\.has\(clave\)\) return false;/);
  });

  it("y se puede cambiar antes de invitar", () => {
    // La formacion propone; el club decide que le falta.
    assert.match(bench, /<select/);
    assert.match(bench, /onChange=\{\(event\) => \{/);
    assert.match(bench, /<span>Puesto que falta<\/span>/);
    assert.match(arena, /positionOptions=\{puestosDelPlantel\}/);
  });

  it("la invitacion sale con el puesto en el mensaje", () => {
    // El texto vive en lib/use-team-player-invite.ts: "falta un defensor en Rayo y el puesto es tuyo".
    assert.match(arena, /inviteHrefFor=\{inviteHrefPorPuesto\}/);
    assert.match(arena, /buildPositionInviteHref\(\{\n        origin,\n        position,/);
  });
});
