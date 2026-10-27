#!/usr/bin/env node
/**
 * CARRUSEL DE TRES PLACAS (21/10/2026)
 *
 *   node scripts/social/carrusel.mjs --fecha 2026-10-22
 *
 * Arma las tres imágenes de una publicación tipo carrusel:
 *   1. la pieza con foto (la que engancha),
 *   2. el beneficio, en placa de marca (la que explica),
 *   3. el llamado, con la dirección (la que mueve).
 *
 * Por qué tres y no cinco: con tres el que mira llega al final. Las piezas de cinco o más se
 * abandonan en la tercera.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { placaDeMarca } from "./placas.mjs";
import { nombresPosibles } from "./slug.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const carpeta = join(raiz, "contenido");

const args = process.argv.slice(2);
const valor = (clave, porDefecto = null) => {
  const i = args.indexOf(`--${clave}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto;
};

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

const carpetaDia = join(carpeta, "carrusel", fecha);
mkdirSync(carpetaDia, { recursive: true });

const logo = join(raiz, "public", "assets", "logo-fulbito-transparente.png");
/* Nuevo primero, viejo después: lo que ya está en disco tiene el nombre sin identidad (ver slug.mjs). */
const base = nombresPosibles({ ...pieza, fecha }).find((n) => existsSync(join(carpeta, "publicar", `${n}.png`))) ?? nombresPosibles({ ...pieza, fecha })[0];

/* Placa 1: la pieza ya compuesta. */
const placa1Origen = existsSync(join(carpeta, "publicar", `${base}.png`))
  ? join(carpeta, "publicar", `${base}.png`)
  : join(raiz, pieza.archivo.replace(/\.svg$/, ".png"));

const placas = [];

await sharp(placa1Origen).resize(1080, 1350, { fit: "cover" }).png().toFile(join(carpetaDia, `${base}-1.png`));
placas.push(join(carpetaDia, `${base}-1.png`));

/* Placa 2: el beneficio, en placa de marca. */
const beneficio = placaDeMarca({
  logo,
  etiqueta: pieza.pilar === "cancha" ? "PARA EL DUEÑO" : "CÓMO FUNCIONA",
  texto: pieza.bajada,
  /* Si la pieza explica el modelo de negocio, esa es la letra chica: es lo que evita que el GRATIS de
     la portada se lea como "todo gratis". */
  pie: pieza.modelo ?? "Sin planillas, sin llamadas."
});
await sharp(Buffer.from(beneficio), { density: 144 }).png().toFile(join(carpetaDia, `${base}-2.png`));
placas.push(join(carpetaDia, `${base}-2.png`));

/* Placa 3: el llamado. */
const llamado = placaDeMarca({
  logo,
  etiqueta: "EMPEZÁ HOY",
  texto: pieza.cta,
  pie: "fulbitoarena.com.ar",
  acento: "#ffd23f"
});
await sharp(Buffer.from(llamado), { density: 144 }).png().toFile(join(carpetaDia, `${base}-3.png`));
placas.push(join(carpetaDia, `${base}-3.png`));

writeFileSync(
  join(carpetaDia, "carrusel.json"),
  JSON.stringify({ fecha, pieza: base, placas: placas.map((p) => p.replace(raiz + "\\", "").replace(/\\/g, "/")), pie: pieza.pie }, null, 2),
  "utf8"
);

console.log(`ok · 3 placas en contenido/carrusel/${fecha}/`);
