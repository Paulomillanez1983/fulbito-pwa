import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  // Se normalizan los finales de linea: el repositorio mezcla CRLF y LF, y una busqueda con "\n"
  // fallaria sin que el archivo este mal.
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

const css = read("app/globals.css");
const mini = read("components/pitch-mini-card.tsx");
/* El panel de la cancha se mudó a components/formation-panel.tsx (28/10/2026) para recuperar margen del
   tope de peso. Lo que este test fija es el comportamiento, no en qué archivo quedó: se leen los dos. */
const arena = read("components/arena-experience.tsx") + read("components/formation-panel.tsx");

/**
 * Dos pedidos concretos del usuario, con su porque:
 *
 *  1. "Borrar el contorno dorado de la carta": el panel dibujaba un marco con el color del estado
 *     del jugador POR FUERA de la carta. Era una capa vieja que sobrevivio cuando el panel dejo de
 *     tener fondo propio, y se veia como un marco dorado flotando alrededor de la carta.
 *  2. "La mini carta de la cancha, que al tocarla se despliegue con zoom": en la cancha cada puesto
 *     era un circulo con la cara y el nombre afuera, y al tocarlo abria la carta sin transicion.
 *
 * Las pruebas de abajo fijan las decisiones para que no se deshagan sin querer.
 */
describe("la carta, sin contorno dorado", () => {
  it("el panel no dibuja el marco de afuera", () => {
    // Se apaga el pseudo-elemento (`content: none`), que es no dibujarlo. Taparlo con otro color no
    // serviria: el marco sigue ahi, solo que de otro color.
    assert.match(css, /\.player-ultimate-card::after \{\n  content: none !important;/);
  });

  it("el panel no dibuja su propio marco: ni borde, ni halo, ni fondo", () => {
    // El panel es solo el soporte de la carta, pero traia un borde del color de acento del jugador
    // (dorado cuando esta disponible) y un halo del mismo color. Como el panel es mas grande que la
    // carta, ese marco se veia POR FUERA de ella: era el "contorno dorado" que seguia apareciendo.
    assert.match(css, /\.player-ultimate-card\.player-ultimate-card \{\n  border: 0 !important;\n  background: none !important;\n  box-shadow: none !important;/);
  });

  it("el resplandor de arriba pierde el color de acento", () => {
    assert.match(
      css,
      /\.player-ultimate-card::before \{\n  background: repeating-linear-gradient\(112deg, rgba\(255, 255, 255, \.045\) 0 1px, transparent 1px 13px\) !important;/
    );
  });

  it("el brillo diagonal de la carta se conserva: adentro del dibujo, el dorado esta bien", () => {
    assert.match(read("lib/share-card-renderers.ts"), /const holo = ctx\.createLinearGradient\(0, 0, ANCHO, ALTO\)/);
  });
});

describe("la mini carta de la cancha", () => {
  it("el puesto de la cancha usa la mini carta y no el circulo", () => {
    assert.match(arena, /<PitchMiniCard/);
    assert.match(mini, /mini-carta__foto/);
  });

  it("respeta la jerarquia de la carta grande: foto, dorsal y OVR", () => {
    // El orden no es decoracion: es el mismo de la carta que se comparte.
    assert.match(css, /\.mini-carta \{\n  position: relative;\n  display: block;\n  width: 46px;/);
    assert.match(mini, /mini-carta__numero/);
    assert.match(mini, /mini-carta__ovr/);
  });

  it("el nombre va afuera: a 46 px no hay letra que se lea", () => {
    assert.doesNotMatch(mini, /mini-carta__nombre/);
    assert.match(arena, /<span>\{player\?\.alias \|\| player\?\.display_name \|\| slot\.label\}<\/span>/);
  });

  it("el puesto libre se ve como un lugar a completar", () => {
    assert.match(css, /\.mini-carta--vacio \{/);
    assert.match(mini, /mini-carta__mas/);
    assert.match(mini, /if \(!player\) \{/);
  });

  it("no usa span adentro: la etiqueta del puesto le romperia el fondo y el borde", () => {
    // `.formation-slot span` le pega a cualquier span de adentro del boton.
    assert.doesNotMatch(mini, /<span/);
  });

  it("la profundidad de la cancha se mantiene", () => {
    assert.match(css, /scale: calc\(\.88 \+ var\(--depth, 50\) \* \.0026\)/);
  });
});

describe("tocar la mini carta pide la carta", () => {
  it("el toque abre la ficha del jugador", () => {
    // Salvo cuando hay un suplente en la mano: ahi el toque elige el puesto para el cambio.
    assert.match(arena, /if \(player && !dropTarget\) onOpenPlayer\(player\.id, index\);/);
  });

  it("y abre la CARTA, no solo el panel de abajo", () => {
    // El gesto natural es tocar la carta para verla. Si el toque solo selecciona al jugador, su
    // ficha aparece mas abajo, en el panel del club, y desde la cancha parece que no paso nada.
    assert.match(
      arena,
      /const openFormationPlayer = useCallback\(\(playerId: string, slotIndex: number\) => \{\n    setSelectedSlotIndex\(slotIndex\);\n    setSelectedPlayerId\(playerId\);\n    setPlayerCardModalId\(playerId\);/
    );
  });

  it("y no intercambia puestos: eso quedo detras de Cambiar", () => {
    // Antes, tocar un puesto abria la carta y ademas elegia el puesto; el toque siguiente, sobre
    // otro puesto ocupado, intercambiaba a los dos jugadores. El dueño del club tocaba una cara
    // para verla y movia de lugar a dos jugadores sin querer. Ahora el intercambio necesita que
    // alguien haya pedido "Cambiar", que es lo que marca `pendingSwapSlotIndex`.
    assert.match(
      arena,
      /canSwapInto = Boolean\(isManager && player && pendingSwapSlotIndex != null && pendingSwapSlotIndex !== index && players\[pendingSwapSlotIndex\]\)/
    );
    assert.match(arena, /if \(canSwapInto && onSwapSlots && pendingSwapSlotIndex != null\) \{/);
  });
});

describe("compartir tiene que verse", () => {
  it("el boton principal lleva el dorado con la letra oscura", () => {
    // Tenia la letra oscura y el fondo negro a la vez, porque mas arriba en la hoja hay una regla
    // vieja que le fuerza el fondo con `!important` y borra el degradado con
    // `background-image: initial !important`. Se veia el hueco, no el boton.
    assert.match(
      css,
      /\.player-ultimate-card \.player-card-actions button:first-child \{\n  background-color: #d3a02f !important;\n  background-image: linear-gradient\(160deg, #f0c14b, #d3a02f\) !important;\n  color: #0a0f18 !important;/
    );
  });

  it("el dorado va como color de fondo ADEMAS del degradado", () => {
    // Respaldo: si el degradado no se pinta, el boton sigue siendo dorado y la letra oscura se lee.
    assert.match(css, /background-color: #d3a02f !important;/);
  });

  it("el hover mantiene el dorado: en el telefono el hover se queda pegado despues del toque", () => {
    assert.match(
      css,
      /\.player-ultimate-card \.player-card-actions button:first-child:hover,\n\.player-ultimate-card \.player-card-actions button:first-child:focus-visible \{\n  background-color: #dcaa35 !important;/
    );
  });
});

describe("el pop-up de la carta, con zoom", () => {
  it("la carta crece en vez de aparecer de golpe", () => {
    assert.match(css, /@keyframes carta-pop \{/);
    assert.match(css, /\.player-card-backdrop \.player-ultimate-card \{\n  transform-origin: 50% 76%;\n  animation: carta-pop/);
  });

  it("el zoom sale de donde esta el dedo, no del centro de la pantalla", () => {
    // Los puestos de la cancha quedan en la mitad de abajo: el origen del zoom va ahi.
    assert.match(css, /transform-origin: 50% 76%;/);
  });

  it("el dedo ve que toco antes de que abra el pop-up", () => {
    assert.match(css, /\.formation-slot:active \.mini-carta \{/);
  });

  it("el fondo del pop-up no queda aplanado por la pantalla del club", () => {
    // En celular, `.squad-screen-flow > *` le pone `position: relative !important` a todos los hijos
    // directos, y el fondo del pop-up es uno de ellos: quedaba DENTRO del flujo, al final de una
    // pantalla larga, fuera de la vista. El sintoma era el peor: se tocaba la mini carta y parecia
    // que no pasaba nada, aunque la carta se abria de verdad.
    assert.match(css, /\.player-card-backdrop\.player-card-backdrop \{\n  position: fixed !important;\n  inset: 0 !important;/);
  });

  it("con menos movimiento pedido, el pop-up no se anima pero abre igual", () => {
    assert.match(
      css,
      /@media \(prefers-reduced-motion: reduce\) \{\n  \.player-card-backdrop \.player-ultimate-card \{\n    animation: none;/
    );
  });
});
