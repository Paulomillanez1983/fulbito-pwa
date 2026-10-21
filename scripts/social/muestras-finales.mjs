#!/usr/bin/env node
/**
 * MUESTRAS TERMINADAS (21/10/2026)
 *
 *   node scripts/social/muestras-finales.mjs
 *
 * Compone tres piezas completas con las fotos nuevas, para revisar el resultado final y no la foto
 * suelta. Cada una sale en SVG y en PNG 1080x1350, con logo, sticker, titular, botón y firma.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { dibujarFoto } from "./foto.mjs";

const raiz = resolve(process.cwd());
const logo = join(raiz, "public", "assets", "logo-fulbito-transparente.png");
const salida = join(raiz, "contenido", "muestras");

mkdirSync(salida, { recursive: true });

const piezas = [
  {
    archivo: "A-organizador", layout: "bloque",
    fondo: join(raiz, "public", "assets", "ia", "partido-aereo.jpg"),
    kicker: "PARA EL QUE ORGANIZA",
    titular: "Cargás los equipos\ny el fixture sale solo",
    sticker: "GRATIS",
    cta: "Publicá tu torneo"
  },
  {
    archivo: "B-equipo", layout: "arriba",
    fondo: join(raiz, "public", "assets", "ia", "remate.jpg"),
    kicker: "PARA EL EQUIPO",
    titular: "El plantel se carga\ncon un link",
    sticker: "SIN PLANILLAS",
    cta: "Creá tu equipo"
  },
  {
    archivo: "C-jugador", layout: "abajo",
    fondo: join(raiz, "public", "assets", "ia", "arquero.jpg"),
    kicker: "PARA EL JUGADOR",
    titular: "Tu partido queda\nen vivo",
    sticker: "CON MARCADOR",
    cta: "Mirá tu partido"
  }  ,
  {
    archivo: "D-femenino", layout: "bloque",
    fondo: join(raiz, "public", "assets", "ia", "mujeres-equipo.jpg"),
    kicker: "FÚTBOL FEMENINO",
    titular: "El femenino\ntambién tiene tabla",
    sticker: "TORNEO PROPIO",
    cta: "Armá el torneo femenino"
  },
  {
    archivo: "E-organizador-mujeres", layout: "arriba",
    fondo: join(raiz, "public", "assets", "ia", "mujeres-festejo.jpg"),
    kicker: "PARA EL QUE ORGANIZA",
    titular: "Cerrá el año\ncon la final",
    sticker: "GRATIS",
    cta: "Publicá tu torneo"
  }
];

for (const pieza of piezas) {
  const { archivo, ...datos } = pieza;
  const svg = dibujarFoto({ ...datos, logo });
  const rutaSvg = join(salida, `${archivo}.svg`);
  writeFileSync(rutaSvg, svg, "utf8");
  await sharp(rutaSvg, { density: 144 }).resize(1080, 1350, { fit: "cover" }).png({ compressionLevel: 9 }).toFile(join(salida, `${archivo}.png`));
  console.log(`ok · contenido/muestras/${archivo}.png`);
}
