#!/usr/bin/env node
/**
 * SUBIR LOS VIDEOS DEL DÍA A YOUTUBE (23/10/2026)
 *
 *   node scripts/social/subir-youtube.mjs --fecha 2026-10-24 [--privacidad public|unlisted]
 *
 * Lee `contenido/<fecha>/youtube.json` (lo escribe el generador) y sube cada entrada: el vertical
 * como Short y el 16:9 como video común para la tele.
 *
 * IDEMPOTENTE. Antes de subir mira `publicado.json`:
 *   - si el día no se publicó, no sube nada (una corrida de control no debe duplicar videos);
 *   - si ya hay un registro en `publicado[fecha].youtube`, tampoco.
 * Después de subir escribe ese registro, y el paso siguiente del workflow lo commitea junto con el
 * resto del estado. Así una corrida extra a las 22:05 no vuelve a subir lo mismo.
 *
 * Si falta el manifiesto o las credenciales, sale con 0: Instagram y Facebook ya publicaron y
 * YouTube no puede tirar abajo el resto del trabajo.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "..", "..");

const args = process.argv.slice(2);
const valor = (c, d = null) => {
  const i = args.indexOf(`--${c}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

const fecha = valor("fecha");
const privacidad = valor("privacidad", process.env.YOUTUBE_PRIVACIDAD ?? "public");

if (!fecha) {
  console.log("youtube: falta --fecha.");
  process.exit(0);
}

const rutaPublicado = join(raiz, "contenido", "publicado.json");
const rutaManifiesto = join(raiz, "contenido", fecha, "youtube.json");

if (!existsSync(rutaManifiesto)) {
  console.log("youtube: sin manifiesto del día, se omite.");
  process.exit(0);
}

let publicado = {};
try {
  publicado = JSON.parse(readFileSync(rutaPublicado, "utf8"));
} catch {
  publicado = {};
}

const estado = publicado[fecha];

if (!estado?.publicado) {
  console.log("youtube: la pieza del día no se publicó, no se sube.");
  process.exit(0);
}

if (Array.isArray(estado.youtube) && estado.youtube.length) {
  console.log(`youtube: ya subido hoy (${estado.youtube.length}), se omite.`);
  process.exit(0);
}

const subidas = JSON.parse(readFileSync(rutaManifiesto, "utf8"));
const hechos = [];

/* UN DÍA PUBLICADO SIN VIDEO ES UNA FALLA, NO UN "NADA QUE HACER" (26/10/2026).
 *
 * El 26/10 el manifiesto estaba en `[]`: este bucle iteró cero veces, no subió nada, no falló y la
 * corrida cerró en verde. El día quedó sin Short y sin 16:9 y nadie se enteró. La regla del dueño es
 * un reel, un Short y un 16:9 todos los días: si la lista está vacía, esto es un error, no un no-op.
 *
 * SALVEDAD (26/10/2026, corrida #114 en rojo falso): cuando el día YA estaba publicado, el paso de
 * publicación corta con `SKIP ya publicado` y no genera manifiesto, así que llega vacío. Ahí no hay
 * nada roto ni nada que subir: se sale en 0. El error queda solo para el día publicado en esta misma
 * corrida cuyo manifiesto salió vacío, que es el caso que hay que mirar.
 */
if (!subidas.length) {
  if (estado?.publicado === true) {
    console.log("youtube: el día ya estaba publicado y no hay videos nuevos. Nada que subir.");
    process.exit(0);
  }
  console.error(`youtube: el manifiesto de ${fecha} está vacío: no hay Short ni 16:9 que subir.`);
  console.error("youtube: revisar el render (contenido/reels) y youtube.json antes de dar el día por cerrado.");
  process.exit(1);
}

for (const s of subidas) {
  const ruta = join(raiz, s.archivo);
  if (!existsSync(ruta)) {
    console.log(`youtube: falta ${s.archivo}, se omite.`);
    continue;
  }
  try {
    const salida = execFileSync(
      process.execPath,
      [
        join(aqui, "publicar-youtube.mjs"),
        "--video", ruta,
        "--titulo", s.titulo,
        "--descripcion", s.descripcion ?? "",
        "--tags", s.tags ?? "",
        "--privacidad", privacidad
      ],
      { encoding: "utf8", timeout: 600000 }
    );
    process.stdout.write(salida);
    const id = (salida.match(/youtu\.be\/([A-Za-z0-9_-]+)/) ?? [])[1] ?? null;
    if (id) hechos.push({ id, tipo: s.archivo.includes("reel-tv") ? "16:9" : "short", hora: new Date().toISOString() });
  } catch (error) {
    const detalle = (error.stderr ? error.stderr.toString() : String(error.message)).split("\n").filter(Boolean).slice(-2).join(" | ");
    console.log(`youtube: falló ${s.archivo}: ${detalle.slice(0, 300)}`);
  }
}

if (hechos.length) {
  publicado[fecha] = { ...estado, youtube: hechos };
  writeFileSync(rutaPublicado, JSON.stringify(publicado, null, 2), "utf8");
}

console.log(`youtube: ${hechos.length} de ${subidas.length} subidos.`);

/* Un día sin el Short o sin el 16:9 no es un día completo. Se avisa con número y la corrida va en
   rojo: el registro de lo subido ya quedó escrito arriba, así que un reintento no vuelve a subir lo
   que ya está (este script sale en 0 si `publicado.json` ya tiene la clave `youtube`). */
if (hechos.length < subidas.length) {
  console.error(`youtube: faltan ${subidas.length - hechos.length} de ${subidas.length} videos del día.`);
  process.exit(1);
}
