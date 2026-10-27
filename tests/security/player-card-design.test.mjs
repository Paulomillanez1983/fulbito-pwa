import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

/**
 * El diseno de la carta del jugador, elegido por el usuario sobre tres versiones dibujadas y
 * comparadas: "la foto al mando, con el borde de la version de coleccion".
 *
 * Las decisiones de abajo no son gustos: cada una responde a un criterio de diseno o a una
 * limitacion real de los datos de la app. Van escritas aca para que nadie las deshaga sin saber
 * por que estaban.
 */
const render = read("lib/share-card-renderers.ts");

describe("carta del jugador: la foto manda, el OVR pesa", () => {
  it("la foto ocupa la parte de arriba de lado a lado, sin ventana", () => {
    // Una ventana chica convierte la carta en una ficha generica: deja de ser DE ESA persona.
    assert.match(render, /const ALTO_FOTO = 812;/);
    assert.match(render, /Math\.max\(ANCHO \/ portrait\.width, ALTO_FOTO \/ portrait\.height\)/);
  });

  it("la foto se funde con la franja de datos, nunca con un corte seco", () => {
    // Sin el velo la carta se ve armada en dos pedazos.
    assert.match(render, /const inferior = ctx\.createLinearGradient\(0, 430, 0, ALTO_FOTO\)/);
    assert.match(render, /addColorStop\(1, "#0b1119"\)/);
  });

  it("el OVR va en un disco dorado montado sobre el borde", () => {
    // Es el dato que se presume al compartir: tiene que tener peso propio.
    assert.match(render, /const discoX = ANCHO - 178;/);
    assert.match(render, /ctx\.arc\(discoX, discoY, 92, 0, Math\.PI \* 2\)/);
    assert.match(render, /ctx\.fillText\("OVR", discoX, discoY \+ 42\)/);
  });

  it("mantiene el formato vertical 5:7, que entra en un estado de WhatsApp", () => {
    assert.match(render, /const ANCHO = 900;/);
    assert.match(render, /const ALTO = 1260;/);
  });
});

describe("carta del jugador: lo mejor de la version de coleccion", () => {
  it("tiene el borde iridiscente", () => {
    assert.match(render, /const holo = ctx\.createLinearGradient\(0, 0, ANCHO, ALTO\)/);
    for (const color of ["#f0c14b", "#7ce0c0", "#7aa8ff", "#e07cf0"]) {
      assert.match(render, new RegExp(color), `falta el color ${color} del borde`);
    }
  });

  it("y el brillo diagonal, con mezcla de pantalla", () => {
    assert.match(render, /ctx\.globalCompositeOperation = "screen"/);
    assert.match(render, /const brillo = ctx\.createLinearGradient/);
  });

  it("dibuja las SEIS estadisticas, no cuatro", () => {
    // Con cuatro se pierde la mitad del jugador, y la barra es lo que hace legible el numero.
    assert.match(render, /playerGameStats\(player, team\)\.slice\(0, 6\)/);
    assert.match(render, /const relleno = ctx\.createLinearGradient/);
  });
});

describe("carta del jugador: se ve bien con y sin recorte de fondo", () => {
  it("dibuja la foto en modo cubrir, sin deformarla", () => {
    // Las fotos viejas del equipo son JPG sin transparencia: el diseno no puede exigir un recorte.
    assert.match(render, /const escala = Math\.max\(ANCHO \/ portrait\.width, ALTO_FOTO \/ portrait\.height\)/);
    assert.match(render, /ctx\.drawImage\(portrait,/);
  });

  it("si no hay foto, cae en las iniciales y no en un hueco", () => {
    assert.match(render, /ctx\.fillText\(getPlayerInitials\(player\), ANCHO \/ 2, ALTO_FOTO \/ 2 \+ 60\)/);
  });
});

describe("puestos del futbol 5", () => {
  it("el pivot tiene su propio codigo, no el generico", () => {
    // El pivot caia en "JUG", que no dice nada y ademas cambia el rasgo de la carta.
    //
    // El traductor de puestos se mudo a `lib/player-position` cuando la placa del gol de la transmision
    // tambien empezo a necesitar el puesto: ahora lo usan la ficha de la app y el vivo, y la traduccion vive
    // en un solo lugar (`render` la importa, ya no la define).
    assert.match(read("lib/player-position.ts"), /if \(position\.includes\("piv"\)\) return "PIV";/);
  });
});
