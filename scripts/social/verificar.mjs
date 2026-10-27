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

/* Meta devuelve las horas en UTC. Una pieza publicada a las 23:53 de Argentina llega como
   2026-10-24T02:53:31+0000: al comparar el texto contra la fecha argentina se descartaba y el
   control marcaba "no aparece" sobre algo que estaba publicado (pasó el 23/10 con las seis piezas).
   Ahora la marca se convierte a hora argentina antes de comparar. */
const diaArgentina = (marca) => {
  const t = new Date(marca ?? "");
  if (Number.isNaN(t.getTime())) return "";
  return new Date(t.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
};
const esDeHoy = (marca) => diaArgentina(marca) === hoy;
const resultados = [];

/* Meta tarda unos segundos en listar lo que se acaba de publicar. Si se consulta al instante, la
   respuesta viene vacia y el control da falsos faltantes. Se reintenta hasta dos minutos. */
let ig = { data: [] };
let fb = { data: [] };
let imagen = null;
let carrusel = null;
let reel = null;
let publicaciones = [];
let videoFacebook = null;

for (let intento = 1; intento <= 6; intento += 1) {
  ig = await (await fetch(`${graph}/${env.IG_USER_ID}/media?fields=id,timestamp,media_type,media_product_type,permalink&limit=10&access_token=${token}`)).json();
  fb = await (await fetch(`${graph}/${env.FB_PAGE_ID}/posts?fields=id,created_time,attachments{media_type}&limit=20&access_token=${token}`)).json();

  const medios = (ig.data ?? []).filter((m) => esDeHoy(m.timestamp));
  carrusel = medios.find((m) => m.media_type === "CAROUSEL_ALBUM" || m.media_product_type === "FEED");
  reel = medios.find((m) => m.media_product_type === "REELS" || m.media_type === "VIDEO");

  publicaciones = (fb.data ?? []).filter((p) => esDeHoy(p.created_time));
  imagen = publicaciones.find((p) => ["photo", "album", "multiple"].includes(p.attachments?.data?.[0]?.media_type));
  videoFacebook = publicaciones.find((p) => p.attachments?.data?.[0]?.media_type === "video");

  if (!ig.data) console.log(`IG respondió: ${JSON.stringify(ig).slice(0, 220)}`);
  if (!fb.data) console.log(`FB respondió: ${JSON.stringify(fb).slice(0, 220)}`);
  console.log(`  hoy=${hoy} · medios=${(ig.data ?? []).length} · publicaciones=${(fb.data ?? []).length}`);
  if (carrusel && reel && imagen && videoFacebook) break;
  if (intento < 6) {
    console.log(`Intento ${intento}: todavía no aparecen todas las piezas; espero 20 s.`);
    await new Promise((listo) => setTimeout(listo, 20000));
  }
}


/* Red de seguridad: si Meta todavía no lista la pieza, se pregunta por el id que quedó registrado
   al publicar. El id es exacto, no depende del orden del feed ni de la zona horaria. */
if (!carrusel && estado[hoy]?.media_id) {
  const r = await (
    await fetch(`${graph}/${estado[hoy].media_id}?fields=id,permalink,media_type,media_product_type&access_token=${token}`)
  ).json();
  if (r?.id && !r.error) carrusel = r;
}

/* Si la pieza va como historia, no hay carrusel en el feed: no es un faltante. Se lee del
   calendario y, si algo falla, se asume que no es historia: el verificador nunca debe caerse.

   Antes esta lectura usaba una variable `fecha` que no existe en el archivo y buscaba en
   `cal.dias[...]`, cuando el calendario guarda `cal["2026-10-24"]`. La excepción caía en el catch y
   siempre respondía "no es historia", así que un día de historia se reportaba como faltante. */
const vaComoHistoria = (() => {
  try {
    const cal = JSON.parse(readFileSync(join(raiz, "contenido", "calendario.json"), "utf8"));
    const delDia = Array.isArray(cal?.[hoy]) ? cal[hoy][0] : cal?.dias?.[hoy]?.[0];
    return (delDia?.formatoPublicacion ?? delDia?.formato) === "historia";
  } catch {
    return false;
  }
})();
  resultados.push(["Instagram · carrusel", vaComoHistoria ? null : Boolean(carrusel), vaComoHistoria ? "va como historia" : carrusel?.permalink ?? "no aparece"]);
/*
 * LA PIEZA NO SIEMPRE LLEVA REEL (26/10/2026).
 *
 * El generador decide por variedad -"no todos los videos iguales"- y cuando no toca, lo dice:
 * "Sin reel para esta pieza: las fotos se publicaron igual." Pero el verificador exigia reel SIEMPRE,
 * asi que esa corrida terminaba en rojo con "Faltan 3 pieza(s): Instagram · reel, Facebook · reel,
 * Facebook · comentario del reel" aunque todo lo anunciado se hubiera publicado bien.
 *
 * Un verificador que grita en falso es peor que no tener verificador: cuando aparezca el error de
 * verdad, nadie le va a creer.
 *
 * LA SEÑAL ES EL MANIFIESTO DEL DIA: si youtube.json tiene entradas validas, la pieza lleva reel y se
 * exige como siempre. Si esta vacio, la pieza no lleva reel y esas tres comprobaciones pasan a null
 * -que es como este archivo ya trata la historia: "no aplica", no cuenta como falta-.
 *
 * FALLA CERRADO: si el manifiesto no se puede leer, se asume que SI lleva reel y se exige. Un error de
 * lectura no puede aflojar la guarda.
 */
const hayReelDelDia = (() => {
  try {
    const manifiesto = JSON.parse(readFileSync(join(raiz, "contenido", hoy, "youtube.json"), "utf8"));
    return Array.isArray(manifiesto) && manifiesto.filter((x) => x && x.archivo && !x.faltante).length > 0;
  } catch {
    return true;
  }
})();

resultados.push([
  "Instagram · reel",
  hayReelDelDia ? Boolean(reel) : null,
  hayReelDelDia ? (reel?.permalink ?? "no aparece") : "la pieza no lleva reel"
]);
resultados.push(["Instagram · historia", null, "no verificable por API"]);



resultados.push(["Facebook · imagen", Boolean(imagen), imagen ? `https://www.facebook.com/${imagen.id.replace("_", "/posts/")}` : "no aparece"]);
resultados.push(["Facebook · reel", hayReelDelDia ? Boolean(videoFacebook) : null, hayReelDelDia ? (videoFacebook ? `https://www.facebook.com/${videoFacebook.id.replace("_", "/posts/")}` : "no aparece") : "la pieza no lleva reel"]);

let comentario = null;
if (imagen) {
  const comentarios = await (await fetch(`${graph}/${imagen.id}/comments?fields=id,message&limit=5&access_token=${token}`)).json();
  comentario = (comentarios.data ?? []).find((c) => /https?:\/\//.test(c.message ?? ""));
}
resultados.push(["Facebook · comentario con enlace", Boolean(comentario), comentario ? comentario.id : "no aparece"]);

/* El reel también lleva su enlace en el primer comentario: en el cuerpo nunca, porque baja el alcance. */
let comentarioReel = null;
if (videoFacebook) {
  const crudos = await (await fetch(`${graph}/${videoFacebook.id}/comments?fields=id,message&limit=5&access_token=${token}`)).json();
  comentarioReel = (crudos.data ?? []).find((c) => /https?:\/\//.test(c.message ?? ""));
}
resultados.push(["Facebook · comentario del reel", hayReelDelDia ? Boolean(comentarioReel) : null, hayReelDelDia ? (comentarioReel ? comentarioReel.id : "no aparece") : "la pieza no lleva reel"]);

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
