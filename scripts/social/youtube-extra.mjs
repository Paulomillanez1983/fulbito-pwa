#!/usr/bin/env node
/**
 * EXTRAS DE YOUTUBE (24/10/2026): miniatura, subtítulos y título en inglés.
 *
 * Va SEPARADO de la subida. Si algo falla —permiso, cuota, formato— se registra y se sigue: el video
 * ya está arriba y nada de esto puede tumbarlo.
 *
 * Permisos que necesita cada cosa:
 *   - Miniatura:  youtube.upload (el mismo de la subida)
 *   - Subtítulos: youtube.force-ssl  ← hoy NO está en el token
 *   - Título EN:  youtube (gestión) o youtube.force-ssl
 * Si falta el permiso, la API devuelve 403 y el script lo informa con claridad.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = join(import.meta.dirname, "..", "..");
const valor = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const fecha = valor("fecha", new Date().toISOString().slice(0, 10));

const cliente = process.env.YOUTUBE_CLIENT_ID;
const secreto = process.env.YOUTUBE_CLIENT_SECRET;
const refresco = process.env.YOUTUBE_REFRESH_TOKEN;
if (!cliente || !secreto || !refresco) {
  console.log("youtube-extra: sin credenciales, se omite.");
  process.exit(0);
}

async function token() {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cliente,
      client_secret: secreto,
      refresh_token: refresco,
      grant_type: "refresh_token"
    })
  });
  const d = await r.json();
  if (!d.access_token) throw new Error(`token ${r.status}: ${JSON.stringify(d).slice(0, 200)}`);
  return d.access_token;
}

/* Miniatura: un cuadro del video, no un cartel inventado. Se elige a los 2,5 s, cuando la imagen ya
   está visible y el texto entró. */
async function ponerMiniatura(acceso, videoId, mp4) {
  const cuadro = join(RAIZ, "contenido", `miniatura-${videoId}.jpg`);
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", "-ss", "2.5", "-i", mp4, "-frames:v", "1",
    "-vf", "scale=1280:-2", "-q:v", "2", cuadro
  ]);
  const datos = readFileSync(cuadro);
  const r = await fetch(
    `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoId}&uploadType=media`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${acceso}`,
        "Content-Type": "image/jpeg",
        "Content-Length": String(datos.length)
      },
      body: datos
    }
  );
  if (!r.ok) throw new Error(`miniatura ${r.status}: ${(await r.text()).slice(0, 180)}`);
  console.log(`miniatura OK ${videoId}`);
}

/* Subtítulos: no hay voz, así que se usa el texto de la pieza repartido en el tiempo del video. */
function armarSrt(lineas, duracion) {
  const trozo = duracion / Math.max(1, lineas.length);
  const a = (s) => {
    const h = String(Math.floor(s / 3600)).padStart(2, "0");
    const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const x = String(Math.floor(s % 60)).padStart(2, "0");
    return `${h}:${m}:${x},000`;
  };
  return lineas
    .map((t, i) => `${i + 1}\n${a(i * trozo)} --> ${a((i + 1) * trozo)}\n${t}\n`)
    .join("\n");
}

async function subirSubtitulos(acceso, videoId, lineas, duracion) {
  const srt = join(RAIZ, "contenido", `sub-${videoId}.srt`);
  writeFileSync(srt, armarSrt(lineas, duracion), "utf8");
  const datos = readFileSync(srt);
  const r = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/captions?part=snippet&uploadType=multipart",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${acceso}`,
        "Content-Type": "multipart/related; boundary=----fulbito"
      },
      body: (() => {
        const limite = "----fulbito";
        const meta = JSON.stringify({
          snippet: { videoId, language: "es", name: "Español", isDraft: false }
        });
        return Buffer.concat([
          Buffer.from(`--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`),
          Buffer.from(`--${limite}\r\nContent-Type: application/octet-stream\r\n\r\n`),
          datos,
          Buffer.from(`\r\n--${limite}--\r\n`)
        ]);
      })()
    }
  );
  if (!r.ok) throw new Error(`subtítulos ${r.status}: ${(await r.text()).slice(0, 180)}`);
  console.log(`subtítulos OK ${videoId}`);
}

/* Título en inglés: se agrega como localización, no reemplaza el español. */
async function agregarIngles(acceso, videoId, tituloEs, descEs) {
  const r = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,localizations&id=${videoId}`,
    { headers: { Authorization: `Bearer ${acceso}` } }
  );
  const actual = await r.json();
  const snippet = actual?.items?.[0]?.snippet;
  if (!snippet) throw new Error("no pude leer el video para localizar");

  /* Sin idioma por defecto declarado, la API rechaza cualquier localización con 400. */
  if (!snippet.defaultLanguage || !snippet.defaultAudioLanguage) {
    const base = await fetch("https://www.googleapis.com/youtube/v3/videos?part=snippet", {
      method: "PUT",
      headers: { Authorization: `Bearer ${acceso}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        id: videoId,
        snippet: {
          title: snippet.title,
          description: snippet.description,
          categoryId: snippet.categoryId,
          defaultLanguage: "es",
          defaultAudioLanguage: "es"
        }
      })
    });
    if (!base.ok) throw new Error(`idioma base ${base.status}: ${(await base.text()).slice(0, 160)}`);
  }

  const cuerpo = {
    id: videoId,
    localizations: {
      en: {
        title: tituloEs.replace(/#\w+/g, "").trim().slice(0, 90) + " | Amateur football",
        description: `${descEs}\n\n— Fulbito Arena · amateur football tournaments in Córdoba, Argentina.`
      }
    }
  };
  const u = await fetch(
    "https://www.googleapis.com/youtube/v3/videos?part=localizations",
    {
      method: "PUT",
      headers: { Authorization: `Bearer ${acceso}`, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo)
    }
  );
  if (!u.ok) throw new Error(`localización ${u.status}: ${(await u.text()).slice(0, 180)}`);
  console.log(`título EN OK ${videoId}`);
}

const paso = async (nombre, fn) => {
  try {
    await fn();
  } catch (error) {
    console.error(`${nombre}: ${error.message}`);
  }
};

const publicado = JSON.parse(readFileSync(join(RAIZ, "contenido", "publicado.json"), "utf8"));
const dia = publicado?.[fecha];
/* En publicado.json "youtube" es una LISTA de {id, tipo}: short y 16:9. */
const yt = dia?.youtube ?? [];
const lista = Array.isArray(yt) ? yt : [yt];
const ids = lista.map((y) => y?.id).filter(Boolean);
if (!ids.length) {
  console.log(`youtube-extra: ${fecha} no tiene videos de YouTube, se omite.`);
  process.exit(0);
}

/* Si el manifiesto no dice el archivo, se busca en contenido/reels por tipo de corte. */
function buscarPorTipo(tipo) {
  const dir = join(RAIZ, "contenido", "reels");
  if (!existsSync(dir)) return [];
  const patron = tipo === "16:9" ? /^reel-tv-.*\.mp4$/ : /^reel-yt-.*\.mp4$/;
  return readdirSync(dir)
    .filter((f) => patron.test(f))
    .map((f) => join(dir, f));
}

const acceso = await token();
const pieza = JSON.parse(
  readFileSync(join(RAIZ, "contenido", fecha, "youtube.json"), "utf8")
);
const entradas = Array.isArray(pieza) ? pieza : [pieza];

for (const id of ids) {
  const entrada = entradas.find((e) => String(e.videoId ?? e.id ?? "") === String(id)) ?? entradas[0];
  const mp4 = join(RAIZ, "contenido", "reels", entrada.archivo ?? entrada.video ?? "");
  const tipo = lista.find((y) => y?.id === id)?.tipo ?? "";
  const candidatos = [mp4, ...buscarPorTipo(tipo)].filter(Boolean);
  const real = candidatos.find((c) => existsSync(c));
  if (real) await paso("miniatura", () => ponerMiniatura(acceso, id, real));
  const lineas = String(entrada.descripcion ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.includes("http"))
    .slice(0, 4);
  if (lineas.length) {
    await paso("subtítulos", () => subirSubtitulos(acceso, id, lineas, entrada.duracion ?? 14));
  }
  await paso("localización", () => agregarIngles(acceso, id, String(entrada.titulo ?? ""), String(entrada.descripcion ?? "")));
}
