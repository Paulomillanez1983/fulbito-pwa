#!/usr/bin/env node
/**
 * PUBLICACIÓN AUTOMÁTICA POR API (21/10/2026)
 *
 *   node scripts/social/publicar-api.mjs --doctor
 *   node scripts/social/publicar-api.mjs --fecha 2026-10-22 --dry-run
 *   node scripts/social/publicar-api.mjs --fecha 2026-10-22
 *   node scripts/social/publicar-api.mjs --fecha 2026-10-22 --url https://fulbitoarena.com.ar/social/x.png
 *
 * POR QUÉ EXISTE
 *
 * Publicar con el navegador funciona, pero es frágil: si Meta cambia una pantalla, se rompe, y
 * automatizar subidas va contra sus términos. Este es el camino oficial.
 *
 * CÓMO FUNCIONA
 *
 * 1. Instagram no acepta archivos: acepta una URL pública. Si hay clave de servicio de Supabase, la
 *    imagen se sube al bucket `social`. Si no, se copia a `public/social/` y se usa la dirección del
 *    propio sitio (requiere deploy previo).
 * 2. Instagram: se crea un contenedor (`/media`) y se publica (`/media_publish`).
 * 3. Facebook: se publica en la página con `/{page-id}/photos`.
 * 4. En las dos redes, el enlace va en el PRIMER COMENTARIO, no en el texto. Facebook baja el alcance
 *    de las publicaciones que llevan una dirección en el cuerpo; el comentario no paga ese precio.
 *    Fijar el comentario no lo permite la API: queda anotado en el log para hacerlo a mano.
 *
 * `--dry-run` crea el contenedor y NO publica: valida token e imagen sin dejar un post a medias.
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { comentarioDePublicacion, separarEnlace } from "./enlace.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const carpeta = join(raiz, "contenido");
const version = process.env.GRAPH_VERSION ?? "v26.0";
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
  ["FB_PAGE_TOKEN", "token con pages_manage_posts"]
];

const OPCIONALES = [
  ["NEXT_PUBLIC_SUPABASE_URL", "para subir la imagen a Storage"],
  ["SUPABASE_SERVICE_ROLE_KEY", "clave de servicio para Storage"]
];

function leerEnvLocal() {
  const ruta = join(raiz, ".env.local");
  if (!existsSync(ruta)) return {};
  const pares = {};
  /* Un BOM al inicio (Windows) rompe el header HTTP con un error críptico de ByteString. */
  const contenido = readFileSync(ruta, "utf8").replace(/^\uFEFF/, "");
  for (const linea of contenido.split(/\r?\n/)) {
    const m = linea.replace(/^\uFEFF/, "").match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) pares[m[1]] = m[2].replace(/^["']|["']$/g, "").replace(/^\uFEFF/, "").trim();
  }
  return pares;
}

/* Los secretos pueden venir con BOM invisible (Windows y algunas CLI lo agregan). Node lo
   rechaza en un header con un error que no dice nada útil, así que se limpia todo de entrada. */
const env = { ...leerEnvLocal(), ...process.env };
for (const clave of Object.keys(env)) {
  if (typeof env[clave] === "string") env[clave] = env[clave].replace(/^\uFEFF/, "").trim();
}
const faltantes = REQUERIDAS.filter(([clave]) => !env[clave]);

if (tiene("doctor")) {
  console.log("\nDiagnóstico de publicación automática\n");
  for (const [clave, descripcion] of [...REQUERIDAS, ...OPCIONALES]) {
    console.log(`  ${env[clave] ? "OK     " : "FALTA  "} ${clave.padEnd(28)} ${descripcion}`);
  }

  if (!faltantes.length) {
    try {
      const ig = await fetch(
        `${graph}/${env.IG_USER_ID}?fields=username,followers_count&access_token=${env.IG_ACCESS_TOKEN}`
      );
      const datos = await ig.json();
      console.log(
        datos.username
          ? `\n  Instagram: @${datos.username} · ${datos.followers_count ?? "?"} seguidores`
          : `\n  Instagram respondió: ${JSON.stringify(datos).slice(0, 160)}`
      );
      const pagina = await fetch(`${graph}/${env.FB_PAGE_ID}?fields=name&access_token=${env.FB_PAGE_TOKEN}`);
      const datosPagina = await pagina.json();
      console.log(`  Página:    ${datosPagina.name ?? JSON.stringify(datosPagina).slice(0, 160)}`);
    } catch (error) {
      console.log(`\n  La validación falló: ${error.message}`);
    }
  } else {
    console.log(`\n  Faltan ${faltantes.length} imprescindibles.`);
  }
  process.exit(0);
}

if (faltantes.length) {
  console.error(`Faltan credenciales: ${faltantes.map(([c]) => c).join(", ")}`);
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

const nombreArchivo = `${fecha}-${pieza.pilar}-${pieza.angulo}.png`;
const publicado = join(carpeta, "publicar", nombreArchivo);
const original = join(raiz, pieza.archivo.replace(/\.svg$/, ".png"));
const archivo = existsSync(publicado) ? publicado : original;

if (!existsSync(archivo)) {
  console.error(`Falta el PNG (${archivo}). Corré publicar.mjs primero.`);
  process.exit(1);
}

/* ---- 1. URL pública de la imagen ---- */
let urlPublica = valor("url");

if (!urlPublica) {
  const puedeStorage = Boolean(env.SUPABASE_SERVICE_ROLE_KEY && env.NEXT_PUBLIC_SUPABASE_URL);

  if (puedeStorage) {
    const bucket = process.env.SOCIAL_BUCKET ?? "social";
    const ruta = `posts/${nombreArchivo}`;
    const subida = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${bucket}/${ruta}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "image/png",
        "x-upsert": "true"
      },
      body: readFileSync(archivo)
    });
    if (!subida.ok) {
      console.error(`No se pudo subir a Storage: ${subida.status} ${await subida.text()}`);
      process.exit(1);
    }
    urlPublica = `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${ruta}`;
    console.log(`Imagen en Storage (${Math.round(statSync(archivo).size / 1024)} KB)`);
  } else {
    const destino = join(raiz, "public", "social");
    mkdirSync(destino, { recursive: true });
    copyFileSync(archivo, join(destino, nombreArchivo));
    console.error(
      `Imagen copiada a public/social/${nombreArchivo}. Hace falta deploy y después correr con --url https://fulbitoarena.com.ar/social/${nombreArchivo}`
    );
    process.exit(2);
  }
}

/* ---- 1.b El texto y el enlace, separados ---- */
/* El enlace NO va en el cuerpo: va en el primer comentario. Si la pieza ya venía con la dirección
   adentro (calendario generado antes del 22/10/2026), se limpia acá. */
const { cuerpo: texto, enlace } = separarEnlace(pieza.pie, pieza.enlace);
const comentario =
  pieza.comentario && enlace && pieza.comentario.includes(enlace)
    ? pieza.comentario
    : enlace
      ? comentarioDePublicacion(pieza, enlace)
      : null;

/**
 * Publica el primer comentario, firmado por la página.
 *
 * Fijarlo no se puede por API: Meta no expone esa acción para comentarios. Se deja anotado en el log
 * para que se fije a mano, que es un toque en la app. El comentario igual queda primero por ser el
 * único y por ser de la página.
 */
async function comentar(ruta, mensaje, token, donde) {
  try {
    const respuesta = await fetch(`${graph}/${ruta}`, {
      method: "POST",
      body: new URLSearchParams({ message: mensaje, access_token: token })
    });
    const datos = await respuesta.json();
    if (datos.id) {
      console.log(`Primer comentario en ${donde}: ${datos.id}`);
      return datos.id;
    }
    console.error(`El comentario en ${donde} falló: ${JSON.stringify(datos).slice(0, 240)}`);
  } catch (error) {
    console.error(`El comentario en ${donde} falló: ${error.message}`);
  }
  return null;
}

/* ---- 2. Instagram ---- */
const contenedor = await fetch(`${graph}/${env.IG_USER_ID}/media`, {
  method: "POST",
  body: new URLSearchParams({
    image_url: urlPublica,
    caption: texto,
    access_token: env.IG_ACCESS_TOKEN
  })
});
const datosContenedor = await contenedor.json();

if (!datosContenedor.id) {
  console.error(`Instagram rechazó el contenedor: ${JSON.stringify(datosContenedor)}`);
  process.exit(1);
}

console.log(`Contenedor creado: ${datosContenedor.id}`);

if (tiene("dry-run")) {
  console.log("Modo prueba: no se publica nada. El contenedor expira solo en 24 horas.");
  process.exit(0);
}

const publicacion = await fetch(`${graph}/${env.IG_USER_ID}/media_publish`, {
  method: "POST",
  body: new URLSearchParams({ creation_id: datosContenedor.id, access_token: env.IG_ACCESS_TOKEN })
});
const datosPublicacion = await publicacion.json();
console.log(
  datosPublicacion.id
    ? `Instagram publicado: ${datosPublicacion.id}`
    : `Instagram falló: ${JSON.stringify(datosPublicacion)}`
);

/* Campo nuevo de la API (28/09/2026): avisa cuando el texto no quedó pegado o una etiqueta falló.
   Antes se publicaba igual y el problema se veía recién mirando la cuenta. */
if (datosPublicacion.config_issue) {
  console.error(`Instagram avisó un problema de configuración: ${datosPublicacion.config_issue}`);
}

if (datosPublicacion.id && comentario) {
  await comentar(`${env.IG_USER_ID}/${datosPublicacion.id}/comments`, comentario, env.IG_ACCESS_TOKEN, "Instagram");
}

/* ---- 3. Facebook ---- */
/* El texto de la foto va en `caption` desde v26.0: `message` quedó marcado como deprecado en la
   referencia de /photos. Se manda `caption` y, si la API lo rechaza, se reintenta con `message` para
   no quedarse sin texto por un cambio de nombre de parámetro. */
async function publicarFoto(parametro) {
  const respuesta = await fetch(`${graph}/${env.FB_PAGE_ID}/photos`, {
    method: "POST",
    body: new URLSearchParams({
      url: urlPublica,
      [parametro]: texto,
      access_token: env.FB_PAGE_TOKEN
    })
  });
  return { respuesta, datos: await respuesta.json() };
}

let { datos: datosPagina } = await publicarFoto("caption");
if (!datosPagina.id && !/caption/i.test(JSON.stringify(datosPagina))) {
  console.error(`Facebook rechazó la foto: ${JSON.stringify(datosPagina).slice(0, 240)}`);
}
if (!datosPagina.id) {
  const reintento = await publicarFoto("message");
  datosPagina = reintento.datos;
}
console.log(
  datosPagina.id ? `Facebook publicado: ${datosPagina.id}` : `Facebook falló: ${JSON.stringify(datosPagina)}`
);

/* El id que devuelve `/photos` es el de la foto; para comentar sirve el del post, que es el que
   aparece en el enlace publico. Se usa el del post cuando viene. */
if (comentario && (datosPagina.post_id || datosPagina.id)) {
  await comentar(`${datosPagina.post_id ?? datosPagina.id}/comments`, comentario, env.FB_PAGE_TOKEN, "Facebook");
}
