import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import sharp from "sharp";

import {
  overlayAperturaCadaMaxMs,
  overlayAperturaCadaMinMs,
  overlayAperturaDuraMaxMs,
  overlayAperturaDuraMinMs,
  overlayAperturaFactor,
  overlayAperturaPlan,
  overlayAperturaPrimeraMs,
  overlayBumperDurationMs,
  overlayBumperFirstDelayMs,
  overlayBumperIntervalMs,
  overlayGolDurationMs,
  overlayIsLive,
  overlayJugadorPorNumero,
  overlayPollMs,
  overlayRelojInicial,
  overlayRelojLectura,
  overlayRelojMedio,
  overlayRelojTexto,
  overlayScore,
  overlayStatusLabel,
  overlayTeamBadge,
  overlayTeamInitials
} from "../../lib/live-overlay.ts";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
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

    // El id del partido baja desde las pantallas que pueden salir al aire por este camino.
    //
    // Antes eran DOS: el torneo y el amistoso. El amistoso ya no: su ficha transmite desde el telefono
    // (entra al puente por `/api/live/puente/whip`), asi que no abre este panel ni muestra su direccion ni
    // su clave. El panel y la ruta del servidor quedan enteros para el camino de una computadora.
    assert.match(read("components/arena-experience.tsx"), /eventId=\{liveEvent\.id\}\r?\n\s*matchId=\{match\.id\}/);
    assert.doesNotMatch(read("components/friendly-match-detail.tsx"), /LiveStreamPanel/);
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

/*
 * LA GRAFICA QUE VA DENTRO DE LA TRANSMISION DEL TELEFONO.
 *
 * Es la otra grafica: no la pantalla que se pega en OBS, sino lo que el telefono dibuja DENTRO del video
 * que sale al canal. Tres pedidos del dueno del canal, que son los tres bloques de abajo:
 * 1. los clubes solo arriba a la izquierda, chicos (escudos y resultado), y que cada tanto se abran para
 *    mostrar los nombres;
 * 2. cuando entra el bumper de Fulbito TV, no queda ningun otro cartel en pantalla;
 * 3. al marcar un gol se puede poner el numero del jugador, y su nombre sale en un banner.
 */
describe("la grafica del partido en la pantalla del telefono", () => {
  const componente = read("components/phone-broadcast.tsx");

  it("el cartel de los clubes vive arriba a la izquierda", () => {
    const cartel = componente.slice(
      componente.indexOf("function dibujarCartel("),
      componente.indexOf("function dibujarBumper(")
    );
    assert.ok(cartel.length > 0, "no se encontro el cartel del partido");
    /*
      Arriba a la izquierda: el margen de arriba no cambia y no hay ninguna cuenta que lo baje al pie. El de
      la izquierda ahora deja lugar al cuadradito de EN VIVO, que va adelante y adentro de la zona segura
      (ver el caso del televisor, mas abajo).
    */
    assert.match(cartel, /\/\/ Arriba a la izquierda: es el margen que pidio el canal\./);
    assert.match(cartel, /const x = margen \+ bloqueAncho \+ huecoBloque;/);
    assert.match(cartel, /const y = margen;/);
    assert.doesNotMatch(cartel, /alto - cajaAlto - margen/);
  });

  it("el cartel usa la zona segura de las transmisiones y se lee sobre cualquier imagen", () => {
    const cartel = componente.slice(
      componente.indexOf("function dibujarCartel("),
      componente.indexOf("function dibujarBumper(")
    );
    /*
      LA ZONA SEGURA (lo que hacen las cadenas de verdad).
 
      La convencion de television es 5% de margen para lo que se ve (action safe) y 10% para el texto
      (title safe): los televisores recortan los bordes y ademas el reproductor de YouTube y el de Kick
      dibujan sus controles encima. Con 3% el cartel quedaba fuera de esa zona.
    */
    assert.match(cartel, /const margen = Math\.round\(ancho \* 0\.05\);/);
    // La sombra es lo que hace que la placa se lea sobre un paredon blanco o una cancha clara.
    assert.match(cartel, /lienzo\.shadowColor = "rgba\(0, 0, 0, \.45\)";/);
    assert.match(cartel, /lienzo\.shadowBlur = Math\.round\(cajaAlto \* 0\.22\);/);
    /*
      LA PASTILLA DE EN VIVO, AL LADO DEL CARTEL.

      Lo pidio el canal: aprovechar el margen que queda libre al lado del cartel con un cartelito estilo
      Apple que diga que el partido esta en vivo. Es una capsula oscura con el punto rojo adelante (y
      dorado si el partido todavia no arranco), del alto del 62% del cartel, asi se lee como parte del
      mismo bloque. Y dice de que es el vivo: "EN VIVO" solo no alcanzaba.
    */
    assert.match(cartel, /const esTorneo = partido\.kind === "tournament";/);
    assert.match(cartel, /const etiqueta = partido\.live\b/);
    assert.match(cartel, /const pastillaX = bordeDerecho \+ Math\.round\(cajaAlto \* 0\.22\);/);
    assert.match(cartel, /const altoPastilla = Math\.round\(cajaAlto \* 0\.62\);/);
    assert.match(cartel, /lienzo\.roundRect\(pastillaX, pastillaY, anchoPastilla, altoPastilla, altoPastilla \/ 2\);/);
    assert.match(cartel, /lienzo\.fillStyle = partido\.live \? "#ff4152" : "#f1c75b";\s*\n\s*lienzo\.fill\(\);/);

    /*
      EL CUADRADITO DE EN VIVO, ADENTRO DE LA ZONA SEGURA (NO PEGADO AL BORDE).

      Historia completa, porque aca me equivoque dos veces. El primer intento puso la pastilla a la DERECHA
      del cartel y el canal lo corrigio: el espacio libre a aprovechar era el del margen IZQUIERDO. Se hizo
      asi, con el cuadradito pegado al borde del cuadro... y al verlo en un TELEVISOR el canal reporto que se
      veia cortado y corrido hacia la izquierda.

      La causa es del televisor, no de la placa: los televisores recortan los primeros centimetros del cuadro
      -el "overscan", del 3 al 5 por ciento segun el aparato-, asi que lo que toca el borde no se ve. El
      reproductor tambien recorta cuando alguien mira en pantalla completa.

      Ahora el cuadradito arranca en el margen de la zona segura (el mismo 5% que el cartel), tapa el mismo
      color segun el estado -rojo en vivo, dorado si no- y el cartel corre a su lado. Nada de lo que sale al
      aire toca los bordes: se ve entero en un telefono, en una computadora y en un televisor.
    */
    assert.match(cartel, /const colorBloque = vivo \? "#ff4152" : "#f1c75b";/);
    assert.match(cartel, /const bloqueAncho = margen;/);
    assert.match(cartel, /const huecoBloque = Math\.round\(cajaAlto \* 0\.16\);/);
    // Adentro de la zona segura: el `margen` como borde izquierdo, no el 0 del borde del cuadro.
    assert.match(cartel, /lienzo\.roundRect\(margen, y, bloqueAncho, bloqueAlto, Math\.round\(bloqueAlto \* 0\.16\)\);/);
    assert.doesNotMatch(cartel, /lienzo\.roundRect\(0, y, bloqueAncho, bloqueAlto, 0\);/);
    assert.match(cartel, /lienzo\.fillStyle = colorBloque;/);
    assert.match(cartel, /lienzo\.fillText\("EN", margen \+ bloqueAncho \/ 2, y \+ bloqueAlto \* 0\.35\);/);
    assert.match(cartel, /lienzo\.fillText\(vivo \? "VIVO" : "PAUSA", margen \+ bloqueAncho \/ 2, y \+ bloqueAlto \* 0\.68\);/);
    /*
      Y QUE DIGA "EN VIVO" SALE DE LA PANTALLA QUE TRANSMITE, NO DEL ESTADO GUARDADO.
 
      Es el defecto que reportó el canal: con el partido al aire y el reloj corriendo, el cuadradito decía
      "EN PAUSA". El estado guardado del partido todavía no había pasado a "en juego", y el cartel le creía a
      ese dato en vez de a la pantalla, que es la única que sabe si el vivo está saliendo.
    */
    assert.match(cartel, /const vivo = enVivo \|\| partido\.live;/);
    assert.match(cartel, /enVivo = false\s*\n\s*\) \{/);
    // La letra se achica si el margen es angosto (en un telefono parado el margen es mas chico que el alto).
    assert.match(cartel, /const letraBloque = Math\.round\(Math\.min\(cajaAlto \* 0\.26, bloqueAncho \* 0\.4\)\);/);
    // Y la pastilla con "AMISTOSO EN VIVO" entra SOLO cuando el cartel se abre, como lo dejo el canal.
    assert.ok(
      cartel.indexOf("if (t > 0.01) {") < cartel.indexOf("const pastillaX"),
      "la pastilla tiene que entrar con el cartel abierto, no estar siempre"
    );
    assert.match(cartel, /const competencia = \[partido\.competition, partido\.stage\]/);
    // Y el subrayado del color del club, del ancho justo del nombre: el club se reconoce sin leerlo.
    assert.match(componente, /function subrayar\(/);
    assert.match(cartel, /subrayar\(lienzo, xDer, centroNombreY, dibujadoDer, alineacionDer, partido\.away\.color, fuenteDer\);/);
  });

  it("los dos nombres van con la misma letra, y el rotulo dice de que es el vivo", () => {
    const cartel = componente.slice(
      componente.indexOf("function dibujarCartel("),
      componente.indexOf("function dibujarBumper(")
    );

    /*
      LA MISMA LETRA PARA LOS DOS NOMBRES.
 
      Lo pidio el canal con un caso concreto: un equipo con el nombre largo y el otro con el corto. Antes
      cada nombre se achicaba por su cuenta, asi que el largo quedaba chico y el corto grande, y el cartel
      se veia desprolijo. Ahora se saca la letra que necesita el nombre MAS largo y esa misma se usa para
      los dos: achican los dos igual y quedan simetricos.
    */
    assert.match(cartel, /const fuenteNombres = Math\.min\(tamanoDe\(nombreIzq\), tamanoDe\(nombreDer\)\);/);
    assert.match(cartel, /const fuenteIzq = fuenteNombres;/);
    assert.match(cartel, /const fuenteDer = fuenteNombres;/);
    // Y ninguno de los dos puede volver a calcular su tamaño por su cuenta.
    assert.doesNotMatch(cartel, /const fuenteIzq = tamanoDe\(/);
    assert.doesNotMatch(cartel, /const fuenteDer = tamanoDe\(/);

    /*
      EL ROTULO DICE DE QUE ES EL VIVO.
 
      "EN VIVO" a secas no dice nada: tiene que decir si es un amistoso o un torneo. Y como el rotulo ya
      lo dice, la competencia no lo repite: antes salia "EN VIVO · AMISTOSO", que es lo mismo dos veces.
      La competencia queda solo para lo que aporta (el nombre del torneo, la fecha, el grupo).
    */
    assert.match(cartel, /const etiqueta = partido\.live/);
    assert.match(cartel, /"TORNEO EN VIVO"/);
    assert.match(cartel, /"AMISTOSO EN VIVO"/);
    assert.match(cartel, /\.filter\(\(texto\) => texto\.length > 0 && texto !== "AMISTOSO" && texto !== "TORNEO"\)/);
    // Y abajo del cartel queda solo la competencia (el estado ya lo dice la pastilla de al lado).
    assert.match(cartel, /if \(competencia\) \{\s*\n\s*const letra = Math\.round\(cajaAlto \* 0\.2\);/);
  });

  it("el cartel tiene dos tamaños y la apertura mueve el ancho y los nombres a la vez", () => {
    const cartel = componente.slice(
      componente.indexOf("function dibujarCartel("),
      componente.indexOf("function dibujarBumper(")
    );
    // El chico es del tamaño justo (escudo y resultado); el abierto es el que ya estaba aprobado, y se
    // recorta a lo que entra en la pantalla. Lo que se interpola entre los dos es el ancho de la caja.
    assert.match(cartel, /const columnaChica = radio \* 2 \+ cajaAlto \* 0\.12;/);
    /*
      MAS CHICO, COMO PIDIO EL CANAL.
 
      Quien miraba el vivo vio que el cartel -sobre todo abierto- le comia video. Bajaron parejo las dos
      cosas: la altura de la caja (de 0.15 a 0.125 del lado corto del cuadro) y el ancho maximo de la caja
      abierta (de 0.72 del ancho y 760 a 0.62 y 640).
    */
    assert.match(cartel, /const cajaAbierta = Math\.max\(cajaChica, Math\.min\(ancho \* \(vertical \? 0\.86 : 0\.62\), 640\)\);/);
    /*
      MAS FINO TODAVIA.
 
      El canal lo pidio dos veces: primero mas chico y despues -despues de verlo en el vivo- mas FINO,
      porque se veia "tosco, muy grande". La referencia es la de las transmisiones de verdad: el cartel de
      un partido oficial ocupa entre el 7% y el 10% del alto del cuadro (unos 80 a 110 pixeles en 1080p).
      Con 0.09 del lado corto queda en 65 pixeles en nuestro cuadro de 720p, que equivalen a 97 en 1080p:
      adentro de esa medida, y bastante mas fino que los 90 (135 equivalentes) que tenia.
    */
    assert.match(cartel, /Math\.min\(ancho, alto\) \* \(vertical \? 0\.11 : 0\.09\)/);
    assert.match(cartel, /const cajaAncho = Math\.round\(cajaChica \+ \(cajaAbierta - cajaChica\) \* t\);/);
    // Los nombres entran y salen con la misma apertura: no aparecen de golpe.
    assert.match(cartel, /if \(t > 0\.01\) \{[\s\S]*?lienzo\.globalAlpha = t;/);
    // Se le pasa la apertura desde el dibujado, que es quien sabe cuanto esta abierto ahora.
    assert.match(componente, /overlayAperturaFactor\(desde, aperturaRef\.current\)/);
  });

  it("se abre cada 5 o 7 minutos por 15 o 17 segundos, y la primera vez no hace esperar", () => {
    assert.equal(overlayAperturaCadaMinMs, 5 * 60 * 1000);
    assert.equal(overlayAperturaCadaMaxMs, 7 * 60 * 1000);
    assert.equal(overlayAperturaDuraMinMs, 15 * 1000);
    assert.equal(overlayAperturaDuraMaxMs, 17 * 1000);

    // Con el azar en los extremos cae justo en los limites del pedido, y en el medio queda adentro.
    assert.deepEqual(overlayAperturaPlan(() => 0), {
      cadaMs: overlayAperturaCadaMinMs,
      duraMs: overlayAperturaDuraMinMs
    });
    assert.deepEqual(overlayAperturaPlan(() => 1), {
      cadaMs: overlayAperturaCadaMaxMs,
      duraMs: overlayAperturaDuraMaxMs
    });
    const medio = overlayAperturaPlan(() => 0.5);
    assert.ok(medio.cadaMs > overlayAperturaCadaMinMs && medio.cadaMs < overlayAperturaCadaMaxMs);
    assert.ok(medio.duraMs > overlayAperturaDuraMinMs && medio.duraMs < overlayAperturaDuraMaxMs);

    // La primera apertura llega a los pocos segundos: el que transmite ve que funciona sin esperar cinco
    // minutos mirando la pantalla.
    //
    // Ya NO existe la "apertura por gol": se saco para que en pantalla no queden dos placas encimadas, el
    // cartel del equipo y el banner del jugador. Ver la prueba del cartel que no se abre con el gol.
    assert.ok(overlayAperturaPrimeraMs > 0 && overlayAperturaPrimeraMs < overlayAperturaCadaMinMs);
  });

  it("la apertura entra y sale con rampa, y fuera de su rato el cartel esta cerrado", () => {
    const apertura = { inicio: 1000, duracion: 16000 };
    // Antes y al empezar: cerrado. Con `null` tambien: nunca quedo abierto de una transmision anterior.
    assert.equal(overlayAperturaFactor(0, apertura), 0);
    assert.equal(overlayAperturaFactor(1000, apertura), 0);
    assert.equal(overlayAperturaFactor(1000, null), 0);
    assert.equal(overlayAperturaFactor(1000, undefined), 0);
    // En el medio: abierto del todo.
    assert.equal(overlayAperturaFactor(9000, apertura), 1);
    assert.equal(overlayAperturaFactor(1700, apertura), 1);
    // Y en la salida vuelve a bajar, sin cortarse de golpe.
    const saliendo = overlayAperturaFactor(16500, apertura);
    assert.ok(saliendo > 0 && saliendo < 1, `en la salida tiene que estar bajando (hoy ${saliendo})`);
    // Despues de su rato: cerrado, aunque el dibujado siga corriendo.
    assert.equal(overlayAperturaFactor(17000, apertura), 0);
    assert.equal(overlayAperturaFactor(60000, apertura), 0);
  });

  it("cuando entra el bumper de Fulbito TV no queda ningun otro cartel en pantalla", () => {
    const dibujado = componente.slice(
      componente.indexOf("const conBumper ="),
      componente.indexOf("relojRef.current = window.requestAnimationFrame(dibujar);")
    );
    assert.ok(dibujado.length > 0, "no se encontro el dibujado del cuadro");

    // Todo lo que se superpone al video vive del lado de "no hay bumper"...
    const sinBumper = dibujado.slice(dibujado.indexOf("if (!conBumper) {"), dibujado.indexOf("} else if (logo) {"));
    assert.match(sinBumper, /dibujarCartel\(/);
    assert.match(sinBumper, /dibujarLogoGirando\(/);
    assert.match(sinBumper, /dibujarAuspiciante\(/);
    assert.match(sinBumper, /dibujarGolTarjeta\(/);
    // ...y el bumper NO: si estuviera de los dos lados, se dibujaria dos veces.
    assert.doesNotMatch(sinBumper, /dibujarBumper\(/);

    // Y del otro lado esta solo el bumper: es el unico momento en que la pantalla queda limpia.
    const conBumper = dibujado.slice(dibujado.indexOf("} else if (logo) {"));
    assert.match(conBumper, /dibujarBumper\(lienzo, logo, ancho, alto, avance\);/);
    assert.doesNotMatch(conBumper, /dibujarCartel\(|dibujarLogoGirando\(|dibujarAuspiciante\(/);
  });

  it("el plantel de cada equipo viaja en la grafica, con lo justo para el banner del gol", () => {
    const lib = read("lib/live-overlay.ts");
    assert.match(lib, /players: LiveOverlayPlayer\[\];/);
    assert.match(lib, /export type LiveOverlayPlayer = \{[\s\S]*?number: number \| null;[\s\S]*?name: string;[\s\S]*?photoUrl: string;/);
    // Se leen de `team_members`, que ya es publico en la app (lo mismo que se ve en la pantalla del
    // equipo), y solo el numero, el nombre, el puesto y los campos de la foto: lo que no se trae no se
    // filtra. El puesto se sumo despues -la base ya lo tenia y la placa del gol lo necesitaba-, sin leer
    // una columna de mas.
    assert.match(lib, /from\("team_members"\)/);
    assert.match(lib, /select\(\s*"team_id,display_name,alias,jersey_number,role,position,photo_url,avatar_url,card_photo_url,goals,yellow_cards,red_cards"\s*\)/);
    assert.doesNotMatch(lib, /from\("team_members"\)[\s\S]{0,120}select\("\*"\)/);
    assert.match(lib, /\.neq\("role", "coach"\)/);
    assert.match(lib, /\.limit\(120\)/);
    // Y la cara sale con la MISMA regla que usa el resto de la app, no con una lista nueva de campos.
    // Relativo y con extension: este archivo tambien lo importan las pruebas con node, que no entiende
    // el alias `@/` ni resuelve un import sin extension.
    assert.match(lib, /import \{ playerAvatarImage, playerCardImage \} from "\.\/player-media\.ts";/);
    assert.match(lib, /photoUrl: playerAvatarImage\(member\)/);
    assert.match(read("lib/player-media.ts"), /export function playerAvatarImage\(player\?: ConFoto \| null\)/);
    // Se cargan en los DOS caminos del partido: el de torneo y el del amistoso.
    assert.equal((lib.match(/loadRosters\(supabase, \[/g) ?? []).length, 2);
  });

  it("al finalizar el partido, la transmision muestra la placa del resultado", () => {
    /*
      LA PLACA DEL RESULTADO FINAL.
 
      Lo pidio el canal: cuando se presiona "Finalizar el partido", la transmision tiene que decir que el
      partido termino, con los dos escudos, el resultado real, quienes hicieron los goles, el marketing
      (las tiendas que auspician) y el logo original de Fulbito. Y ademas esa misma placa se tiene que
      poder compartir como imagen.
 
      La misma funcion dibuja las dos cosas -lo que sale al aire y la imagen que se comparte- asi lo que
      se manda por WhatsApp es EXACTAMENTE lo que se vio en el vivo.
    */
    const placa = componente.slice(
      componente.indexOf("function dibujarPlacaFinal("),
      componente.indexOf("async function esperarImagenes(")
    );
    assert.ok(placa.length > 0, "no se encontro la placa del resultado");
    assert.match(componente, /function dibujarPlacaFinal\(/);
    // Que el partido termino.
    assert.match(placa, /lienzo\.fillText\(datos\.titulo, W \/ 2, yTitulo\);/);
    assert.match(componente, /await mostrarPlaca\("SE FINALIZÓ EL PARTIDO", "", guardado\);/);
    /*
      EL LOGO ORIGINAL DE LA APLICACION.
 
      Es el mismo archivo que usa la app en la pantalla (`/assets/logo-fulbito-transparente.png`, que ya
      se carga para la moneda que gira y para el bumper). El canal pregunto por que en la muestra salia
      una "F": era el marcador de posicion del dibujo de referencia, no la placa real. En la placa real
      el logo va adentro de su circulo con el anillo dorado, y si por lo que fuera no estuviera cargado,
      queda el circulo con la inicial (nunca un hueco).
    */
    assert.match(componente, /imagen\.src = "\/assets\/logo-fulbito-transparente\.png";/);
    assert.match(placa, /lienzo\.drawImage\(datos\.logo, W \/ 2 - ladoLogo \/ 2, yLogo - ladoLogo \/ 2, ladoLogo, ladoLogo\);/);
    assert.match(placa, /"FULBITO TV"/);
    /*
      Y EL FONDO ES UNA CANCHA.
 
      Es la cancha de noche que ya usa la app (`/assets/arena-stadium-bg-v2.webp`, del mismo origen, asi
      el canvas queda limpio y se puede transmitir y exportar), con un velo y una vinneta encima para que
      el texto se lea. Se prepara una sola vez por tamaño y se pega: hacerlo sesenta veces por segundo en
      un telefono que ademas codifica video seria tirar trabajo.
    */
    assert.match(componente, /imagen\.src = "\/assets\/arena-stadium-bg-v2\.webp";/);
    assert.match(componente, /function prepararFondoFinal\(cancha: HTMLImageElement \| null, ancho: number, alto: number\) \{/);
    assert.match(componente, /contexto\.drawImage\(cancha, \(ancho - dibujoAncho\) \/ 2, \(alto - dibujoAlto\) \* 0\.72, dibujoAncho, dibujoAlto\);/);
    assert.match(componente, /contexto\.fillStyle = "rgba\(4, 7, 14, \.74\)";/);
    assert.match(componente, /const vinneta = contexto\.createRadialGradient\(/);
    assert.match(placa, /const fondo = fondoFinalPara\(datos\.cancha, W, H\);/);
    assert.match(placa, /lienzo\.drawImage\(fondo, 0, 0\);/);
    // Y el fondo se espera como una imagen mas antes de armar la placa que se comparte.
    assert.match(componente, /await esperarImagenes\(\[[\s\S]{0,80}canchaRef\.current,/);
    // Los dos escudos, cada uno con el color de su club, y el resultado al medio.
    assert.match(placa, /dibujarEscudo\(lienzo, datos\.escudos\.casa, datos\.partido\.home\.initials, datos\.partido\.home\.color, xCasa, centroEscudosY, radioEscudo\);/);
    assert.match(placa, /dibujarEscudo\(lienzo, datos\.escudos\.fuera, datos\.partido\.away\.initials, datos\.partido\.away\.color, xFuera, centroEscudosY, radioEscudo\);/);
    assert.match(placa, /lienzo\.fillText\(`\$\{datos\.marcador\.casa\} - \$\{datos\.marcador\.fuera\}`, W \/ 2, centroEscudosY \+ 2\);/);
    // Los goleadores, con su cara, su minuto y su numero.
    assert.match(placa, /"LOS GOLES"/);
    /*
      LAS DOS LISTAS DE GOLEADORES SON ESPEJO Y VAN PEGADAS AL MEDIO.
 
      El canal lo pidio despues de ver la placa: una lista quedaba pegada al borde izquierdo y la otra
      tirada hacia el centro. Ahora la cara de cada jugador va al lado del resultado (al medio) y el texto
      sale hacia afuera, asi los dos lados quedan a la misma distancia del centro.
    */
    assert.match(placa, /const dibujarGoleadores = \(lista: GolAnotado\[\], lado: "casa" \| "fuera"\) => \{/);
    assert.match(placa, /const bordeCasa = W \/ 2 - huecoMedio \/ 2;/);
    assert.match(placa, /const caraX = \(indice: number\) => \(lado === "casa" \? bordeCasa - radioCara : bordeFuera \+ radioCara\);/);
    assert.match(placa, /dibujarRetrato\(lienzo, foto, cara, filaY, radioCara\);/);
    assert.match(placa, /const textoMinuto = gol\.minuto === null \? "" : `\$\{gol\.minuto\}'`;/);
    // Casa alineado a la derecha (contra el medio), visitante a la izquierda: uno es el espejo del otro.
    assert.match(placa, /const alineacion: CanvasTextAlign = lado === "casa" \? "right" : "left";/);
    // Y el nombre y el minuto se acomodan con el ancho real del texto, no a ojo.
    assert.match(placa, /const anchoNombre = Math\.min\(/);
    assert.match(placa, /lienzo\.fillText\(textoMinuto, fin - anchoNombre - aire \* 0\.6, filaY\);/);
    // El marketing: las tiendas que se suman a Fulbito.
    assert.match(placa, /"CON EL APOYO DE"/);
    // Los auspiciantes, en su franja: cada uno en su plaqueta clara, con el logo adentro.
    assert.match(placa, /lienzo\.drawImage\(\s*\n\s*tienda\.imagen,/);
    assert.match(placa, /centroFranja - chipAlto \* 0\.34,/);
    // Hasta TRES goleadores por lado: con mas, la placa se llenaria de nombres, no se leeria nada, y el
    // cuarto renglon cae encima de la franja de auspiciantes. Los demas se resumen.
    assert.match(placa, /const filaAlto = filaGol;/);
    assert.match(placa, /const inicioY = yGolesInicio;/);
    assert.match(placa, /lista\.slice\(0, 3\)\.forEach\(\(gol, indice\) => \{/);
    assert.match(placa, /lienzo\.fillText\(`\+\$\{lista\.length - 3\} más`, xExtremo, centroFila\(3\)\);/);
    // Y "Sin goles" tambien va del lado del medio, con la misma alineacion que la lista.
    assert.match(placa, /lienzo\.fillText\("Sin goles", xExtremo, centroFila\(0\)\);/);
    // La fecha y la hora del partido.
    assert.match(placa, /lienzo\.fillText\(datos\.fecha, W \/ 2, yFecha\);/);

    /*
      Y SE DIBUJA EN UNA CAJA DE 16:9 CENTRADA.
 
      Es lo que hace que la placa salga igual de bien en un video horizontal que en uno parado (donde
      queda en el medio, con aire arriba y abajo) y que la misma funcion sirva para el vivo y para la
      imagen que se comparte.
    */
    assert.match(componente, /function cajaDieciseisNueve\(ancho: number, alto: number\) \{/);
    assert.match(placa, /const caja = cajaDieciseisNueve\(ancho, alto\);/);
  });

  it("la placa del resultado manda sobre todo lo demas cuando el partido termino", () => {
    const dibujado = componente.slice(
      componente.indexOf("const conBumper ="),
      componente.indexOf("relojRef.current = window.requestAnimationFrame(dibujar);")
    );
    /*
      Mientras el partido esta finalizado, lo que sale al aire es la placa y nada mas: no van el cartel de
      los clubes, ni el logo del margen, ni la publicidad, ni el banner del gol. Y el orden importa: la
      placa se dibuja ANTES de todas esas cosas, asi que las reemplaza en vez de convivir con ellas.
    */
    assert.match(dibujado, /const finalDelPartido = placaRef\.current;/);
    assert.match(dibujado, /if \(finalDelPartido\) \{[\s\S]{0,420}dibujarPlacaFinal\(/);
    assert.ok(
      dibujado.indexOf("if (finalDelPartido) {") < dibujado.indexOf("} else if (!conBumper) {"),
      "la placa del resultado tiene que ir antes del cartel y del bumper"
    );
    const sinFinal = dibujado.slice(dibujado.indexOf("} else if (!conBumper) {"));
    assert.doesNotMatch(sinFinal.slice(0, sinFinal.indexOf("} else if (logo) {")), /dibujarPlacaFinal\(/);
  });

  it("la imagen del resultado se arma con lo que se vio y se puede compartir", () => {
    /*
      LA IMAGEN PARA COMPARTIR.
 
      Se dibuja en un canvas aparte de 1200x675 (16:9) con la MISMA funcion que la placa del vivo, y sale
      como PNG. Se comparte con el menu del telefono (que es lo unico que puede mandar la imagen dentro de
      WhatsApp) y, si el navegador no tiene ese menu, se baja el archivo: nunca queda sin poder sacarla.
      Antes de dibujar se esperan las imagenes con un techo de tiempo, asi la imagen nunca sale con
      huecos... ni se cuelga esperando una foto.
    */
    assert.match(componente, /async function generarImagenFinal\(\) \{/);
    assert.match(componente, /lienzo\.width = 1200;/);
    assert.match(componente, /lienzo\.height = 675;/);
    assert.match(componente, /async function esperarImagenes\(imagenes: Array<HTMLImageElement \| null \| undefined>, tiempoMaximoMs = 2500\)/);
    assert.match(componente, /Promise\.race\(\[/);
    assert.match(componente, /new Promise<Blob \| null>\(\(listo\) => lienzo\.toBlob\(listo, "image\/png"\)\)/);
    assert.match(componente, /new File\(\[blob\], nombre, \{ type: "image\/png" \}\)/);
    assert.match(componente, /if \(navigator\.canShare\?\.\(\{ files: \[imagenFinal\.archivo\] \}\)\) \{/);
    assert.match(componente, /navigator\.share\(\{ files: \[imagenFinal\.archivo\], text: texto, title: "Resultado final" \}\)/);
    // Sin menu del sistema, se baja: nunca queda sin poder sacarla.
    assert.match(componente, /function descargarFinal\(\) \{/);
    assert.match(componente, /enlace\.download = imagenFinal\.archivo\.name;/);
    // Y el texto que acompana la imagen dice el resultado y quien hizo los goles.
    assert.match(componente, /function textoDelResultado\(\) \{/);
    // El panel de la pantalla muestra la imagen antes de mandarla.
    assert.match(componente, /className="enviar__final-imagen"/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar__final-imagen img \{/);
  });

  it("la fecha y el minuto salen del horario del partido, y no se inventan si no hay", () => {
    // El minuto se cuenta desde el horario del partido (que es como se cuenta siempre), no desde que
    // arranco la transmision: si se empieza a transmitir en el minuto 20, el primer gol no es el minuto 1.
    assert.match(componente, /function minutoDeJuego\(\) \{/);
    assert.match(componente, /const horario = partidoRef\.current\.scheduledAt;/);
    assert.match(componente, /return Math\.max\(1, Math\.round\(\(Date\.now\(\) - arranque\) \/ 60000\)\);/);
    // Sin horario cargado no hay minuto: sale la placa sin el minuto, en vez de un numero que no significa
    // nada.
    assert.match(componente, /if \(!horario\) return null;/);
    assert.match(componente, /function fechaDelPartido\(iso: string\) \{/);
    // Y el horario viaja en la grafica (es el dato del que salen las dos cosas).
    assert.match(read("lib/live-overlay.ts"), /scheduledAt: string;/);
  });

  it("el reloj del partido cuenta bien, se puede parar y sigue en el segundo tiempo", () => {
    /*
      EL RELOJ LO MANEJA EL QUE FILMA.

      Aprieta "Inicio" cuando el arbitro pita y el tiempo corre en pantalla. Se para en el entretiempo y
      sigue en el segundo tiempo. Se guarda como "lo que acumulo" + "desde cuando corre ahora" (y no
      sumando milisegundos): asi no se atrasa si el telefono se traba dibujando.
    */
    assert.deepEqual(overlayRelojInicial, { carriedMs: 0, half: 1, runningSinceMs: null });
    // Parado no corre, por mas que pase el tiempo.
    assert.equal(overlayRelojLectura(overlayRelojInicial, 60_000), 0);
    // Corriendo: dos minutos exactos desde que arranco.
    assert.equal(overlayRelojLectura({ carriedMs: 0, half: 1, runningSinceMs: 1000 }, 121_000), 120_000);
    // Se paro a los 30 segundos y volvio a arrancar: sigue sumando lo que ya tenia.
    assert.equal(overlayRelojLectura({ carriedMs: 30_000, half: 2, runningSinceMs: 100_000 }, 160_000), 90_000);

    assert.equal(overlayRelojTexto(0), "00:00");
    assert.equal(overlayRelojTexto(65_000), "01:05");
    assert.equal(overlayRelojTexto(30 * 60_000 + 7000), "30:07");
    // Si alguna vez pasa de la hora no se rompe: sigue con las horas adelante.
    assert.equal(overlayRelojTexto(3_600_000), "1:00:00");
    assert.equal(overlayRelojMedio(1), "1T");
    assert.equal(overlayRelojMedio(2), "2T");
  });

  it("el reloj corre en pantalla al lado del cartel, y el entretiempo tiene su placa", () => {
    const cartel = componente.slice(
      componente.indexOf("function dibujarCartel("),
      componente.indexOf("function dibujarBumper(")
    );

    // El reloj va al lado del cartel, siempre a la vista (tambien con el cartel chico, que es casi todo el
    // partido): el tiempo es lo que mas se mira. Con el rotulo del tiempo que se juega ("1T"/"2T").
    assert.match(cartel, /let bordeDerecho = x \+ cajaAncho;/);
    assert.match(cartel, /lienzo\.fillText\(reloj\.medio, relojX \+ padReloj, centroReloj\);/);
    assert.match(
      cartel,
      /lienzo\.fillText\(reloj\.texto, relojX \+ padReloj \+ anchoMedio \+ letraMedio \* 0\.55, centroReloj \+ 1\);/
    );
    // Y la pastilla de "de que es el vivo" arranca DESPUES del reloj, para que no se tapen.
    assert.match(cartel, /const pastillaX = bordeDerecho \+ Math\.round\(cajaAlto \* 0\.22\);/);
    // El dibujado le pasa el tiempo que marca en ese momento.
    assert.match(componente, /texto: overlayRelojTexto\(overlayRelojLectura\(cronometroRef\.current\)\)/);

    /*
      EL BOTON DEL RELOJ ES UNO SOLO, Y DICE LO QUE SE PUEDE HACER AHORA.

      Antes estaban los dos a la vista y no decian lo mismo que hacia el reloj: se podia arrancar el 1er
      tiempo y cerrarlo con el mismo par de botones, y ya en el entretiempo seguia apareciendo "Fin del 1er
      tiempo". El canal lo pidio al reves: un boton que diga lo que toca ahora, y nada mas.

      El recorrido: Iniciar primer tiempo -> Fin del 1er tiempo -> Iniciar segundo tiempo -> Final del 2do
      tiempo (que cierra el partido). Y "Iniciar" arranca el reloj y, si todavia no estaba al aire, tambien
      sale: asi el que filma puede filmar el calentamiento y arrancar el tiempo justo cuando empieza.
    */
    assert.match(componente, /async function arrancarJuego\(\)/);
    assert.match(componente, /if \(!alAireRef\.current\) \{\s*\n\s*await empezar\(\);/);
    // Los botones dicen empezar y terminar, en palabras del que filma (ver la prueba del cierre, mas abajo).
    assert.match(componente, /\{cronometroRef\.current\.half === 1 \? "Empezar el 1er tiempo" : "Empezar el 2do tiempo"\}/);
    assert.match(componente, /"Fin del 1er tiempo"/);
    // En el segundo tiempo el mismo lugar cierra el partido -y ahi entra el festejo de los 10 minutos-.
    assert.match(componente, /\{enJuego \? \(/);
    assert.match(componente, /cronometroRef\.current\.half === 1 \? void finDelPrimerTiempo\(\) : void finalizar\(\)/);
    assert.match(componente, /"Final del 2do tiempo"/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar__control--entretiempo\.is-confirmando \{/);

    // El fin del primer tiempo: para el reloj, pasa al segundo tiempo y entra la placa del descanso.
    assert.match(componente, /function pararReloj\(\)/);
    assert.match(componente, /async function finDelPrimerTiempo\(\)/);
    /*
      Y SIN RELOJ CORRIENDO NO SE MARCA.

      El canal lo reporto: se podia marcar un gol antes de que arrancara el primer tiempo -el marcador ya
      estaba en pantalla y se tocaba-. Ahora los botones de gol vienen apagados y la funcion que anota
      tambien lo corta: el partido empieza cuando el arbitro pita, y eso lo dice el reloj.
    */
    assert.match(componente, /const enJuego = cronometroRef\.current\.runningSinceMs !== null;/);
    assert.match(componente, /disabled=\{guardando \|\| !enJuego\}/);
    assert.match(componente, /if \(cronometroRef\.current\.runningSinceMs === null\) \{\s*\n\s*setDetalle\("Primero arrancá el reloj/);
    assert.match(componente, /Los goles se marcan con el reloj corriendo/);
    assert.match(componente, /cronometroRef\.current = \{ \.\.\.cronometroRef\.current, half: 2 \};/);
    assert.match(componente, /await mostrarPlaca\("FINAL DEL PRIMER TIEMPO", "En breve, el segundo tiempo"\);/);

    // La placa del descanso es la MISMA pieza que la del final: cambia el titulo y el aviso.
    assert.match(componente, /type PlacaFinal = \{/);
    assert.match(componente, /if \(datos\.nota\) \{/);
    assert.match(componente, /lienzo\.fillText\(datos\.nota\.toUpperCase\(\), W \/ 2, yNota\);/);

    /*
      EL REPARTO DE LA PLACA TIENE QUE RESPETAR EL AREA SEGURA.

      El reproductor de YouTube pone su barra de progreso y sus botones en el ultimo tramo de la pantalla:
      lo que se dibuje ahi no se ve. Nacio de lo que reporto el canal -la franja de auspiciantes quedaba
      fuera de cuadro-. Todo el reparto termina antes de ese limite, y los auspiciantes tienen su franja.
    */
    assert.match(componente, /const limiteAbajo = H \* 0\.9;/);
    assert.match(componente, /const franjaY = limiteAbajo - franjaAlto;/);
    assert.match(componente, /const franjaAlto = H \* 0\.075;/);
    // La franja es una pieza con su cartel y su rotulo: los auspiciantes tienen su lugar, no van sueltos.
    assert.match(componente, /const rotulo = datos\.auspiciantes\.length > 0 \? "CON EL APOYO DE" : "FULBITO";/);
    assert.match(componente, /const chipAlto = franjaAlto \* 0\.64;/);
    // Y los que no tienen logo cargado salen con su nombre: antes se filtraban y desaparecian de la placa.
    assert.match(componente, /lienzo\.fillText\(tienda\.nombre \|\| "Auspiciante"/);
    assert.match(componente, /const tieneLogo = \(tienda: \{ imagen: HTMLImageElement \| null; nombre: string \}\)/);
    // Tres goleadores por lado: el cuarto renglon chocaria con la franja de auspiciantes.
    assert.match(componente, /lista\.slice\(0, 3\)\.forEach/);

    // El reloj se guarda en el telefono: si se recarga la pantalla en el entretiempo, no se pierde el minuto.
    assert.match(componente, /function leerRelojGuardado\(matchId: string\): LiveOverlayClock \{/);
    assert.match(componente, /function guardarRelojGuardado\(matchId: string, reloj: LiveOverlayClock\) \{/);
    assert.match(componente, /function claveDelReloj\(matchId: string\) \{/);
  });

  it("el autor del gol se busca por su numero de camiseta en el plantel del equipo", () => {
    const plantel = [
      { number: 9, name: "Paul Misanedito" },
      { number: 10, name: "Otro Jugador" },
      { number: null, name: "Sin numero" }
    ];
    assert.deepEqual(overlayJugadorPorNumero(plantel, 9), { number: 9, name: "Paul Misanedito" });
    assert.deepEqual(overlayJugadorPorNumero(plantel, "9"), { number: 9, name: "Paul Misanedito" });
    // El "09" del teclado es el 9 de la camiseta.
    assert.deepEqual(overlayJugadorPorNumero(plantel, "09"), { number: 9, name: "Paul Misanedito" });
    // Nunca adivina: si el numero no esta cargado, no hay nombre.
    assert.equal(overlayJugadorPorNumero(plantel, 7), null);
    assert.equal(overlayJugadorPorNumero(plantel, ""), null);
    assert.equal(overlayJugadorPorNumero(plantel, "  "), null);
    assert.equal(overlayJugadorPorNumero(plantel, null), null);
    assert.equal(overlayJugadorPorNumero(plantel, "nueve"), null);
    assert.equal(overlayJugadorPorNumero(undefined, 9), null);
    assert.equal(overlayJugadorPorNumero([], 9), null);
  });

  it("el gol se canta como la carta del jugador: la foto, el OVR y las seis barras", () => {
    /*
      LA TARJETA DEL GOL, EN LA CARTA QUE PIDIO EL CANAL.

      Antes el gol salia como una tarjeta chica: el chip, el escudo, la cara en un circulo, el nombre y el
      puesto. El dueno del canal paso la carta que queria -la misma que la persona tiene en la pantalla de
      Equipo, con la foto grande, el nombre, el dorsal, el OVR en un disco dorado y las seis barras- y esta
      prueba custodia esa carta.

      LO QUE CAMBIO DE LUGAR, Y POR QUE. El dibujo ya no vive en `phone-broadcast.tsx`: se mudo a
      `lib/gol-tarjeta.ts`, que es una pieza aparte, con el mismo criterio que las placas del sorteo. La
      razon es concreta: asi la carta se puede DIBUJAR Y MIRAR sin salir al aire (`node
      mirar-tarjeta-del-gol.mjs` escribe una foto de la carta). Antes, para revisar el diseño habia que
      filmar un partido y meter un gol. En la pantalla del telefono queda una linea que delega, y esta
      prueba la exige: si alguien vuelve a dibujar la tarjeta ahi adentro, se entera.

      Y LOS NUMEROS NO SE CALCULAN NI ACA NI ALLA. El OVR, las seis barras y el rasgo los trae
      `lib/player-card-data`, la MISMA funcion que usa la carta que se comparte desde Equipo. Si se
      calcularan en dos lados, el OVR del aire y el de la app podrian decir cosas distintas para el mismo
      jugador, y el que lo vea no sabria cual creer.
    */
    const tarjeta = read("lib/gol-tarjeta.ts");
    const piezaDeDatos = read("lib/player-card-data.ts");

    // 1) La pantalla delega: no dibuja la tarjeta por su cuenta.
    assert.match(componente, /function dibujarGolTarjeta\(/);
    assert.match(componente, /dibujarTarjetaDelGol\(lienzo, gol, ancho, alto, avance, dibujarEscudo\);/);
    assert.match(componente, /import \{\s*\n\s*dibujarGolDelEquipo,\s*\n\s*dibujarGolTarjeta as dibujarTarjetaDelGol,\s*\n\s*type GolEnPantalla\s*\n\} from "@\/lib\/gol-tarjeta";/);
    assert.match(tarjeta, /export function dibujarGolTarjeta\(/);
    // El tipo es uno solo: el que arma el gol y el que lo dibuja no pueden separarse.
    assert.match(tarjeta, /export type GolEnPantalla = \{/);
    assert.match(componente, /const golRef = useRef<\(GolEnPantalla & \{ inicio: number \}\) \| null>\(null\);/);

    // 2) Los numeros salen de la pieza compartida con la carta de la app.
    assert.match(componente, /import \{ playerCardNumbers \} from "@\/lib\/player-card-data";/);
    assert.match(componente, /const numeros = jugador\s*\?\s*playerCardNumbers\(/);
    assert.match(piezaDeDatos, /export function playerCardNumbers\(player: JugadorParaLaCarta, team\?: EquipoParaLaCarta\)/);

    // 3) La carta tiene TODAS las piezas de la referencia.
    // El borde iridiscente, con los cuatro colores de la carta de la app.
    assert.match(tarjeta, /const IRIS = \["#f0c14b", "#7ce0c0", "#7aa8ff", "#e07cf0"\];/);
    assert.match(tarjeta, /lienzo.strokeStyle = hatTrick \? "rgba\(255, 213, 86, \.95\)" : holo;/);
    // La foto, de lado a lado arriba, en modo cubrir (nunca estirada).
    assert.match(tarjeta, /const altoFoto = tarjetaAlto \* 0\.54;/);
    assert.match(tarjeta, /const escala = Math\.max\(tarjetaAncho \/ anchoImagen, altoFoto \/ altoImagen\);/);
    // El escudo del club, arriba a la derecha: el mismo dibujo que usa el cartel.
    assert.match(tarjeta, /const escudoRadio = tarjetaAncho \* 0\.085;/);
    assert.match(tarjeta, /dibujarEscudo\(/);
    // El OVR, en el disco dorado montado sobre el borde de la foto.
    assert.match(tarjeta, /const discoY = y \+ altoFoto;/);
    assert.match(tarjeta, /disco.addColorStop\(0, "#f9dc8b"\);/);
    assert.match(tarjeta, /lienzo.fillText\("OVR", discoX, discoY \+ discoRadio \* 0\.45\);/);
    // El nombre, el dorsal en dorado, el nombre completo, el puesto y el rasgo.
    assert.match(tarjeta, /const nombreGrande = \(gol\.alias\.trim\(\) \|\| gol\.nombre\.trim\(\) \|\| gol\.equipo\.trim\(\) \|\| "GOL"\)\.toUpperCase\(\);/);
    assert.match(tarjeta, /const nombreChico = gol\.nombre\.trim\(\) === nombreGrande \? "" : gol\.nombre\.trim\(\);/);
    assert.match(tarjeta, /lienzo.fillText\(lineaPuesto,/);
    assert.match(tarjeta, /lienzo.fillText\(gol\.rasgo\.toUpperCase\(\)/);
    // Las SEIS barras, con su etiqueta, su valor y el relleno proporcional.
    assert.match(tarjeta, /const barras = conNumeros \? \(gol\.stats \?\? \[\]\)\.slice\(0, 6\) : \[\];/);
    assert.match(tarjeta, /const parte = Math\.max\(38, Math\.min\(99, linea\.value\)\) \/ 99;/);
    // El chip, que es lo que dice que paso en un golpe de vista.
    assert.match(tarjeta, /const chipTexto = hatTrick \? "HAT TRICK" : "GOL";/);
    // Y el sello del canal, abajo.
    assert.match(tarjeta, /lienzo.fillText\("FULBITO", x \+ tarjetaAncho \/ 2,/);

    // 4) Sin plantel no se inventa un OVR: la carta sale sin el disco y sin las barras.
    assert.match(tarjeta, /const conNumeros = gol\.ovr > 0;/);
    // Sin foto no queda un hueco: van las iniciales, con la misma regla que el resto de la app.
    assert.match(tarjeta, /getPlayerInitials\(\{ display_name: nombreGrande \}\)/);

    /*
      DONDE VA Y CUANTO MIDE: LA ZONA SEGURA NO CAMBIO.

      Sigue en el margen izquierdo, apoyada arriba de la franja del 90% del alto, que es donde el
      reproductor dibuja su barra de progreso y sus controles: se vio en un vivo real que ahi abajo se
      perdia el texto. Lo que crecio es el TAMAÑO -adentro ahora entra una carta entera, con las seis
      barras-, y entra deslizando desde el borde izquierdo.
    */
    assert.match(tarjeta, /const margen = Math\.round\(ancho \* 0\.03\);/);
    // El tamaño quedo en el 80% de la primera version que salio al aire: lo pidio el dueño del canal
    // despues de verla transmitiendo (0,28 -> 0,224 del ancho; 0,6 -> 0,48 del alto).
    assert.match(tarjeta, /const tarjetaAncho = Math\.round\(Math\.min\(ancho \* 0\.224, corto \* 0\.48\)\);/);
    assert.match(tarjeta, /const x = margen - \(1 - entra\) \* tarjetaAncho \* 0\.6;/);
    assert.match(tarjeta, /const y = Math\.round\(alto \* 0\.9 - tarjetaAlto\);/);

    /*
      LA FOTO ES LA DE LA CARTA, Y SE PIDE POR NUESTRA DIRECCION.

      La cara recortada se ve bien en un circulo chico -el cartel la sigue usando-, pero en una carta
      vertical manda la foto de cuerpo entero (`cardPhotoUrl`, el mismo criterio que la carta de la app).
      Y se pide por `/api/live/escudo`: una imagen de otro dominio marca el canvas y el navegador
      prohibiria transmitirlo.
    */
    assert.match(componente, /const fotoDeLaCarta = jugador\?\.cardPhotoUrl \|\| jugador\?\.photoUrl \|\| "";/);
    assert.match(componente, /foto: fotoDeLaCarta \? cargarRetrato\(fotoDeLaCarta\) : null/);
    assert.match(componente, /imagen\.src = `\/api\/live\/escudo\?url=\$\{encodeURIComponent\(url\)\}`;/);
    // Nunca se espera a la foto para cantar el gol: si tarda, entran las iniciales.
    assert.match(componente, /Nunca se espera a la foto para cantar el gol/);
    // Y el retrato circular sigue existiendo para las otras placas (jugador del partido, placa final).
    assert.match(componente, /function dibujarRetrato\(/);

    // El jugador se elige por su cara en el panel del telefono, no por un numero a ciegas.
    assert.match(componente, /className="enviar__autor-cara"/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar__autor-cara \{/);

    /*
      LA CARA SE PIDE ANTES DEL GOL, NO CUANDO PASA.

      El plantel se conoce desde antes (viaja en la grafica), asi que en cuanto se sale al aire se dejan
      pedidas las fotos de los primeros jugadores de cada equipo: cuando alguien mete un gol, su foto ya
      esta cargada y aparece al instante. El techo son 12 por lado: un plantel entero de 30 por lado son
      60 imagenes peleandole ancho de banda al video que sube el mismo telefono. Ahora se piden las DOS
      fotos de cada uno: la de la carta para la tarjeta del gol y la cara para el cartel.

      Y si igual no llega a tiempo, la tarjeta NO espera: sale con las iniciales y la foto entra cuando
      llega. Nunca se frena el gol por una foto.
    */
    assert.match(componente, /const retratosRef = useRef<Map<string, HTMLImageElement>>\(new Map\(\)\);/);
    assert.match(componente, /function precargarRetratos\(partido: LiveOverlaySnapshot\) \{/);
    assert.match(componente, /\(equipo\.players \?\? \[\]\)\.slice\(0, 12\)/);
    assert.match(componente, /if \(jugador\.photoUrl\) cargarRetrato\(jugador\.photoUrl\);/);
    assert.match(componente, /if \(jugador\.cardPhotoUrl\) cargarRetrato\(jugador\.cardPhotoUrl\);/);
    // Se piden al salir al aire y en cada relevo: alguien puede cargar una foto en el medio del partido.
    assert.match(componente, /precargarRetratos\(partidoRef\.current\);/);
    assert.match(componente, /precargarRetratos\(datos\);/);
    // La cara ya pedida no se vuelve a pedir (ni se descarga dos veces).
    assert.match(componente, /const ya = retratosRef\.current\.get\(url\);/);

    // Si no se eligio a nadie, sale el nombre del equipo: un gol no se pierde nunca.
    assert.match(tarjeta, /gol\.equipo\.trim\(\) \|\| "GOL"/);
    assert.match(componente, /nombre: jugador\?\.name \?\? ""/);
    assert.ok(overlayGolDurationMs >= 5000 && overlayGolDurationMs <= 12000, `el banner tiene que quedarse lo justo para leerlo (hoy ${overlayGolDurationMs}ms)`);
    assert.match(componente, /avance = \(desde - gol\.inicio\) \/ overlayGolDurationMs/);

    // NO es un cartel fijo: se dibuja solo mientras hay un gol para contar, y se borra solo cuando se
    // cumple su tiempo. Si no hay goles en la transmision, no aparece nada de esto.
    assert.match(componente, /const gol = golRef\.current;\s*\n\s*if \(gol\) \{/);
    assert.match(componente, /if \(avance > 1\) golRef\.current = null;/);

    // Y la pantalla del telefono pregunta de quien fue, con el plantel a un toque.
    assert.match(componente, /const \[autorDe, setAutorDe\] = useState<"casa" \| "fuera" \| null>\(null\)/);
    assert.match(componente, /¿Quién hizo el gol\?/);
    assert.match(componente, /aria-label="Número del jugador que hizo el gol"/);
    assert.match(componente, /inputMode="numeric"/);
    assert.match(componente, /overlayJugadorPorNumero\(plantelDe\(autorDe\), numeroSuelto\)/);
    // Se puede saltear: el gol ya se sumo y no se puede quedar esperando a que alguien elija.
    assert.match(componente, /Sin número/);
    assert.match(componente, /function elegirAutor\(jugador: LiveOverlayPlayer \| null\)/);
    // Y el gol se canta al instante, con el equipo, antes de saber quien lo hizo.
    assert.match(componente, /cantarGol\(lado, null\)/);
    /*
      Y NO SE ABRE EL CARTEL DEL EQUIPO.

      "Aparecen dos cards: una card del equipo y una card del jugador. Esa, saquemosla." El cartel se abria
      en este mismo lugar, con el gol, y quedaba encimado con el banner del jugador.

      Se saco solo esa apertura: el cartel sigue con su ciclo de 5 a 7 minutos, que es donde tiene sentido
      -mostrar los nombres y el resultado cuando no esta pasando nada-. Queda UNA sola apertura en todo el
      componente, la del ciclo: si alguna vez aparece una segunda, esta prueba lo dice.
    */
    // Se descuenta la definicion de la funcion: lo que se cuenta son las LLAMADAS.
    const llamadas = (componente.match(/abrirCartel\(/g) ?? []).length;
    const definicion = (componente.match(/function abrirCartel\(/g) ?? []).length;
    assert.ok(llamadas - definicion === 1, "tiene que quedar UNA sola apertura del cartel: la del ciclo de 5 a 7 minutos");
    // Deshacer un gol tambien borra su banner: no queda hablando de un gol que ya no esta. (El orden de
    // las lineas cambio cuando el marcador paso a guardarse por el servidor; lo que se pide es lo mismo.)
    const deshacer = componente.slice(componente.indexOf("async function deshacer()"));
    assert.match(deshacer.slice(0, 1400), /golRef\.current = null;/);

    const css = read("app/transmitir/[id]/enviar.css");
    assert.match(css, /\.enviar__autor \{[\s\S]*?display: grid;/);
    assert.match(css, /\.enviar__autor-lista \{[\s\S]*?overflow-x: auto;/);
    assert.match(css, /\.enviar__autor-numero input \{/);
    // En horizontal el panel ocupa el ancho entero y no empuja los controles. La ultima fila es la placa
    // del resultado, que aparece cuando el partido se finaliza.
    assert.match(
      css,
      /"marcador controles"[\s\S]{0,140}"reloj reloj"[\s\S]{0,200}"final final";/
    );
    assert.match(css, /\.enviar__reloj \{ grid-area: reloj; \}/);
    assert.match(css, /\.enviar__final \{ grid-area: final; \}/);
    assert.match(css, /\.enviar__desfasaje \{ grid-area: aviso; \}/);
  });
  it("el festejo: diez minutos más después del resultado, y el jugador del partido en pantalla", () => {
    const componente = read("components/phone-broadcast.tsx");
    const css = read("app/transmitir/[id]/enviar.css");

    /*
      EL CIERRE NO TERMINA EN EL RESULTADO.

      Lo pidio el canal: despues del partido el mejor momento es el de despues -los jugadores festejando-.
      Asi que al cerrar el resultado no solo se ofrece cortar: se ofrecen diez minutos mas de camara, con
      el jugador del partido medio transparente encima. Es lo que hacen las transmisiones grandes y aca no
      existia.
    */
    assert.match(componente, /const festejoMs = 10 \* 60 \* 1000;/);
    assert.match(componente, /async function empezarFestejo\(\)/);
    assert.match(componente, /setFestejoHasta\(Date\.now\(\) \+ festejoMs\);/);
    // El boton que lo arranca, con el nombre que el canal pidio (que ademas promete que vuelve la camara).
    assert.match(componente, /Seguir filmando el festejo/);
    // Al terminar los diez minutos se corta sola, y mientras corre se ve cuanto queda.
    assert.match(componente, /if \(resta <= 0\) \{\s*\n\s*setFestejoHasta\(null\);\s*\n\s*void cortar\(true\);/);
    assert.match(componente, /Festejo al aire: quedan/);

    /*
      Y EL ELEGIDO: EL JUGADOR DEL PARTIDO.

      Sale del plantel que ya esta cargado (el mismo de los goles), se pone en pantalla con un toque y se
      saca con el mismo boton. Se dibuja medio transparente y NO sobre la placa del resultado: ahi la
      pantalla ya dice todo lo que tiene que decir.
    */
    assert.match(componente, /function dibujarJugadorDelPartido\(/);
    assert.match(componente, /lienzo\.globalAlpha = 0\.88;/);
    assert.match(componente, /"JUGADOR DEL PARTIDO"/);
    assert.match(componente, /if \(!placaRef\.current\) dibujarJugadorDelPartido\(lienzo, mvpRef\.current/);
    assert.match(componente, /function ponerJugadorDelPartido\(\)/);
    assert.match(componente, /equipo\.players\.find\(\(item\) => String\(item\.number \?\? item\.name\) === mvpJugador\)/);
    assert.match(componente, /"Poner en pantalla"/);
    assert.match(componente, /"Sacar de pantalla"/);
    // Y las dos piezas del mando tienen su estilo.
    assert.match(css, /\.enviar__festejo \{/);
    assert.match(css, /\.enviar__mvp \{/);
    assert.match(css, /\.enviar__mvp-elegir select \{/);
  });

  it("el mando son islas pegadas a los bordes: el medio y la esquina de arriba son del video", () => {
    const css = read("app/transmitir/[id]/enviar.css");

    /*
      LA IDEA QUE TRAJO EL CANAL, DE UNA REFERENCIA QUE LE GUSTO.

      Sus palabras: compacta, previsible y con perspectiva. En la referencia los controles son piezas chicas
      pegadas a los bordes y el MEDIO queda libre para la imagen. Es lo contrario de la franja que teniamos
      debajo del video: esa se comia media pantalla, en un televisor se estiraba de punta a punta y, peor, se
      pisaba con lo que sale al aire -el cartelito de EN VIVO y el resultado se dibujan en la esquina de
      arriba a la izquierda del video, que era justo donde poniamos nuestros controles-.

      Con las islas, las tres cosas se arreglan juntas: el medio queda para la imagen, la esquina de arriba a
      la izquierda no tiene NADA nuestro, y el reparto es el mismo en cualquier pantalla.
    */
    // El mando deja de ser una franja y pasa a ser una capa de pantalla completa (sin interceptar toques).
    assert.match(
      css,
      /\.enviar\.is-vivo \.enviar__mando \{[\s\S]{0,500}display: block;[\s\S]{0,160}background: none;/
    );
    // Arriba a la izquierda, nada nuestro: la barra se corre a la derecha.
    assert.match(
      css,
      /\.enviar\.is-vivo \.enviar__barra--arriba \{[\s\S]{0,200}left: auto;[\s\S]{0,120}right: max\(8px, env\(safe-area-inset-right\)\);/
    );
    // El reloj del partido, debajo de los iconos, tambien a la derecha.
    assert.match(
      css,
      /\.enviar\.is-vivo \.enviar__reloj \{[\s\S]{0,200}right: max\(8px, env\(safe-area-inset-right\)\);/
    );
    // Los dos botones de gol: uno en cada punta del piso.
    assert.match(css, /\.enviar\.is-vivo \.enviar__goles \{[\s\S]{0,400}justify-content: space-between;/);
    /*
      El marcador: pastilla arriba en el medio, como en la referencia.
 
      Ademas de parecerse, tiene una ventaja concreta: arriba a la izquierda esta el cartel que se graba en
      el video y arriba a la derecha los iconos, asi que el medio del techo es el unico lugar que no se pisa
      con nada.
    */
    assert.match(css, /\.enviar\.is-vivo \.enviar__marcador \{[\s\S]{0,200}left: 50%;/);
    assert.match(css, /\.enviar\.is-vivo \.enviar__tanteador \{[\s\S]{0,220}border-radius: 999px;/);
    /*
      Las bolas de gol, con la letra del equipo adentro (+ la del visitante dada vuelta): la bola queda
      contra el borde y el nombre hacia adentro.
    */
    assert.match(css, /\.enviar\.is-vivo \.enviar__gol-bola \{[\s\S]{0,300}border-radius: 50%;/);
    assert.match(css, /\.enviar\.is-vivo \.enviar__gol:last-child \{\s*\n\s*flex-direction: row-reverse;/);
    // Y el marcado tiene que traer la letra, si no la bola queda con el "+" solo.
    const componente = read("components/phone-broadcast.tsx");
    assert.match(componente, /const inicialCasa = nombreCasa\.trim\(\)\.charAt\(0\)\.toUpperCase\(\);/);
    assert.match(componente, /const inicialFuera = nombreFuera\.trim\(\)\.charAt\(0\)\.toUpperCase\(\);/);
    assert.match(componente, /<i>\{inicialCasa\}<\/i>/);
    assert.match(componente, /<i>\{inicialFuera\}<\/i>/);
    /*
      El zoom, en el costado derecho.
 
      OJO CON LA CLASE, que aca me equivoque: el control esta marcado como `.enviar__zoom`, NO como
      `.enviar__control--zoom`. La regla que habia escrito apuntaba a la clase equivocada, asi que no hacia
      nada: el control quedaba suelto al principio de la capa y ocupaba toda la fila de arriba, tapando el
      cartel de EN VIVO y el resultado. Por eso la prueba mira la clase de verdad.
    */
    assert.match(
      css,
      /\.enviar\.is-vivo \.enviar__zoom \{[\s\S]{0,240}right: max\(8px, env\(safe-area-inset-right\)\);/
    );
    assert.doesNotMatch(css, /\.enviar\.is-vivo \.enviar__control--zoom \{/);
    // Y es VERTICAL, como en la referencia, girando el deslizador: la tecnica que anda en cualquier telefono.
    assert.match(css, /\.enviar\.is-vivo \.enviar__zoom input\[type="range"\] \{[\s\S]{0,120}transform: rotate\(-90deg\);/);
    // Sin las propiedades nuevas de deslizadores verticales: no estan en todos los navegadores. (La regla,
    // no el comentario: el comentario las nombra justamente para explicar por que no se usan.)
    assert.doesNotMatch(css, /-webkit-appearance: slider-vertical/);
    assert.doesNotMatch(css, /writing-mode: vertical/);
    // Los signos + y − de la referencia, dibujados con CSS.
    assert.match(css, /\.enviar\.is-vivo \.enviar__zoom::before \{ content: "\+"; \}/);
    assert.match(css, /\.enviar\.is-vivo \.enviar__zoom::after \{ content: "−"; \}/);
    assert.match(
      css,
      /\.enviar\.is-vivo \.enviar__control--cortar \{[\s\S]{0,140}left: max\(10px, env\(safe-area-inset-left\)\);/
    );
    assert.match(
      css,
      /\.enviar\.is-vivo \.enviar__control--final \{[\s\S]{0,140}right: max\(10px, env\(safe-area-inset-right\)\);/
    );
    /*
      La barra de abajo se desarma con `display: contents` para que cada control se vaya a su isla. Ojo con
      esto: al desarmarse, sus botones dejan de ser hijos directos del mando y pierden el `pointer-events`
      que los hace tocables. Por eso se les devuelve explicito: sin esa linea, el zoom y cortar quedan
      dibujados pero muertos al tacto.
    */
    assert.match(css, /\.enviar\.is-vivo \.enviar__barra--abajo \{\s*\n\s*display: contents;/);
    assert.match(
      css,
      /\.enviar\.is-vivo \.enviar__barra--abajo \.enviar__control \{[\s\S]{0,140}pointer-events: auto;/
    );
    // Y con las islas, la vista previa vuelve a ocupar la pantalla entera (reemplaza la ventana 16:9).
    assert.match(
      css,
      /@media \(min-width: 1000px\) \{[\s\S]{0,500}\.enviar\.is-vivo \.enviar__cuadro \{[\s\S]{0,220}aspect-ratio: auto;/
    );
  });

  it("en pantalla grande (televisor) los controles no se estiran ni se pisan con el video", () => {
    const css = read("app/transmitir/[id]/enviar.css");

    /*
      LO QUE SE VIO EN EL TELEVISOR.

      El canal abrio la pantalla en un televisor -una de las formas de transmitir- y la encontro desarmada:
      los controles repartidos de punta a punta de 1920 px ("cortar" en una punta, "acercar" en la otra, el
      marcador pisado con la barra de arriba) y, ademas, lo que SALE AL AIRE se dibuja proporcional al video,
      asi que en una pantalla grande el cartelito de EN VIVO y el resultado quedaban justo debajo de los
      controles.

      La solucion tiene dos partes: la barra de arriba y el mando se centran con un tope de ancho, y la vista
      previa pasa a ser una ventana de 16:9 debajo de la barra. Asi cada cosa tiene su franja.
    */
    assert.match(css, /@media \(min-width: 1000px\)/);
    assert.match(
      css,
      /\.enviar__barra,\s*\n\s*\.enviar__mando \{[\s\S]{0,160}width: min\(100%, 1120px\);[\s\S]{0,80}transform: translateX\(-50%\);/
    );
    // La vista previa, como ventana 16:9: debajo de la barra y sin recortar el cuadro.
    assert.match(css, /\.enviar\.is-vivo \.enviar__cuadro \{[\s\S]{0,60}top: calc\(56px \+ env\(safe-area-inset-top\)\);/);
    assert.match(css, /\.enviar\.is-vivo \.enviar__cuadro \{[\s\S]{0,260}aspect-ratio: 16 \/ 9;/);
    assert.match(css, /\.enviar\.is-vivo \.enviar__video \{[\s\S]{0,60}width: 100%;\s*\n\s*height: 100%;/);
  });

  it("el acercar sin la tarjeta redonda, el tiempo en un solo lugar y las salidas claras al terminar", () => {
    const componente = read("components/phone-broadcast.tsx");
    const css = read("app/transmitir/[id]/enviar.css");

    /*
      LO QUE EL CANAL CORRIGIO DESPUES DE TRANSMITIR CON ESTA CARA.

      "Ese circulo grande de acercar lo veo innecesario": el control habia quedado con una tarjeta redonda
      enorme. La causa de fondo: la regla base del control es `display: grid` con cuatro columnas, asi que
      pedirle `flex-direction: column` en el bloque de las islas NO hacia nada -seguia siendo una fila ancha-
      y encima el borde redondeado la convertia en un circulo. Ahora es una columna de verdad y sin tarjeta.
    */
    assert.match(css, /\.enviar\.is-vivo \.enviar__zoom \{[\s\S]{0,200}display: flex;/);
    assert.match(css, /\.enviar\.is-vivo \.enviar__zoom \{[\s\S]{0,600}border-radius: 0;[\s\S]{0,120}background: none;/);
    // El texto "Acercar" se va; queda el icono, el valor y los signos.
    assert.match(css, /\.enviar\.is-vivo \.enviar__zoom > span \{\s*\n\s*display: none;/);
    // El orden en la columna: icono, valor, +, la barra, −.
    assert.match(css, /\.enviar\.is-vivo \.enviar__zoom > svg \{[\s\S]{0,40}order: 1;/);
    assert.match(css, /\.enviar\.is-vivo \.enviar__zoom input\[type="range"\] \{[\s\S]{0,40}order: 4;/);

    /*
      EL TIEMPO, EN UN SOLO LUGAR.

      Estaba en el cartel que se graba en el video (arriba a la izquierda) y en el mando. El canal pidio
      dejar el de arriba: el mando queda solo con el estado del reloj y lo que se esta subiendo.
    */
    assert.doesNotMatch(componente, /<span>\{overlayRelojTexto/);
    assert.match(componente, /ACA YA NO VA EL TIEMPO, SOLO EL ESTADO\./);

    /*
      LAS SALIDAS AL TERMINAR, EN PALABRAS DEL QUE FILMA.

      El canal toco "seguir" y la placa del resultado se quedo tapando la camara: "no se ve la camara". La
      salida que sigue tiene que prometer y CUMPLIR que la camara vuelve, y la otra tiene que cortar en el
      acto. Cada boton lo dice con su titulo y su explicacion.
    */
    assert.match(componente, /Seguir filmando el festejo/);
    assert.match(componente, /Vuelve la cámara y tenés 10 minutos más/);
    assert.match(componente, /Cortar ahora/);
    assert.match(componente, /Se termina la transmisión/);
    // Y el boton "Seguir al aire" se fue: prometia seguir al aire sin devolver la imagen. (Se mira el
    // marcado -el texto del boton-, no los comentarios, que lo nombran para explicar por que no esta.)
    assert.doesNotMatch(componente, />\s*Seguir al aire\s*</);
    assert.match(css, /\.enviar\.is-vivo \.enviar__cierre-acciones button \{/);

    // El reloj con su boton: empezar y terminar, como se habla.
    assert.match(componente, /"Empezar el 1er tiempo" : "Empezar el 2do tiempo"/);
    assert.match(componente, /"Terminar el 1er tiempo"/);
    assert.match(componente, /"Terminar el partido"/);
    // El texto viejo del boton se fue (el comentario lo nombra para explicar el cambio, por eso se mira la
    // forma en que estaba escrito en el boton).
    assert.doesNotMatch(componente, /\? "Final del 2do tiempo"/);
    assert.doesNotMatch(componente, /«Final del 2do tiempo»/);
  });

  it("cada cosa en su zona, y las salidas del resultado siempre a la vista", () => {
    const componente = read("components/phone-broadcast.tsx");
    const css = read("app/transmitir/[id]/enviar.css");

    /*
      LAS DOS FOTOS QUE MANDO EL CANAL.

      Foto 1 (la pantalla en vivo): "el boton de finalizar partido se ve encima de la parte de hacer zoom", y
      en el techo aparecian cosas que confundian -entre ellas "una flechita de volver" (era deshacer) mezclada
      con compartir, el ojo y pantalla completa-.

      Foto 2 (el final del partido): "no se ve el boton Seguir filmando ni el festejo". La causa era doble: el
      boton vivia adentro del bloque de la cuenta atras -asi que desaparecia con ella- y, si la transmision ya
      se habia cortado, tampoco volvia la camara al retomar.

      Lo que se fija aca es el reparto y las dos correcciones de fondo.
    */
    // 1. DESHACER SE VA DEL TECHO. Estaba al lado del resultado y se leia como un boton de volver; ahora
    //    tiene su lugar abajo, al medio, con la palabra escrita.
    assert.match(componente, /className="enviar__deshacer"/);
    assert.match(css, /\.enviar\.is-vivo \.enviar__deshacer \{[\s\S]{0,200}left: 50%;/);
    // Y con su palabra escrita; al tocarlo, la misma palabra pasa a ser la pregunta.
    assert.match(componente, /\{confirmarDeshacer \? "¿Seguro que querés deshacer el resultado\?" : "Deshacer"\}/);
    // Y ya no esta adentro del marcador: el marcador es solo el resultado.
    const marcador = componente.slice(
      componente.indexOf('<div className="enviar__marcador">'),
      componente.indexOf('<div className="enviar__deshacer">')
    );
    assert.doesNotMatch(marcador, /enviar__control--undo/);

    /*
      2. DOS COSAS DISTINTAS CON EL MISMO NOMBRE.
 
      El cronometro de la transmision y el reloj del partido compartian la clase `enviar__reloj`, asi que las
      reglas que movian uno movian al otro y terminaban encima. Ahora el cronometro vive adentro del cartel de
      EN VIVO, con su propia clase.
    */
    assert.match(componente, /className="enviar__aire"/);
    assert.doesNotMatch(componente, /<span className="enviar__reloj">\{relojDe/);
    assert.match(css, /\.enviar\.is-vivo \.enviar__vivo em \{/);

    /*
      3. EL ACERCAR NO LLEGA HASTA EL BOTON DE FINALIZAR.
 
      Se acorto la barra y se subio el conjunto (42% del alto) para que termine antes de los 278 px donde
      arranca el pill de "Finalizar partido" en la pantalla mas apretada (412 px de alto). Las cuentas estan
      escritas en el CSS.
    */
    assert.match(css, /\.enviar\.is-vivo \.enviar__zoom \{[\s\S]{0,60}top: 42%;/);
    assert.match(css, /\.enviar\.is-vivo \.enviar__zoom input\[type="range"\] \{[\s\S]{0,60}width: 92px;/);
    assert.match(css, /@media \(max-height: 430px\)/);

    // 4. LA ACCION DEL PARTIDO, EN EL MEDIO DEL PISO (es lo que mas se toca).
    assert.match(css, /\.enviar\.is-vivo \.enviar__reloj \{[\s\S]{0,240}left: 50%;/);
    /*
      ...y en su propio renglon, no compartiendo el borde con la fila de los botones de gol.
      Estaba en `bottom: max(14px, ...)`, el mismo borde que los goles: los nombres de los equipos -que
      salen hacia el medio- tapaban la mitad de abajo de la pastilla, justo donde esta el boton. El canal lo
      reporto como "no estan todos los comandos". Ver la prueba del boton de empezar/terminar el tiempo.
    */
    assert.match(
      css,
      /\.enviar\.is-vivo \.enviar__reloj \{[\s\S]{0,1800}bottom: calc\(max\(14px, env\(safe-area-inset-bottom\)\) \+ 80px\);/
    );

    /*
      5. LAS SALIDAS DEL RESULTADO, FUERA DE LA CUENTA ATRAS.
 
      Adentro desaparecian con ella, y el que filma se quedaba sin ninguna forma de seguir filmando el
      festejo: "no se ve el boton Seguir filmando ni el festejo".
    */
    assert.match(componente, /LAS DOS SALIDAS, SIEMPRE A LA VISTA\./);
    assert.match(componente, /<div className="enviar__cierre">\s*\n\s*\{cierreEnSegundos !== null \? \(/);
    assert.match(componente, /Seguir filmando el festejo/);
    assert.match(componente, /Cortar ahora/);

    // 6. Y al volver a salir al aire despues del resultado, se levanta la placa: la camara es lo que se ve.
    assert.match(componente, /SI SE VUELVE A SALIR AL AIRE DESPUES DEL RESULTADO, LA CAMARA ES LO QUE SE VE\./);
    assert.match(componente, /if \(placaRef\.current\) \{\s*\n\s*placaRef\.current = null;/);
  });

  it("los huecos no se comen los toques y los paneles no tapan el techo", () => {
    const css = read("app/transmitir/[id]/enviar.css");

    /*
      LO QUE ENCONTRO LA AUDITORIA DE LA CAPA DE CONTROLES (clase por clase, midiendo las cajas).

      1. EL BOTON DE EMPEZAR/TERMINAR EL TIEMPO NO RESPONDIA. `enviar__goles` es un contenedor absoluto que
         ocupa todo el ancho con `space-between`: las bolas en las puntas y el medio vacio. Ese hueco
         heredaba `pointer-events: auto` y, como los goles se pintan despues de la tarjeta del reloj, quedaba
         encima: 280x64 px de boton tapados por un hueco que no hace nada. De ahi el "no funciona nada".

      2. LOS PANELES TAPABAN LOS ICONOS DEL TECHO: `final`, `desfasaje` y `autor` no tenian `position` en
         vivo, asi que caian como bloques arriba y a todo el ancho, desde la esquina.

      La regla general que queda escrita: los CONTENEDORES no interceptan toques, las PIEZAS si.
    */
    assert.match(
      css,
      /\.enviar\.is-vivo \.enviar__goles,\s*\n\s*\.enviar\.is-vivo \.enviar__pista,\s*\n\s*\.enviar\.is-vivo \.enviar__marcador \{\s*\n\s*pointer-events: none;/
    );
    assert.match(
      css,
      /\.enviar\.is-vivo \.enviar__gol,\s*\n\s*\.enviar\.is-vivo \.enviar__gol \* \{\s*\n\s*pointer-events: auto;/
    );
    assert.match(css, /\.enviar\.is-vivo \.enviar__deshacer \{\s*\n\s*pointer-events: none;/);
    assert.match(css, /\.enviar\.is-vivo \.enviar__deshacer button \{\s*\n\s*pointer-events: auto;/);

    assert.match(
      css,
      /\.enviar\.is-vivo \.enviar__final,\s*\n\s*\.enviar\.is-vivo \.enviar__desfasaje,\s*\n\s*\.enviar\.is-vivo \.enviar__autor \{[\s\S]{0,240}position: absolute;/
    );
    assert.match(
      css,
      /\.enviar\.is-vivo \.enviar__final,\s*\n\s*\.enviar\.is-vivo \.enviar__desfasaje,\s*\n\s*\.enviar\.is-vivo \.enviar__autor \{[\s\S]{0,420}max-height: calc\(100dvh - 104px\);[\s\S]{0,140}overflow-y: auto;/
    );
    // Con fondo propio: la placa que se graba en el video es oscura y con el escudo, y la tarjeta tiene que
    // leerse encima.
    assert.match(css, /\.enviar\.is-vivo \.enviar__final \{\s*\n\s*background: rgba\(8, 12, 18, \.97\);/);
    // El aviso de girar, debajo del marcador: los dos van centrados arriba y se pisaban.
    assert.match(
      css,
      /\.enviar\.is-vivo \.enviar__gira \{\s*\n\s*top: calc\(max\(8px, env\(safe-area-inset-top\)\) \+ 58px\);/
    );
    // El guion del resultado, visible sobre la pastilla clara.
    assert.match(css, /\.enviar\.is-vivo \.enviar__tanteador i \{\s*\n\s*color: rgba\(255, 255, 255, \.78\);/);

    // Y las dos reglas muertas que marco la auditoria se fueron.
    assert.doesNotMatch(css, /\.enviar__marcador \.enviar__control--undo \{/);
    // (Con `^` adelante: la regla suelta -la que sobraba-. Las que van con `.enviar.is-apaisado` adelante
    // si valen, son otra cosa.)
    assert.doesNotMatch(css, /^\.enviar__reloj-tiempo span \{/m);
  });

  it("deshacer pregunta antes, y lo que no sirve no esta en pantalla", () => {
    const componente = read("components/phone-broadcast.tsx");
    const css = read("app/transmitir/[id]/enviar.css");

    /*
      LO QUE PIDIO EL CANAL.

      1. QUE DESHACER PREGUNTE. Es un cambio en un resultado que ya se esta viendo en el canal, asi que se
         toca una vez para preguntar -"seguro que queres deshacer el resultado"- y otra para hacerlo. Como
         las demas confirmaciones, la pregunta se olvida sola a los cuatro segundos: no puede quedar armada
         esperando un roce.

      2. DINAMISMO: "botones que si se pueden utilizar estan, y los que no se deben utilizar desaparecen
         porque no son utiles". Con el partido terminado se van los botones de gol, el reloj con su boton,
         deshacer, la ayuda y "Finalizar partido" (ya se finalizo). Y deshacer tampoco esta cuando no hay
         ningun gol para deshacer.

         Es al reves de dejarlos grises: un boton apagado ocupa lugar, se toca de gusto y no dice nada.
    */
    assert.match(componente, /const \[confirmarDeshacer, setConfirmarDeshacer\] = useState\(false\);/);
    assert.match(componente, /async function pedirDeshacer\(\)/);
    assert.match(componente, /if \(!confirmarDeshacer\) \{\s*\n\s*setConfirmarDeshacer\(true\);/);
    assert.match(componente, /onClick=\{\(\) => void pedirDeshacer\(\)\}/);
    assert.match(componente, /\{confirmarDeshacer \? "¿Seguro que querés deshacer el resultado\?" : "Deshacer"\}/);
    assert.match(componente, /enviar__control--undo\$\{confirmarDeshacer \? " is-confirmando" : ""\}/);
    assert.match(componente, /window\.setTimeout\(\(\) => setConfirmarDeshacer\(false\), 4000\)/);
    assert.match(css, /\.enviar\.is-vivo \.enviar__control--undo\.is-confirmando \{/);

    // Las clases de estado que pone el componente...
    assert.match(componente, /\$\{puedeDeshacer \? "" : " sin-deshacer"\}/);
    // ...y las reglas que esconden lo que no se puede usar.
    assert.match(css, /DINAMISMO: LO QUE NO SE PUEDE USAR, NO ESTA\./);
    assert.match(css, /\.enviar\.sin-deshacer \.enviar__deshacer \{\s*\n\s*display: none;/);
    const bloque = css.slice(css.indexOf("DINAMISMO: LO QUE NO SE PUEDE USAR"));
    for (const clase of [
      ".enviar__goles",
      ".enviar__reloj",
      ".enviar__deshacer",
      ".enviar__pista",
      ".enviar__control--final"
    ]) {
      assert.ok(bloque.includes(".enviar.is-final " + clase), "con el partido terminado falta esconder " + clase);
    }
  });

  it("el boton de empezar/terminar el tiempo no comparte el borde con los botones de gol", () => {
    const componente = read("components/phone-broadcast.tsx");
    const css = read("app/transmitir/[id]/enviar.css");

    /*
      "NO FUNCIONA, EMPIEZA OTRO PARTIDO Y NO ESTAN TODOS LOS COMANDOS."

      El comando estrella -empezar el 1er tiempo, terminarlo- ESTABA en la pantalla, pero no se veia. En la
      pantalla al aire, la pastilla del reloj y la fila de los botones de gol compartian EL MISMO borde de
      abajo:

        .enviar.is-vivo .enviar__reloj  { bottom: max(14px, ...); }
        .enviar.is-vivo .enviar__goles  { bottom: max(14px, ...); }

      Y esa fila es ancha: las dos bolas van en las puntas y los NOMBRES de los equipos salen hacia el medio
      -hasta 46vw cada uno-. La pastilla del reloj -hasta 280px en horizontal- caia debajo de esos nombres,
      que la tapaban justo donde esta el boton, que es el ultimo elemento de la pastilla.

      La prueba fija las dos mitades del arreglo: que las dos cosas NO vuelvan a compartir el borde, y que
      el deshacer siga quedando arriba de la accion del partido.
    */
    // Con `lastIndexOf`: la pantalla al aire tiene DOS reglas del reloj (una vieja arriba a la derecha y la
    // definitiva abajo), y la que manda es la ultima.
    const bloqueReloj = css.slice(
      css.lastIndexOf(".enviar.is-vivo .enviar__reloj {"),
      css.indexOf(".enviar.is-vivo .enviar__reloj-tiempo")
    );
    const bloqueGoles = css.slice(css.indexOf(".enviar.is-vivo .enviar__goles {"), css.indexOf(".enviar.is-vivo .enviar__gol {"));
    // Se toma el bloque desde la PRIMERA regla del deshacer (la que le da la posicion) y se corta por largo:
    // mas abajo hay otra regla del mismo selector -la de los toques-, y usarla de ancla dejaria afuera la
    // posicion que es lo que se quiere fijar.
    const desdeDeshacer = css.indexOf(".enviar.is-vivo .enviar__deshacer {");
    const bloqueDeshacer = css.slice(desdeDeshacer, desdeDeshacer + 400);

    // La fila de goles sigue pegada al borde del piso.
    assert.match(bloqueGoles, /bottom: max\(14px, env\(safe-area-inset-bottom\)\);/, "la fila de goles va al piso");
    // Y la accion del partido, NO: tiene su propio renglon, arriba de los goles.
    assert.match(bloqueReloj, /bottom: calc\(max\(14px, env\(safe-area-inset-bottom\)\) \+ 80px\);/, "el reloj tiene que subir por encima de los botones de gol");
    assert.ok(
      !/bottom: max\(14px, env\(safe-area-inset-bottom\)\);/.test(bloqueReloj),
      "el reloj no puede volver a compartir el borde con la fila de gol: ahi se tapaba el boton"
    );
    // El deshacer acompaña: siempre arriba de la accion del partido.
    assert.match(bloqueDeshacer, /bottom: calc\(max\(14px, env\(safe-area-inset-bottom\)\) \+ 176px\);/);
    // Y el boton sigue siendo uno solo, el que toca en ese momento (no volvieron los dos juntos).
    assert.match(componente, /className="enviar__control enviar__control--inicio"/);
    assert.match(componente, /enviar__control enviar__control--entretiempo/);
  });
});

describe("la placa del gol dice el puesto, y se pinta dorada en el hat trick", () => {
  /*
    EL PEDIDO DEL CANAL

    "La card del jugador con la imagen del jugador, el gol que hizo, la posicion... y cuando hace un hat
    trick, esa card deberia tener un color dorado y decir hat trick."

    LA POSICION YA ESTABA: NO LLEGABA.

    `team_members.position` se guarda desde el primer dia, y la ficha del jugador de la app ya la mostraba
    ("ARQ · ARQUERO"). Pero el plantel que viaja a la transmision se armaba con numero, nombre y foto: la
    posicion no se leia siquiera. Por eso aca no se agrega ninguna columna ni ninguna pantalla de carga: se
    agrega a la consulta, al tipo y al plantel. La base ya la tenia.
  */
  it("el puesto viaja del plantel a la placa por un solo traductor", () => {
    const overlay = read("lib/live-overlay.ts");
    const fichas = read("lib/share-card-renderers.ts");
    const componente = read("components/phone-broadcast.tsx");

    // Se lee de la base (que ya la tenia) y viaja en el tipo.
    assert.match(overlay, /\.select\(\s*"team_id,display_name,alias,jersey_number,role,position,photo_url,avatar_url,card_photo_url,goals,yellow_cards,red_cards"\s*\)/);
    assert.match(overlay, /position: string \| null;/);
    assert.match(overlay, /position: string;/);
    assert.match(overlay, /position: playerPositionCode\(member\)/);

    // Una sola traduccion, compartida por la ficha de la app y por la placa del gol.
    assert.match(overlay, /import \{ playerPositionCode \} from "\.\/player-position\.ts";/);
    assert.match(fichas, /import \{ playerPositionCode \} from "@\/lib\/player-position";/);
    assert.ok(
      !/^function playerPositionCode/m.test(fichas),
      "el traductor de puestos no puede volver a estar duplicado: tiene que quedar uno solo, en lib/player-position"
    );

    // Y la placa lo muestra: en la etiqueta, donde el ancho se acomoda solo.
    assert.match(componente, /puesto: jugador\?\.position \?\? ""/);
    assert.match(read("lib/gol-tarjeta.ts"), /const lineaPuesto = \[gol\.puesto\.trim\(\),/);
  });

  it("el hat trick se cuenta y se pinta entero de dorado", () => {
    const componente = read("components/phone-broadcast.tsx");

    // Se cuenta en el telefono, sobre los goles del partido que ya estan guardados con su autor.
    assert.match(componente, /delJugador: jugador \? previos \+ 1 : 0/);
    assert.match(read("lib/gol-tarjeta.ts"), /const hatTrick = gol\.delJugador >= 3;/);
    // La etiqueta cambia: deja de decir de que club es -eso ya lo dice el escudo- y dice lo que paso.
    assert.match(componente, /const titulo = entrando \? Math\.max\(0, \(fase - 0\.62\) \/ 0\.38\) : Math\.max\(0, 1 - fase \/ 0\.4\);/);
    assert.match(read("lib/gol-tarjeta.ts"), /const chipTexto = hatTrick \? "HAT TRICK" : "GOL";/);
    // Y la tarjeta, entera: fondo dorado y el borde un poco mas marcado.
    assert.match(read("lib/gol-tarjeta.ts"), /fondo\.addColorStop\(0, "#16202e"\);/);
    assert.match(read("lib/gol-tarjeta.ts"), /lienzo\.strokeStyle = hatTrick \? "rgba\(255, 213, 86, \.95\)" : holo;/);
    // El borde dorado del hat trick ya quedo pedido arriba, sobre la pieza que lo dibuja.
  });

  it("el conteo depende de un orden: se canta ANTES de firmar el gol", () => {
    const componente = read("components/phone-broadcast.tsx");

    /*
      Esto no es un detalle: es la mitad de la cuenta.

      `cantarGol` cuenta los goles que YA estan en la lista y suma uno -el que se esta cantando-. Eso solo da
      bien si el gol que se canta TODAVIA no quedo firmado con su autor. Si algun dia alguien mueve el
      firmado antes del canto, el hat trick pasaria a contar cuatro, y se veria en el tercer gol: la placa
      dorada no saldria nunca.
    */
    const elegir = componente.slice(componente.indexOf("function elegirAutor"));
    const canta = elegir.indexOf("cantarGol(autorDe, jugador)");
    const firma = elegir.indexOf("ultimo.nombre = jugador.name");
    assert.ok(canta > -1 && firma > -1, "tienen que estar los dos: el canto y el firmado");
    assert.ok(canta < firma, "primero se canta y despues se firma: la cuenta de goles depende de ese orden");
  });
});

describe("la repeticion instantanea", () => {
  const componente = read("components/phone-broadcast.tsx");

  /**
   * LO QUE PIDE UNA REPETICION DE TELEVISION.
   *
   * Que vuelva a mostrar la jugada que acaba de pasar, sin que se note el salto entre el vivo y el video. Se
   * arma con lo que YA salio al canal -lo que la pantalla fue dibujando-, asi que la jugada del gol esta
   * adentro sin que nadie tenga que marcar nada.
   */
  it("graba lo que sale al aire en tramos COMPLETOS, y los encadena", () => {
    /*
      LA DIFERENCIA QUE HACE QUE FUNCIONE.

      La primera version grababa una sola tirada y despues pegaba los pedazos en un archivo. No sirve: un
      archivo armado con pedazos pegados sale SIN DURACION y sin indices, y el navegador no lo reproduce -quedo
      en pantalla negra-. Ahora cada tramo se cierra como archivo ENTERO, con su propia cabecera, y la
      repeticion se arma encadenando tramos con `MediaSource`.
    */
    assert.match(componente, /const repeticionAntesSegundos = 9;/);
    // Dos segundos de cierre: lo justo para que el corte no sea seco. Con seis, la repeticion volvia a mostrar
    // el festejo que ya se habia visto en vivo.
    // Cuatro segundos de cierre: con dos, el gol quedaba pegado al final del clip y se cortaba justo. Y como la
    // repeticion se pasa a 0,75x, el margen tiene que estar en el material, no se puede estirar al aire.
    assert.match(componente, /const repeticionDespuesSegundos = 4;/);
    // La cortina de la repeticion: el logotipo chocando contra el lente, 1,4 segundos al entrar y al salir.
    assert.match(componente, /const repeticionGolpeMs = 1400;/);
    /*
      LAS MARCAS DE LA CORTINA, QUE ES LO QUE HACE QUE EL CORTE NO SE VEA.

      El cambio de imagen -del vivo a la repeticion y de la repeticion al vivo- pasa JUSTO CUANDO EL LOGOTIPO
      TAPA EL CUADRO, nunca antes. Por eso el corte es invisible: no queda nada que ver.
    */
    assert.match(componente, /const medioChoque = repeticionGolpeMs \/ 2;/);
    assert.match(componente, /const entradaMedio = ahora \+ medioChoque;/);
    assert.match(componente, /const salidaMedio = entradaMedio \+ clipMs;/);
    assert.match(componente, /salidaInicio: salidaMedio - medioChoque,/);
    assert.match(componente, /const repeticionGuardaMs = 30 \* 1000;/);
    // Cinco segundos por tramo: los empalmes se ven, asi que cuantos menos mejor (ver el comentario del
    // archivo). Y la calidad dicha a mano, o la repeticion sale pixelada.
    assert.match(componente, /const repeticionTramoMs = 5000;/);
    assert.match(componente, /const repeticionBits = 2_500_000;/);
    assert.match(componente, /videoBitsPerSecond: repeticionBits/);
    assert.match(componente, /const repeticionVelocidad = 0\.75;/);
    /*
      SE GRABA LA CAMARA LIMPIA, NO LO QUE SALE AL CANAL.

      Antes se grababa el canvas -lo que salia al aire- y por eso la repeticion volvia a mostrar la tarjeta del
      goleador y la publicidad que se acababan de ver. La repeticion es la IMAGEN LIMPIA, como en television, y
      los graficos se dibujan en vivo por encima. Va sin audio: la repeticion es muda.
    */
    assert.match(componente, /arrancarGrabacion\(new MediaStream\(camara\.getVideoTracks\(\)\)\);/);
    assert.doesNotMatch(componente, /arrancarGrabacion\(salida\);/);
    // Cada tramo se cierra entero y el que sigue se abre enseguida.
    assert.match(componente, /const dato = new Blob\(pedazos, \{ type: tipoDeRepeticionRef\.current \}\);/);
    assert.match(componente, /if \(grabadorRef\.current === grabador\) abrirTramo\(\);/);
    /*
      Y SE PASAN UNO DETRAS DEL OTRO, NO PEGADOS CON `MediaSource`.

      Se probo pegarlos con `MediaSource` -que los uniria sin ningun parpadeo- y AL AIRE no aguanta: pega el
      primer tramo y despues el navegador suelta el pegote, con este error textual medido en el telefono
      durante un partido: "InvalidStateError: This SourceBuffer has been removed from the parent media source".
      Con eso la repeticion no llegaba a armarse nunca. Uno detras del otro anda siempre.
    */
    assert.match(componente, /const url = URL\.createObjectURL\(tramos\[indice\]\.dato\);/);
    assert.match(componente, /video\.onended = \(\) => \{ indice \+= 1; siguiente\(\); \};/);
    assert.doesNotMatch(componente, /addSourceBuffer/);
    // El video tiene que tener cuadros antes de que la pantalla lo dibuje: si no, se dibuja un cuadro vacio.
    assert.match(componente, /function esperarCuadros\(video: HTMLVideoElement\)/);
    assert.match(componente, /await esperarCuadros\(video\);/);
    // Y lo que fallaba no puede volver: nada de armar el archivo pegando pedazos.
    assert.doesNotMatch(componente, /new Blob\(\[cabecera/);
    assert.doesNotMatch(componente, /cabeceraRef/);
  });

  it("el gol dispara la repeticion solo, y sale cuando el festejo ya paso", () => {
    /*
      El que filma toca "gol" y no hace nada mas. La jugada y el festejo salen del momento del toque: los
      segundos de antes son la jugada y los de despues son el cierre. Y sale DESPUES del cierre, no en el
      instante del gol: primero se canta el gol.
    */
    assert.match(componente, /marcarGolParaRepetir\(\);/);
    /*
      CADA GOL TIENE SU REPETICION: LOS QUE ESPERAN SON UNA COLA, NO UNA CASILLA.

      Era `golPendienteRef.current = Date.now()` -una sola casilla- y cada gol la PISABA sin preguntar.
      Si entraba otro gol antes de que saliera la repeticion del primero, el momento del primero se
      perdia y ese gol se quedaba sin repeticion. Y no se notaba: la repeticion del segundo mira 9
      segundos hacia atras, asi que muchas veces los muestra a los dos juntos y parece que salio todo.
      Lo pidio el canal: "que la repeticion funcione para todos los goles". Lo encontro la revision del
      2026-10-05, leyendo el codigo.
    */
    assert.match(componente, /golesPendientesRef\.current\.push\(\{ gol: Date\.now\(\), tramos: null \}\);/);
    assert.match(componente, /const pendiente = golesPendientesRef\.current\[0\];/);
    assert.match(componente, /golesPendientesRef\.current\.shift\(\);/);
    // La casilla vieja no puede volver: si vuelve, vuelve el gol sin repeticion.
    assert.doesNotMatch(componente, /golPendienteRef/);
    // El plazo del gol se calcula UNA vez -`vencido`- y sirve para las dos cosas: apartar el
    // clip cuando la ventana esta entera, y cerrar la ventana en el gol mas cuatro.
    assert.match(componente, /const vencido = pendiente\.gol \+ repeticionDespuesSegundos \* 1000;/);
    assert.match(componente, /if \(pendiente\.tramos && !repeticion\) \{/);
    /*
      Y EL CIERRE NO SE ESTIRA CON LA ESPERA.

      El final del material que se pasa es `gol + 4`, no el momento en que la repeticion alcanza a salir.
      Si el gol tuvo que esperar a que terminara otra repeticion, sin este tope la espera se sumaria al
      cierre: tres goles seguidos darian casi un minuto de repeticion. En el caso normal es exactamente
      lo mismo -sale apenas se cumple el plazo, asi que `ahora` ya es `gol + 4`-, por eso no cambia nada
      de lo que se ve hoy.
    */
    assert.match(componente, /const hasta = Math\.min\(ahora, vencido\);/);
    assert.match(componente, /void pasarRepeticion\(pendiente\.gol - repeticionAntesSegundos \* 1000, hasta, tramos\);/);
    // Y al cortar la grabacion la cola se vacia: un gol del partido anterior no puede salir en el que sigue.
    assert.match(componente, /golesPendientesRef\.current = \[\];/);
    // Y tambien se puede pasar a mano, para una jugada que no es gol.
    assert.match(componente, /await pasarRepeticion\(ahora - repeticionAntesSegundos \* 1000, ahora\);/);
  });

  it("el golpe de marca entra ultimo, y la repeticion ocupa el lugar del vivo", () => {
    // El logotipo chocando contra la pantalla: es la cortina que tapa el corte.
    assert.match(componente, /function dibujarBumperGolpe\(/);
    // La cortina entra al empezar y vuelve a entrar al terminar: con el mismo movimiento, al reves.
    assert.match(componente, /if \(ahora < cortina\.entradaMedio\) \{/);
    assert.match(componente, /else if \(ahora >= cortina\.salidaInicio && ahora < cortina\.fin\) \{/);
    assert.match(componente, /dibujarBumperGolpe\(lienzo, logo, ancho, alto, \(ahora - cortina\.golpe\) \/ \(cortina\.entradaMedio - cortina\.golpe\)\);/);
    // Y la imagen de la repeticion ocupa el cuadro solo entre los dos tapados.
    assert.match(componente, /dibujarCamara\(lienzo, mostrandoRepeticion && repeticion \? repeticion\.video : video, ancho, alto\);/);
    // Y cuando el video termina, vuelve el vivo solo.
    assert.match(componente, /repeticionRef\.current = null;\s*setRepetiendo\(false\);/);
  });

  it("el boton dice su estado, y el que filma sigue viendo la camara", () => {
    assert.match(componente, /className=\{`enviar__repetir\$\{repetiendo \? " is-activa" : ""\}`\}/);
    assert.match(componente, /disabled=\{!puedeRepetir \|\| repetiendo\}/);
    assert.match(componente, /onClick=\{\(\) => void repetir\(\)\}/);
    assert.match(componente, /repetiendo \? "Repitiendo…" : "Repetición"/);

    /*
      LA VISTA DEL QUE FILMA.

      Las dos piezas dicen cosas distintas: el canvas es lo que ve la gente en el canal -el cartel, la
      publicidad, la tarjeta del gol, la repeticion- y la camara cruda es la cancha limpia. El que filma mira
      la camara: si mirara el canvas, durante una repeticion se quedaria viendo lo que ya paso en vez de lo
      que pasa enfrente, y se perderia el festejo.
    */
    assert.match(componente, /<video className="enviar__camara" ref=\{videoRef\} playsInline muted \/>/);
    assert.doesNotMatch(componente, /style=\{\{ display: "none" \}\} \/>/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar__camara \{[\s\S]*?object-fit: contain;/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar__repetir \{/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar__repetir\.is-activa \{/);
  });

  it("la camara no se pone por encima del mando: el que filma no puede quedarse sin botones", () => {
    /*
      ESTO YA PASO, Y POR ESO QUEDA FIJADO.

      La camara cruda se puso adelante del canvas para que el que filma vea la cancha limpia. Pero se le agrego
      un `z-index: 1`, y el mando del operador no vive al lado del cuadro: vive ENCIMA (pegado abajo, con
      `pointer-events: none` y sus hijos en `auto`). Con ese `z-index`, la camara se dibujaba por encima del
      mando y el que filma se quedaba sin un solo boton a la vista: no podia marcar goles.

      La regla: la camara va adelante del canvas y NADA mas. El orden del HTML ya deja el mando arriba (viene
      despues del cuadro), asi que la camara no lleva `z-index` ni ningun hermano del cuadro lo lleva.
    */
    const css = read("app/transmitir/[id]/enviar.css");
    const desde = css.indexOf(".enviar__camara {");
    assert.ok(desde > 0, "no encuentro la regla de la camara");
    const reglaCamara = css.slice(desde, css.indexOf("}", desde));
    assert.doesNotMatch(reglaCamara, /z-index/, "la camara no puede llevar z-index: tapa el mando del operador");
    // Y el mando sigue siendo la capa de arriba: es la unica forma de que sus botones se puedan tocar.
    assert.match(css, /\.enviar__mando \{[\s\S]{0,400}?position: absolute;/);
    assert.match(css, /\.enviar__mando > \* \{ pointer-events: auto; \}/);
  });

  it("al cortar se cierran los vivos del partido que quedaron abiertos", () => {
    /*
      UN VIVO VIEJO OCUPA EL CANAL.

      Es lo que producia el "No hay canal disponible en este horario": un vivo oficial que se creo alguna vez y
      nunca se cerro deja el canal ocupado para el partido que venga en la misma franja horaria. Se cierran al
      cortar la transmision, que es el momento en el que ese vivo deja de tener sentido.
    */
    assert.match(componente, /async function cerrarVivosDelPartido\(\)/);
    assert.match(componente, /\.update\(\{ lifecycle_status: "complete" \}\)/);
    assert.match(componente, /\.eq\("friendly_match_id", matchId\)/);
    assert.match(componente, /\.eq\("match_id", matchId\)/);
    assert.match(componente, /pararGrabacion\(\);\s*void cerrarVivosDelPartido\(\);/);
  });
});

/*
  EL CIERRE DE LA TRANSMISION: EL NUMERO Y SU MOTIVO.

  Eran 7 segundos. El canal pidio subirlo a 20: con la placa en pantalla hay que leer dos botones y
  elegir, y en 7 segundos el corte los alcanzaba ANTES de poder tocar "Seguir filmando el festejo".
  El dueño quiso bajarlo otra vez a 7 el 2026-10-05; se le mostro este motivo y decidio dejarlo en 20.

  Estas pruebas existen para que nadie lo baje —ni unifique los botones— sin ver el motivo. El numero
  solo no explica nada, y esta pantalla ya tuvo problemas reales en la cancha.
*/
describe("el cierre de la transmision", () => {
  const leerEnviar = () => readFileSync(join("components", "phone-broadcast.tsx"), "utf8").replace(/\r\n/g, "\n");

  it("deja la placa del final al aire 20 segundos, con el motivo escrito al lado", () => {
    const enviar = leerEnviar();
    assert.match(enviar, /const cierreAutomaticoSegundos = 20;/);
    // El motivo tiene que seguir ahi: sin el, el proximo que lea "20" lo va a querer bajar.
    assert.match(enviar, /Eran 7 segundos/);
    assert.match(enviar, /no daba tiempo/);
  });

  it("cortar y finalizar siguen siendo DOS acciones distintas", () => {
    /*
      NO son el mismo boton con distinto nombre, y unificarlos seria peligroso:
      - "Cortar" corta la transmision y cierra el canal: EL RESULTADO QUEDA COMO ESTA (el partido sigue).
      - "Finalizar partido" ademas CIERRA EL RESULTADO en la base: queda final y bloqueado, no se toca mas.
      Si se sacara "Cortar", la unica forma de parar la transmision cerraria el resultado para siempre:
      un toque equivocado a mitad de partido bloquearia el resultado.
    */
    const enviar = leerEnviar();
    assert.match(enviar, /Corta la transmisión y cierra el canal\. El resultado queda como está\./);
    assert.match(enviar, /cierra el resultado en la base \(queda final y bloqueado, no se toca más\)/);
  });
});
