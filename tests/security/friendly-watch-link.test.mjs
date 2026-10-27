import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { friendlyScheduledLabel, friendlyWatchPlan, friendlyWatchStage } from "../../lib/friendly-watch.ts";
import { liveWindowLeadMs, liveWindowTailMs } from "../../lib/live-score.ts";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

const kickoff = new Date("2026-09-21T23:00:00.000Z").getTime();
const scheduledAt = new Date(kickoff).toISOString();
const minute = 60 * 1000;
const channelUrl = "https://www.youtube.com/@fulbitolatam/live";
const streamUrl = "https://www.youtube.com/watch?v=amistoso123";

function plan(overrides = {}) {
  return friendlyWatchPlan({
    scheduledAt,
    status: "accepted",
    channelUrl,
    streamUrl: null,
    leadMs: liveWindowLeadMs,
    tailMs: liveWindowTailMs,
    ...overrides
  });
}

describe("el enlace compartido de un amistoso sirve para ver el partido", () => {
  it("con el partido al aire ofrece el vivo y no el canal pelado", () => {
    // Adentro de la ventana (45 minutos antes y 4 horas despues) el que abre el enlace quiere
    // entrar a mirar ya: el boton lleva al vivo real del partido.
    const enVivo = plan({ streamUrl, nowMs: kickoff - minute });
    assert.equal(enVivo.stage, "live");
    assert.equal(enVivo.ctaLabel, "Ver en vivo ahora");
    assert.equal(enVivo.ctaUrl, streamUrl);
    // Sin enlace propio del vivo queda el canal oficial, que es de donde sale la transmision.
    assert.equal(plan({ nowMs: kickoff }).ctaUrl, channelUrl);
    // La ventana empieza 45 minutos antes: un minuto antes todavia no esta al aire.
    assert.equal(friendlyWatchStage({ scheduledAt, status: "accepted", leadMs: liveWindowLeadMs, tailMs: liveWindowTailMs, nowMs: kickoff - liveWindowLeadMs }), "live");
    assert.equal(friendlyWatchStage({ scheduledAt, status: "accepted", leadMs: liveWindowLeadMs, tailMs: liveWindowTailMs, nowMs: kickoff - liveWindowLeadMs - minute }), "upcoming");
  });

  it("cuando falta, dice la fecha y la hora y ofrece el canal de Fulbito TV", () => {
    const falta = plan({ nowMs: kickoff - 26 * 60 * minute });
    assert.equal(falta.stage, "upcoming");
    assert.equal(falta.ctaLabel, "Ver el canal de Fulbito TV");
    assert.equal(falta.ctaUrl, channelUrl);
    // El bloque se titula por lo que hace: ver el partido (no "proximo partido").
    assert.equal(falta.kicker, "VER EL PARTIDO");
    // La fecha y la hora del partido tienen que estar a la vista en el bloque.
    assert.match(falta.headline, /Se juega el/);
    assert.match(falta.headline, /21 de septiembre/);
    // Dia y hora, no un texto suelto.
    assert.match(falta.headline, /\d{1,2}:\d{2}/);
    assert.match(falta.headline, new RegExp(friendlyScheduledLabel(scheduledAt).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    // Sin horario cargado no se inventa una fecha.
    const sinFecha = plan({ scheduledAt: null, nowMs: kickoff });
    assert.equal(sinFecha.stage, "upcoming");
    assert.match(sinFecha.headline, /Fecha a confirmar/);
    assert.match(friendlyScheduledLabel(null), /Fecha a confirmar/);
  });

  it("cuando ya paso lo dice, y ofrece el partido completo si quedo guardado", () => {
    const terminado = plan({ streamUrl, nowMs: kickoff + liveWindowTailMs + minute });
    assert.equal(terminado.stage, "ended");
    assert.equal(terminado.ctaLabel, "Ver el partido completo");
    assert.equal(terminado.ctaUrl, streamUrl);
    assert.match(terminado.headline, /terminó/);
    // Sin enlace guardado no se promete una repeticion que no existe.
    const sinEnlace = plan({ nowMs: kickoff + liveWindowTailMs + minute });
    assert.equal(sinEnlace.ctaLabel, "Ver el canal de Fulbito TV");
    assert.equal(sinEnlace.ctaUrl, channelUrl);
    // Un resultado ya cerrado no vuelve a decir "en vivo", ni siquiera adentro de la ventana.
    assert.equal(plan({ status: "final", streamUrl, nowMs: kickoff + minute }).stage, "ended");
  });

  it("la pagina publica muestra el bloque y el enlace se comparte apuntando ahi", () => {
    const pagina = read("app/f/[code]/page.tsx");
    const bloque = read("components/friendly-watch-block.tsx");
    assert.match(pagina, /import \{ FriendlyWatchBlock \} from "@\/components\/friendly-watch-block";/);
    assert.match(pagina, /getFriendlyWatch\(preview\.matchId, preview\.scheduledAt, preview\.status\)/);
    assert.match(pagina, /\{watch \? <FriendlyWatchBlock watch=\{watch\} \/> : null\}/);
    // Con un partido para mirar la pagina NO puede redirigir sola: se pierde el boton del canal.
    // Vale para todos los que abren el enlace, tambien los que ya tienen sesion en la app.
    assert.match(pagina, /autoRedirect=\{!watch\}/);
    assert.doesNotMatch(pagina, /autoRedirect=\{watch\?\.stage/);
    // El bloque no se muestra en un amistoso sin rival: ese enlace es una invitacion a aceptar.
    assert.match(pagina, /preview\.valid && preview\.awayTeamName/);
    // El boton abre la transmision en otra pestaña y no deja la pagina del enlace.
    assert.match(bloque, /href=\{watch\.ctaUrl\}/);
    assert.match(bloque, /target="_blank"/);
    assert.match(bloque, /rel="noreferrer"/);
  });

  it("el mensaje que se comparte nombra el partido y lleva a esa pagina", () => {
    const detalle = read("components/friendly-match-detail.tsx");
    assert.match(detalle, /Mirá \$\{home\} vs \$\{away\} en Fulbito TV\$\{marcador\}/);
    assert.match(detalle, /`\$\{window\.location\.origin\}\/f\/\$\{encodeURIComponent\(match\.invite_code\)\}\?share=match`/);
    // El formato de compartir que ya funcionaba queda igual: app nativa en el celular, wa.me en el resto.
    assert.match(detalle, /mobile \? `whatsapp:\/\/send\?text=\$\{encoded\}` : `https:\/\/wa\.me\/\?text=\$\{encoded\}`/);
  });

  it("los datos del vivo y de los canales salen de la base, con respaldo oficial", () => {
    const server = read("lib/friendly-watch-server.ts");
    assert.match(server, /\.eq\("friendly_match_id", matchId\)/);
    assert.match(server, /\.from\("live_stream_events"\)/);
    assert.match(server, /\.from\("live_stream_channels"\)/);
    assert.match(server, /officialChannelsFrom\(channels\)/);
    // La ventana del partido no se escribe de nuevo: se usa la que comparten el vivo y el marcador.
    assert.match(server, /liveWindowLeadMs/);
    assert.match(server, /liveWindowTailMs/);
    // Ninguna direccion de canal escrita a mano fuera de lib/live-channels.ts.
    assert.doesNotMatch(server, /youtube\.com\/@FulbitoLIVE/);
    assert.doesNotMatch(read("lib/friendly-watch.ts"), /youtube\.com/);
  });

  it("la vista previa del enlace sigue con su imagen y su titulo", () => {
    const pagina = read("app/f/[code]/page.tsx");
    const og = read("app/f/[code]/og.webp/route.ts");
    assert.match(pagina, /const preview = await getFriendlyPreview\(code\);/);
    assert.match(pagina, /images: \[image\]/);
    assert.match(pagina, /url: preview\.ogImageUrl/);
    assert.match(og, /getFriendlyPreview/);
    assert.match(og, /renderFriendlyOgPng\(preview, background, homeClubImage, awayClubImage, fubiaLogo\)/);
  });

  it("compartir un amistoso abre WhatsApp directo, sin armar la imagen en el telefono", () => {
    /*
      Medido en el telefono con un toque real y cronometro: entregarle una imagen a la hoja del sistema
      del celular cuesta ~5,7 s, mientras que abrir WhatsApp con el texto y el enlace no tiene espera.
      La placa NO se pierde: la arma el servidor y viaja en la vista previa del enlace
      (app/f/[code]/og.webp), asi que el que recibe ve lo mismo. Lo que se saca es la espera del que comparte.
    */
    const arena = read("components/arena-experience.tsx");
    const desde = arena.indexOf("function shareFriendlyMatch(");
    assert.ok(desde > -1, "tiene que existir shareFriendlyMatch");
    const cuerpo = arena.slice(desde, arena.indexOf("\n  function ", desde));
    // El enlace que se comparte sigue siendo el de la pagina del partido.
    assert.match(cuerpo, /\/f\/\$\{encodeURIComponent\(hydratedMatch\.invite_code\)\}\?share=match-v3/);
    // Y viaja en el TEXTO: hay aplicaciones que, al recibir una imagen, se olvidan del campo `url`.
    assert.match(cuerpo, /Entra: \$\{url\}/);
    assert.match(cuerpo, /whatsappShareHref\(/);
    // Lo que NO puede volver: esperar a generar la imagen y entregarsela a la hoja del sistema.
    assert.doesNotMatch(cuerpo, /navigator\.share/);
    assert.doesNotMatch(cuerpo, /createFriendlyMatchShareFile/);
  });
});
