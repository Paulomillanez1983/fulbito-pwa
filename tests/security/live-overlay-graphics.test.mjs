import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import sharp from "sharp";

import {
  overlayBumperDurationMs,
  overlayBumperFirstDelayMs,
  overlayBumperIntervalMs,
  overlayIsLive,
  overlayPollMs,
  overlayScore,
  overlayStatusLabel,
  overlayTeamBadge,
  overlayTeamInitials
} from "../../lib/live-overlay.ts";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

/** Alfa de un PNG, pixel por pixel, para poder mirar esquinas y bordes de verdad. */
async function alfaDelPng(path) {
  const { data, info } = await sharp(join(root, path)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return {
    ancho: info.width,
    alto: info.height,
    alfa: (x, y) => data[(y * info.width + x) * info.channels + 3]
  };
}

describe("grafica de transmision de Fulbito TV", () => {
  it("el fondo de la grafica es transparente, nivel por nivel", () => {
    // Imperioso: en OBS la grafica va encima del video. Si queda un fondo opaco en `html`, en `body`
    // o en el contenedor, OBS tapa la cancha y la grafica no sirve.
    const css = read("app/overlay/[id]/overlay.css");
    assert.match(css, /html:has\(\.overlay-board-page\)/);
    assert.match(css, /body:has\(\.overlay-board-page\)/);
    assert.match(css, /background: transparent !important/);
    // El fondo oscuro de la app tambien viene por `body::before`/`::after`: se apagan aca.
    assert.match(css, /body:has\(\.overlay-board-page\)::before[\s\S]*?content: none !important/);
    assert.match(css, /\.overlay-board-page \{[\s\S]*?background: transparent;/);
    // Y nada de la grafica se come los clics: OBS compone sobre el video.
    assert.match(css, /\.overlay-board-page \{[\s\S]*?pointer-events: none;/);
  });

  it("el bumper de marca entra cada 5 minutos, se queda un segundo largo y se va", () => {
    assert.equal(overlayBumperIntervalMs, 5 * 60 * 1000);
    assert.ok(overlayBumperDurationMs >= 1500, `el bumper tiene que quedarse un segundo largo (hoy ${overlayBumperDurationMs}ms)`);
    assert.ok(overlayBumperDurationMs <= 2500, "el bumper no puede quedarse tanto como para molestar");
    assert.ok(overlayBumperFirstDelayMs > 0 && overlayBumperFirstDelayMs < overlayBumperIntervalMs);

    const board = read("components/live-overlay-board.tsx");
    // La marca son los activos que la app ya tiene: no se agregan imagenes nuevas ni mas peso.
    assert.match(board, /\/assets\/fulbito-2026-official-ball\.webp/);
    assert.match(board, /\/assets\/logo-fulbito-transparente\.png/);
    assert.match(board, /className="overlay-bumper"/);
    assert.match(board, /setInterval\(runBumper, overlayBumperIntervalMs\)/);
    assert.match(board, /setTimeout\(\(\) => setShowBumper\(false\), overlayBumperDurationMs\)/);
    assert.match(board, /animationDuration: `\$\{overlayBumperDurationMs\}ms`/);

    const css = read("app/overlay/[id]/overlay.css");
    assert.match(css, /@keyframes overlay-bumper-life/);
    assert.match(css, /\.overlay-bumper \{[\s\S]*?pointer-events: none;/);
    // La animacion termina en opacidad 0: aunque un temporizador se atrase, la marca se va sola.
    assert.match(css, /@keyframes overlay-bumper-life \{[\s\S]*?100% \{ opacity: 0; \}/);
  });

  it("la grafica se refresca sola cada pocos segundos", () => {
    assert.ok(overlayPollMs >= 10000 && overlayPollMs <= 15000, `el refresco tiene que caer entre 10 y 15 segundos (hoy ${overlayPollMs}ms)`);
    const board = read("components/live-overlay-board.tsx");
    assert.match(board, /window\.setInterval/);
    assert.match(board, /overlayPollMs/);
    assert.match(board, /cache: "no-store"/);

    // El estado lo entrega un endpoint publico (el navegador de OBS no tiene sesion) que solo lee.
    const route = read("app/api/live/overlay/[id]/route.ts");
    assert.match(route, /export async function GET/);
    assert.match(route, /loadLiveOverlaySnapshot/);
    assert.match(route, /Cache-Control": "no-store"/);
    assert.doesNotMatch(route, /auth\.getUser/);
    assert.doesNotMatch(route, /\.update\(|\.insert\(|\.delete\(/);

    const page = read("app/overlay/[id]/page.tsx");
    assert.match(page, /apiPath=\{`\/api\/live\/overlay\/\$\{snapshot\.matchId\}`\}/);
    assert.match(page, /export const dynamic = "force-dynamic"/);
    // La pantalla es publica: sin sesion, sin redireccion a login y fuera de los buscadores.
    assert.doesNotMatch(page, /redirect\(/);
    assert.doesNotMatch(page, /auth\.getUser/);
    assert.match(page, /robots: \{/);
    assert.match(page, /index: false/);
  });

  it("el cartel es traslucido y lleva solo los dos equipos y el resultado", () => {
    const board = read("components/live-overlay-board.tsx");
    assert.match(board, /overlay-board__teams/);
    assert.match(board, /snapshot\.home\.name/);
    assert.match(board, /snapshot\.away\.name/);
    // El resultado va en el medio y es el numero mas grande del cartel.
    assert.match(board, /overlay-board__score/);
    assert.match(board, /\{snapshot\.home\.score\}/);
    assert.match(board, /\{snapshot\.away\.score\}/);
    // Nada mas que eso: ni barra de marca ni renglon de estado/torneo dentro del cartel.
    assert.doesNotMatch(board, /overlay-board__brand/);
    assert.doesNotMatch(board, /overlay-board__meta/);

    const css = read("app/overlay/[id]/overlay.css");
    assert.match(css, /\.overlay-board__score \{[\s\S]*?font-size: clamp\(2\.1rem, 3\.6vw, 3\.2rem\)/);
    assert.doesNotMatch(css, /\.overlay-board__meta/);
    assert.doesNotMatch(css, /\.overlay-board__brand/);

    // La grafica vive abajo a la izquierda, como la de una transmision de TV.
    assert.match(css, /\.overlay-board \{[\s\S]*?bottom: 44px;/);

    // Y el fondo es traslucido de verdad: alfa bajo y vidrio esmerilado, no un color solido.
    const fondo = css.match(/\.overlay-board \{[\s\S]*?background: linear-gradient\(180deg, ([^;]+)\);/)?.[1] ?? "";
    assert.match(fondo, /rgba\(6, 10, 18, \.5\)/);
    assert.match(fondo, /rgba\(3, 6, 12, \.64\)/);
    assert.match(css, /\.overlay-board \{[\s\S]*?backdrop-filter: blur\(3px\)/);
  });

  it("la pantalla del que transmite da la direccion de la grafica y los pasos de OBS", () => {
    const panel = read("components/live-stream-panel.tsx");
    assert.match(panel, /\/overlay\/\$\{matchId\}/);
    assert.match(panel, /Copiar la gráfica/);
    assert.match(panel, /Fuentes → Navegador \(Browser\)/);
    assert.match(panel, /Ancho 1920 por alto 1080/);
    assert.match(panel, /fondo transparente/);

    // El id del partido baja desde las dos pantallas que pueden salir al aire.
    assert.match(read("components/arena-experience.tsx"), /eventId=\{liveEvent\.id\}\r?\n\s*matchId=\{match\.id\}/);
    assert.match(read("components/friendly-match-detail.tsx"), /eventId=\{officialLiveId\}\r?\n\s*matchId=\{match\.id\}/);
  });

  it("recomienda una app de transmision que no se corte a la mitad del partido", () => {
    // La version gratuita de Larix corta a los 60 minutos (30 limpios + 30 con aviso encima) y
    // deja marca de agua, segun el propio fabricante. Un partido dura mas que eso, asi que la app
    // recomienda Streamlabs (gratis, a un destino, con destino RTMP propio) y deja Larix como
    // alternativa. La pantalla tambien tiene que poder abrirse en la app elegida.
    const panel = read("components/live-stream-panel.tsx");
    assert.match(panel, /play\.google\.com\/store\/apps\/details\?id=com\.streamlabs/);
    assert.match(panel, /sin límite de tiempo/);
    assert.match(panel, /destino RTMP/);
  });

  it("el marcador de la grafica nunca muestra un numero raro", () => {
    assert.equal(overlayScore(null), 0);
    assert.equal(overlayScore(undefined), 0);
    assert.equal(overlayScore(-3), 0);
    assert.equal(overlayScore(2.9), 2);
    assert.equal(overlayScore("3"), 3);
    assert.equal(overlayStatusLabel("live"), "EN VIVO");
    assert.equal(overlayStatusLabel("result_pending"), "EN JUEGO");
    assert.equal(overlayStatusLabel("final"), "FINAL");
    assert.equal(overlayStatusLabel("cancelled"), "SUSPENDIDO");
    assert.equal(overlayStatusLabel("scheduled"), "PROXIMO");
    assert.equal(overlayStatusLabel(null), "PARTIDO");
    assert.equal(overlayIsLive("live"), true);
    assert.equal(overlayIsLive("result_pending"), true);
    assert.equal(overlayIsLive("final"), false);
    assert.equal(overlayIsLive(null), false);
  });

  it("el logo del canal tiene transparencia real: canal alfa y esquinas vacias", async () => {
    const ruta = "public/assets/logo-fulbito-transparente.png";
    assert.ok(existsSync(join(root, ruta)), `falta ${ruta}: corré node scripts/generate-watermark-logo.mjs`);

    // Primero el formato, sin depender de ninguna libreria: el byte 25 del IHDR es el tipo de color
    // y el 6 significa RGBA (color real + canal alfa). Un PNG sin alfa aca seria un 2 y la marca de
    // agua taparia el video con su cuadrado de fondo.
    const crudo = readFileSync(join(root, ruta));
    assert.equal(crudo.readUInt32BE(16), 256, "el logo tiene que salir en 256x256");
    assert.equal(crudo.readUInt32BE(20), 256, "el logo tiene que salir en 256x256");
    assert.equal(crudo[25], 6, "el PNG del logo tiene que ser RGBA (con canal alfa)");
    assert.ok(crudo.length < 1024 * 1024, `el logo no puede pasar de 1 MB (hoy ${crudo.length} bytes)`);
    assert.equal((await sharp(join(root, ruta)).metadata()).hasAlpha, true);

    // Y ahora los pixeles: las cuatro esquinas tienen que estar transparentes de verdad.
    const { ancho, alto, alfa } = await alfaDelPng(ruta);
    assert.equal(alfa(0, 0), 0);
    assert.equal(alfa(ancho - 1, 0), 0);
    assert.equal(alfa(0, alto - 1), 0);
    assert.equal(alfa(ancho - 1, alto - 1), 0);

    const caja = 16;
    let opacosEnLasEsquinas = 0;
    for (let y = 0; y < caja; y += 1) {
      for (let x = 0; x < caja; x += 1) {
        if (alfa(x, y) > 8) opacosEnLasEsquinas += 1;
        if (alfa(ancho - 1 - x, y) > 8) opacosEnLasEsquinas += 1;
        if (alfa(x, alto - 1 - y) > 8) opacosEnLasEsquinas += 1;
        if (alfa(ancho - 1 - x, alto - 1 - y) > 8) opacosEnLasEsquinas += 1;
      }
    }
    assert.equal(opacosEnLasEsquinas, 0, `no puede quedar fondo del cuadrado en las esquinas (${opacosEnLasEsquinas} pixeles opacos)`);
    // El centro si tiene que estar opaco: si no, se recorto de mas y no quedo el escudo.
    assert.equal(alfa(ancho >> 1, alto >> 1), 255);
  });

  it("el script que genera el logo transparente queda en scripts/ para poder regenerarlo", () => {
    const script = read("scripts/generate-watermark-logo.mjs");
    assert.match(script, /public\/assets\/icon-512\.png/);
    assert.match(script, /logo-fulbito-transparente\.png/);
    assert.match(script, /import sharp from "sharp"/);
    // Sin librerias nuevas: se genera con lo que ya usa el repo.
    assert.doesNotMatch(script, /from "(?!sharp|node:)[^"]+"/);

    // El bumper de marca ahora usa el logo transparente (no el cuadrado con fondo oscuro).
    assert.match(read("components/live-overlay-board.tsx"), /overlay-bumper__mark" src="\/assets\/logo-fulbito-transparente\.png"/);
  });

  it("cada equipo muestra su escudo, y si no tiene van la sigla o las iniciales", () => {
    // El criterio es el que ya usa la app en `TeamCrest` (`teamBadgeImage`): icono, escudo y card.
    assert.equal(overlayTeamBadge({ badge_icon_url: "icono", badge_url: "escudo", badge_card_url: "carta" }), "icono");
    assert.equal(overlayTeamBadge({ badge_icon_url: "  ", badge_url: "escudo", badge_card_url: "carta" }), "escudo");
    assert.equal(overlayTeamBadge({ badge_icon_url: null, badge_url: null, badge_card_url: "carta" }), "carta");
    assert.equal(overlayTeamBadge(undefined), "");
    assert.equal(overlayTeamBadge(null), "");

    // Sin escudo se usa la sigla del equipo; sin sigla, las iniciales del nombre (regla de storeInitials).
    assert.equal(overlayTeamInitials("Los Pibes", "LP"), "LP");
    assert.equal(overlayTeamInitials("Los Pibes del Barrio"), "LP");
    assert.equal(overlayTeamInitials("Barcelona"), "BA");
    assert.equal(overlayTeamInitials("", ""), "FC");

    const lib = read("lib/live-overlay.ts");
    assert.match(lib, /export function overlayTeamBadge/);
    assert.match(lib, /export function overlayTeamInitials/);
    // El escudo viaja en el estado que leen la pantalla y el endpoint: van los tres campos.
    assert.match(lib, /select\("id,name,short_name,primary_color,badge_url,badge_icon_url,badge_card_url"\)/);

    const board = read("components/live-overlay-board.tsx");
    assert.match(board, /overlay-board__crest/);
    assert.match(board, /<TeamCrest team=\{snapshot\.home\} \/>/);
    assert.match(board, /<TeamCrest team=\{snapshot\.away\} \/>/);
    assert.match(board, /team\.badgeUrl \? <img alt="" src=\{team\.badgeUrl\} \/> : <b>\{team\.initials\}<\/b>/);
  });

  it("el resultado es el numero mas grande del cartel y no lo corta el video", () => {
    const css = read("app/overlay/[id]/overlay.css");
    // El resultado se agranda con una regla propia (la base sigue siendo la misma de siempre).
    assert.match(css, /\.overlay-board__teams \.overlay-board__score \{[\s\S]*?font-size: clamp\(2\.6rem, 4\.4vw, 4rem\)/);
    // El marcador tiene su propia placa clara con un punto de transparencia: se lee sobre la cancha.
    assert.match(css, /\.overlay-board__score \{[\s\S]*?background: linear-gradient\(160deg, rgba\(255, 244, 214, \.92\), rgba\(214, 164, 58, \.88\)\)/);
  });

  it("el nombre largo no se parte en dos renglones: se achica la letra", () => {
    const board = read("components/live-overlay-board.tsx");
    // El achique lo calcula el componente (el nombre mas largo manda) y viaja como variable CSS.
    assert.match(board, /function teamNameFactor\(\.\.\.labels: string\[\]\)/);
    assert.match(board, /const nameFactor = teamNameFactor\(homeLabel, awayLabel\);/);
    assert.match(board, /"--team-name-factor": nameFactor/);

    const css = read("app/overlay/[id]/overlay.css");
    assert.match(css, /\.overlay-board__team \{[\s\S]*?font-size: calc\(clamp\(1rem, 1\.5vw, 1\.32rem\) \* var\(--team-name-factor, 1\)\)/);
    // Y ya no se corta el nombre al medio (era lo que lo partia en dos o tres lineas).
    const equipo = css.match(/\.overlay-board__team \{[\s\S]*?\n\}/)?.[0] ?? "";
    assert.doesNotMatch(equipo, /overflow-wrap: anywhere/);
    assert.doesNotMatch(css.match(/\.overlay-board__name \{[\s\S]*?\n\}/)?.[0] ?? "", /overflow-wrap: anywhere/);
  });

  it("la pelota del canal gira sin parar en el margen derecho, sin logo y sin tapar el marcador", () => {
    const board = read("components/live-overlay-board.tsx");
    assert.match(board, /className="overlay-channel-bug"/);
    assert.match(board, /overlay-channel-bug__ball" src="\/assets\/fulbito-2026-official-ball\.webp"/);
    // El logo con el escudo se saco del margen: ahi queda solo la pelota.
    assert.doesNotMatch(board, /overlay-channel-bug__logo/);
    assert.doesNotMatch(board, /logo-fulbito-transparente\.png" \/>\s*<img/);

    // Nunca se va: el bloque de la pelota no esta dentro del condicional del bumper.
    assert.ok(board.split("showBumper ?")[0].includes("overlay-channel-bug"), "la pelota no puede depender del bumper");

    const css = read("app/overlay/[id]/overlay.css");
    // Giro continuo y parejo: lineal, infinito y de vuelta completa (arranca y termina igual, sin saltos).
    assert.match(css, /\.overlay-channel-bug__ball \{[\s\S]*?animation: overlay-channel-ball-spin 6s linear infinite;/);
    const giro = css.match(/@keyframes overlay-channel-ball-spin \{[\s\S]*?\n\}/)?.[0] ?? "";
    assert.match(giro, /rotate\(0deg\)/);
    assert.match(giro, /rotate\(360deg\)/);
    // Sin opacidad en la animacion: la pelota esta siempre visible, no aparece y desaparece.
    assert.doesNotMatch(giro, /opacity/);

    // Arriba a la derecha y chica: el cartel vive abajo a la izquierda, asi que no lo tapa.
    assert.match(css, /\.overlay-channel-bug \{[\s\S]*?top: 34px;[\s\S]*?right: 34px;[\s\S]*?pointer-events: none;/);
    assert.match(css, /\.overlay-channel-bug__ball \{[\s\S]*?width: 54px;[\s\S]*?height: 54px;/);
    // Sin regla para el logo: si vuelve el archivo, vuelve la marca de agua al margen.
    assert.doesNotMatch(css, /\.overlay-channel-bug__logo/);
  });
});
