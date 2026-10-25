#!/usr/bin/env node
/**
 * SUBIR A YOUTUBE (23/10/2026)
 *
 *   node scripts/social/publicar-youtube.mjs --video contenido/reels/reel-x.mp4 \
 *     --titulo "..." --descripcion "..." --tags "a,b" [--privacidad public|unlisted] [--dry-run]
 *
 * Por qué existe: Instagram y Facebook no son las únicas pantallas. El mismo día que sale el reel
 * vertical, sale el corte 16:9 para la tele. Los dos se suben por la Data API.
 *
 * Cómo se autentica: OAuth con refresh token. Nunca hay usuario ni contraseña en el código; el
 * refresh token vive en los Secrets del repositorio y se cambia por un access token de una hora.
 *
 * Cuota: cada subida cuesta 1.600 unidades de las 10.000 diarias del proyecto. Alcanza para seis
 * videos por día; nosotros subimos dos (el vertical y el horizontal), así que sobra.
 *
 * Qué NO hace: no borra, no edita y no cambia la visibilidad de videos existentes. Solo inserta.
 */

import { createReadStream, existsSync, statSync } from "node:fs";
import { basename } from "node:path";

const args = process.argv.slice(2);
const valor = (c, d = null) => {
  const i = args.indexOf(`--${c}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const bandera = (c) => args.includes(`--${c}`);

const VIDEO = valor("video");
const TITULO = valor("titulo", "Fulbito Arena");
const DESCRIPCION = valor("descripcion", "");
const TAGS = (valor("tags", "") || "")
  .split(",")
  .map((t) => t.trim())
  .filter(Boolean)
  .slice(0, 15);
const PRIVACIDAD = valor("privacidad", "public");
const DRY = bandera("dry-run");
const CATEGORIA = valor("categoria", "17"); /* 17 = Deportes */

if (!VIDEO || !existsSync(VIDEO)) {
  console.error("Falta --video o el archivo no existe.");
  process.exit(1);
}

const clienteId = process.env.YOUTUBE_CLIENT_ID;
const clienteSecret = process.env.YOUTUBE_CLIENT_SECRET;
const refreshToken = process.env.YOUTUBE_REFRESH_TOKEN;

if (!clienteId || !clienteSecret || !refreshToken) {
  console.log("youtube: sin credenciales (YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET / YOUTUBE_REFRESH_TOKEN). Se omite.");
  process.exit(0);
}

const tamano = statSync(VIDEO).size;

if (DRY) {
  console.log(
    `youtube: simulado · ${basename(VIDEO)} · ${(tamano / 1024 / 1024).toFixed(1)} MB · "${TITULO}" · ${PRIVACIDAD}`
  );
  process.exit(0);
}

/* 1. Refresh token → access token. */
const respuestaToken = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    client_id: clienteId,
    client_secret: clienteSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token"
  })
});
const token = await respuestaToken.json();
if (!respuestaToken.ok) {
  console.error(`youtube: no se pudo renovar el token (${respuestaToken.status}): ${JSON.stringify(token).slice(0, 300)}`);
  process.exit(1);
}
const acceso = token.access_token;

/* 2. Abrir la sesión de subida reanudable. */
/* Idioma declarado (24/10/2026): sin esto YouTube no sabe a quién recomendar el video. El
   contenido es rioplatense y tiene que competir en el feed en español, no en el global genérico. */
const metadatos = {
  snippet: {
    title: TITULO.slice(0, 100),
    description: DESCRIPCION.slice(0, 4900),
    tags: TAGS,
    categoryId: CATEGORIA,
    defaultLanguage: "es-AR",
    defaultAudioLanguage: "es-AR"
  },
  status: {
    privacyStatus: PRIVACIDAD,
    selfDeclaredMadeForKids: false
  },
  /* La ubicación se declara aparte porque viaja en otro "part". Si la API la rechaza, se reintenta
     sin ella: el video no puede dejar de subirse por un metadato opcional. */
  recordingDetails: {
    locationDescription: "Córdoba, Argentina"
  }
};

const abrirSesion = (parte, cuerpo) =>
  fetch(`https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=${parte}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${acceso}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(tamano),
      "X-Upload-Content-Type": "video/mp4"
    },
    body: JSON.stringify(cuerpo)
  });

let abrir = await abrirSesion("snippet,status,recordingDetails", metadatos);
if (!abrir.ok) {
  const motivo = await abrir.clone().text();
  console.error(`youtube: ubicación rechazada (${abrir.status}): ${motivo.slice(0, 200)}`);
  const { recordingDetails, ...sinUbicacion } = metadatos;
  abrir = await abrirSesion("snippet,status", sinUbicacion);
}

if (!abrir.ok) {
  const detalle = await abrir.text();
  console.error(`youtube: no se pudo iniciar la subida (${abrir.status}): ${detalle.slice(0, 400)}`);
  process.exit(1);
}

const destino = abrir.headers.get("location");
if (!destino) {
  console.error("youtube: la API no devolvió la URL de subida.");
  process.exit(1);
}

/* 3. Subir el archivo. */
const subida = await fetch(destino, {
  method: "PUT",
  headers: { "Content-Type": "video/mp4", "Content-Length": String(tamano) },
  body: createReadStream(VIDEO),
  duplex: "half"
});

const resultado = await subida.json().catch(() => null);

if (!subida.ok || !resultado?.id) {
  console.error(`youtube: la subida falló (${subida.status}): ${JSON.stringify(resultado).slice(0, 400)}`);
  process.exit(1);
}

console.log(`youtube: ok · https://youtu.be/${resultado.id} · ${PRIVACIDAD} · ${(tamano / 1024 / 1024).toFixed(1)} MB`);

/* Primer comentario con el enlace, igual que en Facebook e Instagram.
   Necesita el permiso youtube.force-ssl además de youtube.upload: si el token no lo tiene, la API
   devuelve 403 y se avisa sin cortar la subida. */
const comentario = process.env.YOUTUBE_COMENTARIO;
if (comentario) {
  const r = await fetch("https://www.googleapis.com/youtube/v3/commentThreads?part=snippet", {
    method: "POST",
    headers: { Authorization: `Bearer ${acceso}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      snippet: {
        videoId: resultado.id,
        topLevelComment: { snippet: { textOriginal: comentario.slice(0, 9000) } }
      }
    })
  });
  if (r.ok) {
    const c = await r.json();
    console.log(`youtube: comentario ${c.id}`);
  } else {
    const e = await r.text();
    console.log(`youtube: sin comentario (${r.status}) ${e.slice(0, 160)}`);
  }
}
