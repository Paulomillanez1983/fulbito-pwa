#!/usr/bin/env node
/**
 * CARRUSEL Y REEL POR API (21/10/2026)
 *
 *   node scripts/social/publicar-extra.mjs --carrusel --fecha 2026-10-22
 *   node scripts/social/publicar-extra.mjs --reel --archivo contenido/reels/reel-vertical.mp4
 *   agregá --dry-run para crear el contenedor sin publicar
 *
 * POR QUÉ ES UN ARCHIVO APARTE
 *
 * El publicador de fotos ya funciona y no se toca: moverlo para agregar formatos es la forma más
 * rápida de romper lo que anda. Acá viven los dos formatos nuevos, con las mismas credenciales.
 *
 * DIFERENCIAS CON LA FOTO
 *   - Carrusel: cada placa es un contenedor hijo (`is_carousel_item`), y después se crea un
 *     contenedor padre con `children`. Se publica el padre.
 *   - Reel: el contenedor lleva `media_type=REELS` y `video_url`. El video tarda en procesarse, así
 *     que hay que consultar el estado hasta `FINISHED` antes de publicar.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const graph = `https://graph.facebook.com/${process.env.GRAPH_VERSION ?? "v26.0"}`;

const args = process.argv.slice(2);
const tiene = (b) => args.includes(`--${b}`);
const valor = (c, d = null) => {
  const i = args.indexOf(`--${c}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

function leerEnv() {
  const ruta = join(raiz, ".env.local");
  const pares = {};
  if (existsSync(ruta)) {
    for (const linea of readFileSync(ruta, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
      const m = linea.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
      if (m) pares[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
    }
  }
  const env = { ...pares, ...process.env };
  for (const k of Object.keys(env)) if (typeof env[k] === "string") env[k] = env[k].replace(/^\uFEFF/, "").trim();
  return env;
}

const env = leerEnv();

async function subir(ruta, nombre, tipo) {
  const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/social/${nombre}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": tipo,
      "x-upsert": "true"
    },
    body: readFileSync(ruta)
  });
  if (!res.ok) throw new Error(`subida ${res.status}: ${await res.text()}`);
  return `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/social/${nombre}`;
}

const post = async (ruta, cuerpo) => {
  const res = await fetch(`${graph}/${ruta}`, { method: "POST", body: new URLSearchParams(cuerpo) });
  return res.json();
};

async function esperarVideo(id) {
  for (let i = 0; i < 40; i += 1) {
    const res = await fetch(`${graph}/${id}?fields=status_code&access_token=${env.IG_ACCESS_TOKEN}`);
    const datos = await res.json();
    if (datos.status_code === "FINISHED") return true;
    if (datos.status_code === "ERROR") throw new Error(`el video falló: ${JSON.stringify(datos)}`);
    await new Promise((r) => setTimeout(r, 5000));
  }
  return false;
}

/* ---------------- CARRUSEL ---------------- */
if (tiene("carrusel")) {
  const hoy = new Date();
  const fecha =
    valor("fecha") ??
    `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;

  const manifiesto = JSON.parse(readFileSync(join(raiz, "contenido", "carrusel", fecha, "carrusel.json"), "utf8"));
  const urls = [];

  for (const [i, placa] of manifiesto.placas.entries()) {
    const rutaLocal = join(raiz, placa);
    const publica = await subir(rutaLocal, `carousel/${fecha}-${i + 1}.png`, "image/png");
    urls.push(publica);
    process.stdout.write(`placa ${i + 1} subida\n`);
  }

  const hijos = [];
  for (const url of urls) {
    const hijo = await post(`${env.IG_USER_ID}/media`, {
      image_url: url,
      is_carousel_item: "true",
      access_token: env.IG_ACCESS_TOKEN
    });
    if (!hijo.id) throw new Error(`contenedor hijo rechazado: ${JSON.stringify(hijo)}`);
    hijos.push(hijo.id);
  }

  const padre = await post(`${env.IG_USER_ID}/media`, {
    media_type: "CAROUSEL",
    children: hijos.join(","),
    caption: manifiesto.pie ?? "",
    access_token: env.IG_ACCESS_TOKEN
  });
  if (!padre.id) throw new Error(`contenedor de carrusel rechazado: ${JSON.stringify(padre)}`);

  console.log(`Carrusel listo: ${padre.id}`);
  if (tiene("dry-run")) {
    console.log("Modo prueba: no se publica.");
    process.exit(0);
  }

  const publicado = await post(`${env.IG_USER_ID}/media_publish`, {
    creation_id: padre.id,
    access_token: env.IG_ACCESS_TOKEN
  });
  console.log(publicado.id ? `Instagram carrusel publicado: ${publicado.id}` : `Falló: ${JSON.stringify(publicado)}`);
  process.exit(publicado.id ? 0 : 1);
}

/* ---------------- REEL ---------------- */
if (tiene("reel")) {
  const archivo = valor("archivo");
  if (!archivo || !existsSync(join(raiz, archivo))) {
    console.error("Falta --archivo con el mp4 del reel.");
    process.exit(1);
  }

  const caption = valor("caption", "");
  const url = await subir(join(raiz, archivo), `reels/${Date.now()}.mp4`, "video/mp4");
  console.log(`video subido: ${url}`);

  const contenedor = await post(`${env.IG_USER_ID}/media`, {
    media_type: "REELS",
    video_url: url,
    caption,
    share_to_feed: "true",
    access_token: env.IG_ACCESS_TOKEN
  });
  if (!contenedor.id) throw new Error(`contenedor de reel rechazado: ${JSON.stringify(contenedor)}`);
  console.log(`Contenedor de reel: ${contenedor.id}`);

  if (tiene("dry-run")) {
    console.log("Modo prueba: no se publica.");
    process.exit(0);
  }

  const listo = await esperarVideo(contenedor.id);
  if (!listo) {
    console.error("El video no terminó de procesarse en 200 segundos.");
    process.exit(1);
  }

  const publicado = await post(`${env.IG_USER_ID}/media_publish`, {
    creation_id: contenedor.id,
    access_token: env.IG_ACCESS_TOKEN
  });
  console.log(publicado.id ? `Reel publicado: ${publicado.id}` : `Falló: ${JSON.stringify(publicado)}`);
  process.exit(publicado.id ? 0 : 1);
}

console.error("Indicá --carrusel o --reel.");
process.exit(1);
