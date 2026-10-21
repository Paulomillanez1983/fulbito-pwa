#!/usr/bin/env node
/**
 * PUBLICACIÓN AUTOMÁTICA POR API (21/10/2026)
 *
 *   node scripts/social/publicar-api.mjs --doctor     → qué falta para poder publicar solo
 *   node scripts/social/publicar-api.mjs --fecha 2026-10-22
 *
 * POR QUÉ EXISTE
 *
 * Publicar con el navegador funciona, pero es frágil: si Meta cambia una pantalla, se rompe, y
 * automatizar subidas va contra sus términos. El camino correcto es la API oficial.
 *
 * CÓMO FUNCIONA
 *
 * 1. La imagen tiene que estar en una URL pública: Instagram no acepta archivos, acepta `image_url`.
 *    Por eso el PNG se sube a Supabase Storage (bucket público) y se le pasa esa URL a Meta.
 * 2. Instagram: se crea un contenedor (`/media`) y después se publica (`/media_publish`).
 * 3. Facebook: se publica en la página con `/{page-id}/photos`.
 *
 * QUÉ HACE FALTA (lo dice --doctor)
 *   IG_USER_ID, IG_ACCESS_TOKEN, FB_PAGE_ID, FB_PAGE_TOKEN,
 *   NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const carpeta = join(raiz, "contenido");
const version = process.env.GRAPH_VERSION ?? "v21.0";
const graph = `https://graph.facebook.com/${version}`;

const args = process.argv.slice(2);
const tiene = (bandera) => args.includes(`--${bandera}`);
const valor = (clave, porDefecto = null) => {
  const i = args.indexOf(`--${clave}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto;
};

const REQUERIDAS = [
  ["IG_USER_ID", "ID de la cuenta profesional de Instagram"],
  ["IG_ACCESS_TOKEN", "token con instagram_content_publish"],
  ["FB_PAGE_ID", "ID de la página de Facebook"],
  ["FB_PAGE_TOKEN", "token con pages_manage_posts"],
  ["NEXT_PUBLIC_SUPABASE_URL", "URL del proyecto Supabase"],
  ["SUPABASE_SERVICE_ROLE_KEY", "clave de servicio para subir la imagen"]
];

function leerEnvLocal() {
  const ruta = join(raiz, ".env.local");
  if (!existsSync(ruta)) return {};
  const pares = {};
  for (const linea of readFileSync(ruta, "utf8").split(/\r?\n/)) {
    const m = linea.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) pares[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return pares;
}

const env = { ...leerEnvLocal(), ...process.env };
const faltantes = REQUERIDAS.filter(([clave]) => !env[clave]);

if (tiene("doctor")) {
  console.log("\nDiagnóstico de publicación automática\n");
  for (const [clave, descripcion] of REQUERIDAS) {
    console.log(`  ${env[clave] ? "OK     " : "FALTA  "} ${clave.padEnd(30)} ${descripcion}`);
  }

  if (!faltantes.length) {
    /* Con credenciales, se valida que realmente sirvan antes de prometer nada. */
    try {
      const ig = await fetch(`${graph}/me?fields=id,username&access_token=${env.IG_ACCESS_TOKEN}`);
      const datos = await ig.json();
      console.log(`\n  Instagram: ${datos.username ? "@" + datos.username : JSON.stringify(datos).slice(0, 120)}`);
      const pagina = await fetch(`${graph}/${env.FB_PAGE_ID}?fields=name&access_token=${env.FB_PAGE_TOKEN}`);
      const datosPagina = await pagina.json();
      console.log(`  Página:    ${datosPagina.name ?? JSON.stringify(datosPagina).slice(0, 120)}`);
      console.log("\n  Todo presente. Se puede publicar sin intervención.");
    } catch (error) {
      console.log(`\n  Credenciales presentes pero la validación falló: ${error.message}`);
    }
  } else {
    console.log(`\n  Faltan ${faltantes.length} de ${REQUERIDAS.length}. Mientras falten, la publicación es manual.`);
  }
  process.exit(0);
}

if (faltantes.length) {
  console.error(
    `No se puede publicar por API: faltan ${faltantes.map(([c]) => c).join(", ")}. Corré --doctor para el detalle.`
  );
  process.exit(1);
}

const hoy = new Date();
const fecha =
  valor("fecha") ??
  `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;

const calendario = JSON.parse(readFileSync(join(carpeta, "calendario.json"), "utf8"));
const pieza = calendario.dias?.[fecha]?.[0];
if (!pieza) {
  console.error(`No hay pieza programada para ${fecha}.`);
  process.exit(1);
}

const png = join(raiz, pieza.archivo.replace(/\.svg$/, ".png"));
const pngPublicado = join(carpeta, "publicar", `${fecha}-${pieza.pilar}-${pieza.angulo}.png`);
const archivo = existsSync(pngPublicado) ? pngPublicado : png;

if (!existsSync(archivo)) {
  console.error(`Falta el PNG. Generá primero con publicar.mjs (${archivo}).`);
  process.exit(1);
}

/* 1. Subir a Supabase Storage para tener una URL pública. */
const bucket = process.env.SOCIAL_BUCKET ?? "social";
const nombre = `posts/${fecha}-${pieza.pilar}-${pieza.angulo}.png`;
const subida = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${bucket}/${nombre}`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "image/png",
    "x-upsert": "true"
  },
  body: readFileSync(archivo)
});

if (!subida.ok) {
  console.error(`No se pudo subir la imagen a Storage: ${subida.status} ${await subida.text()}`);
  process.exit(1);
}

const urlPublica = `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${nombre}`;
console.log(`Imagen publicada en Storage (${Math.round(statSync(archivo).size / 1024)} KB): ${urlPublica}`);

/* 2. Instagram: contenedor y publicación. */
const contenedor = await fetch(`${graph}/${env.IG_USER_ID}/media`, {
  method: "POST",
  body: new URLSearchParams({
    image_url: urlPublica,
    caption: pieza.pie ?? "",
    access_token: env.IG_ACCESS_TOKEN
  })
});
const datosContenedor = await contenedor.json();
if (!datosContenedor.id) {
  console.error(`Instagram rechazó el contenedor: ${JSON.stringify(datosContenedor)}`);
  process.exit(1);
}

const publicacion = await fetch(`${graph}/${env.IG_USER_ID}/media_publish`, {
  method: "POST",
  body: new URLSearchParams({ creation_id: datosContenedor.id, access_token: env.IG_ACCESS_TOKEN })
});
const datosPublicacion = await publicacion.json();
console.log(`Instagram: ${datosPublicacion.id ? "publicado id " + datosPublicacion.id : JSON.stringify(datosPublicacion)}`);

/* 3. Facebook: foto en la página. */
const enPagina = await fetch(`${graph}/${env.FB_PAGE_ID}/photos`, {
  method: "POST",
  body: new URLSearchParams({
    url: urlPublica,
    message: pieza.pie ?? "",
    access_token: env.FB_PAGE_TOKEN
  })
});
const datosPagina = await enPagina.json();
console.log(`Facebook: ${datosPagina.id ? "publicado id " + datosPagina.id : JSON.stringify(datosPagina)}`);
