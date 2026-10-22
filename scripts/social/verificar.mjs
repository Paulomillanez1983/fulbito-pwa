#!/usr/bin/env node
/**
 * CONTROL DESPUÉS DE PUBLICAR (22/10/2026).
 *
 * Publicar no es lo mismo que haber publicado. Este control mira las redes por API y confirma que cada
 * pieza del día exista de verdad: carrusel, reel e historia en Instagram; imagen, reel y comentario en
 * Facebook. Si falta alguna, termina con error y GitHub manda el aviso, en vez de que nos enteremos
 * días después.
 *
 * Lo que NO puede verificar: la historia de Instagram, porque su API no permite leer historias ajenas
 * al creador. Se informa como "no verificable", no como fallo.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = resolve(fileURLToPath(new URL(".", import.meta.url)));
const raiz = resolve(aqui, "..", "..");
const hoy = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);

function cargarEnv() {
  const env = { ...process.env };
  const ruta = join(raiz, ".env.local");
  if (!existsSync(ruta)) return env;
  for (const linea of readFileSync(ruta, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = linea.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
  }
  return env;
}

const env = cargarEnv();
const version = env.GRAPH_VERSION ?? "v26.0";
const graph = `https://graph.facebook.com/${version}`;
const token = env.IG_ACCESS_TOKEN ?? env.FB_PAGE_TOKEN;

const estado = JSON.parse(readFileSync(join(raiz, "contenido", "publicado.json"), "utf8").replace(/^\uFEFF/, ""));
if (!estado[hoy]?.publicado) {
  console.log(`Sin publicación hoy (${hoy}): no hay nada que verificar.`);
  process.exit(0);
}

const esDeHoy = (marca) => (marca ?? "").slice(0, 10) === hoy;
const resultados = [];

const ig = await (await fetch(`${graph}/${env.IG_USER_ID}/media?fields=id,timestamp,media_type,media_product_type,permalink&limit=10&access_token=${token}`)).json();
const medios = (ig.data ?? []).filter((m) => esDeHoy(m.timestamp));
const carrusel = medios.find((m) => m.media_type === "CAROUSEL_ALBUM" || m.media_product_type === "FEED");
const reel = medios.find((m) => m.media_product_type === "REELS" || m.media_type === "VIDEO");

resultados.push(["Instagram · carrusel", Boolean(carrusel), carrusel?.permalink ?? "no aparece"]);
resultados.push(["Instagram · reel", Boolean(reel), reel?.permalink ?? "no aparece"]);
resultados.push(["Instagram · historia", null, "no verificable por API"]);

const fb = await (await fetch(`${graph}/${env.FB_PAGE_ID}/posts?fields=id,created_time,attachments{media_type,subattachments}&limit=20&access_token=${token}`)).json();
const publicaciones = (fb.data ?? []).filter((p) => esDeHoy(p.created_time));
const imagen = publicaciones.find((p) => {
  const tipo = p.attachments?.data?.[0]?.media_type;
  return tipo === "photo" || tipo === "album" || tipo === "multiple";
});
const videoFacebook = publicaciones.find((p) => p.attachments?.data?.[0]?.media_type === "video");

resultados.push(["Facebook · imagen", Boolean(imagen), imagen ? `https://www.facebook.com/${imagen.id.replace("_", "/posts/")}` : "no aparece"]);
resultados.push(["Facebook · reel", Boolean(videoFacebook), videoFacebook ? `https://www.facebook.com/${videoFacebook.id.replace("_", "/posts/")}` : "no aparece"]);

let comentario = null;
if (imagen) {
  const comentarios = await (await fetch(`${graph}/${imagen.id}/comments?fields=id,message&limit=5&access_token=${token}`)).json();
  comentario = (comentarios.data ?? []).find((c) => /https?:\/\//.test(c.message ?? ""));
}
resultados.push(["Facebook · comentario con enlace", Boolean(comentario), comentario ? comentario.id : "no aparece"]);

console.log("");
console.log(`Control de la publicación del ${hoy}`);
console.log("─".repeat(58));
for (const [nombre, ok, detalle] of resultados) {
  const marca = ok === null ? "·" : ok ? "OK" : "FALTA";
  console.log(`${marca.padEnd(6)} ${nombre.padEnd(32)} ${detalle}`);
}
console.log("─".repeat(58));

const fallas = resultados.filter(([, ok]) => ok === false);
if (fallas.length) {
  console.error(`Faltan ${fallas.length} pieza(s): ${fallas.map(([n]) => n).join(", ")}`);
  process.exit(1);
}
console.log("Todo lo publicado está donde debe estar.");
