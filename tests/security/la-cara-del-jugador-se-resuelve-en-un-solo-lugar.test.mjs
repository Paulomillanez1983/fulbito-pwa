import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

function codigo(fuente) {
  return fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/** Todos los .ts/.tsx de las carpetas de codigo, para poder afirmar "en NINGUN otro archivo". */
function archivosDeCodigo(dir, acc = []) {
  for (const entrada of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (entrada.name === "node_modules" || entrada.name.startsWith(".")) continue;
    const rel = `${dir}/${entrada.name}`;
    if (entrada.isDirectory()) archivosDeCodigo(rel, acc);
    else if (/\.tsx?$/.test(entrada.name)) acc.push(rel);
  }
  return acc;
}

/**
 * UNA SOLA DEFINICION POR REGLA, EN TODO EL CODIGO (16/10/2026).
 *
 * POR QUE ESTA PRUEBA. Pregunta del dueño: "necesito que te fijes si estamos usando de forma centralizada,
 * o sea universal, para las cargas de las fotos de los jugadores". La respuesta, medida: el SUBIDO si estaba
 * centralizado (un solo optimizador, un solo subidor, las TRES variantes con las MISMAS medidas para todos
 * los jugadores: photo 640x640, avatar 320x320, card 640x760, verificado contra los archivos reales de
 * Storage). Lo que NO estaba centralizado era el CRITERIO DE MOSTRAR, y habia copias que ya habian
 * divergido:
 *
 *   - `lib/share-card-renderers.ts` tenia una copia IDENTICA de `playerAvatarImage` / `playerCardImage`.
 *   - `components/public-interactive-demo.tsx` tenia una copia INCOMPLETA (se olvidaba de `card_photo_url`,
 *     asi que un jugador con solo la foto de la carta se veia sin cara) y un `getPlayerInitials` distinto
 *     (miraba el apodo; la app mira el nombre), asi que la misma persona salia distinta en el demo.
 *   - Ese mismo archivo tenia una copia del PUESTO sin el Pivot -daba "JUG" donde la app dice "PIV"- y un
 *     OVR con OTRA FORMULA: `61 + min(goles*2,14) + min(puntos,8) + (dorsal % 7) - tarjetas`, contra la
 *     central `67 + puesto + min(goles*4,20) + min(partidos,10) - tarjetas`. El MISMO jugador tenia dos
 *     OVR distintos, y el del demo ademas dependia del DORSAL.
 *
 * El daño de una copia no es que este repetida: es que se puede tocar una y olvidar la otra, y el sintoma
 * aparece en la pantalla, no en los tests. Esta prueba es la que hace que la proxima copia falle aca.
 *
 * QUE MIRA: que cada REGLA este definida en UN solo archivo -el suyo-, en todo `lib`, `components` y `app`.
 */
describe("la cara del jugador se resuelve en un solo lugar", () => {
  const archivos = archivosDeCodigo("lib").concat(archivosDeCodigo("components"), archivosDeCodigo("app"));

  const reglas = [
    ["playerAvatarImage", "lib/player-media.ts", "de donde sale la cara de un jugador"],
    ["playerCardImage", "lib/player-media.ts", "de donde sale la foto de la carta"],
    ["getPlayerInitials", "lib/player-media.ts", "las iniciales cuando no hay cara"],
    ["playerPositionCode", "lib/player-position.ts", "la traduccion del puesto a tres letras"],
    ["getPlayerRating", "lib/player-card-data.ts", "el OVR de la carta"],
    ["playerGameStats", "lib/player-card-data.ts", "las barras de la carta"],
    ["playerTraitTitle", "lib/player-card-data.ts", "el rasgo de la carta"]
  ];

  for (const [regla, canonico, queEs] of reglas) {
    it(`\`${regla}\` (${queEs}) esta definida en un solo archivo`, () => {
      const definiciones = archivos.filter(
        (archivo) => new RegExp(`function ${regla}\\(`).test(codigo(read(archivo)))
      );
      assert.deepEqual(
        definiciones,
        [canonico],
        `\`${regla}\` tiene ${definiciones.length} definiciones: ${definiciones.join(", ")}. Una copia puede ` +
          `divergir y el sintoma aparece en la pantalla: la MISMA persona vista distinto en dos lugares`
      );
    });
  }

  it("los que la usan la IMPORTAN, no la reescriben", () => {
    const carta = codigo(read("lib/share-card-renderers.ts"));
    assert.match(
      carta,
      /import \{ getPlayerInitials, playerAvatarImage, playerCardImage \} from "@\/lib\/player-media";/,
      "la carta para compartir volvio a tener su propia copia del criterio de la foto, o de las iniciales"
    );

    const demo = codigo(read("components/public-interactive-demo.tsx"));
    assert.match(demo, /import \{ getPlayerInitials, playerAvatarImage \} from "@\/lib\/player-media";/);
    assert.match(demo, /import \{ getPlayerRating, playerGameStats \} from "@\/lib\/player-card-data";/);
    assert.match(demo, /import \{ playerPositionCode \} from "@\/lib\/player-position";/);
  });

  it("al perfil de la cuenta va la CARA, no la foto entera", () => {
    const acciones = codigo(read("components/arena-actions.tsx"));
    assert.match(
      acciones,
      /const caraParaElPerfil = photoSet\?\.avatarUrl \|\| photoSet\?\.photoUrl \|\| "";/,
      "el perfil dejo de recibir el recorte de fondo: `avatar_url` significa 'la cara' y `playerAvatarImage` " +
        "la prefiere por eso, asi que escribir la foto entera ahi guarda un dato con el nombre de otro"
    );
    assert.doesNotMatch(
      acciones,
      /avatar_url: photoSet\?\.photoUrl/,
      "volvio a escribirse la foto entera en `avatar_url`: un cuerpo entero dentro de un circulo de 40 px"
    );
  });
});
