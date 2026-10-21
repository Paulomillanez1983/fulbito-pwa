#!/usr/bin/env node
/**
 * TANDA DE PIEZAS CON FOTO (21/10/2026)
 *
 *   node scripts/social/piezas-foto.mjs
 *
 * Una pieza por PÚBLICO, sobre las fotos hiperrealistas de `public/assets/ia/`.
 *
 * El modelo importa: un organizador puede ser club, escuela, profe, federación o cancha, y todos
 * pueden tener equipos. Por eso hay una pieza para la escuela, otra para el equipo y otra para el
 * femenino: son públicos distintos, no sinónimos.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { dibujarFoto } from "./foto.mjs";

const raiz = resolve(process.cwd());
const logo = join(raiz, "public", "assets", "logo-fulbito-transparente.png");
const salida = join(raiz, "contenido", "fotos");
mkdirSync(salida, { recursive: true });

const piezas = [
  {
    archivo: "01-organizador.svg",
    fondo: join(raiz, "public", "assets", "ia", "jugadores-festejo.jpg"),
    kicker: "PARA EL QUE ORGANIZA",
    titular: "Cargá los equipos\ny el fixture sale solo",
    sticker: "GRATIS",
    cta: "Publicá tu torneo"
  },
  {
    archivo: "02-equipo.svg",
    fondo: join(raiz, "public", "assets", "ia", "equipo-huddle.jpg"),
    kicker: "PARA EL EQUIPO",
    titular: "Invitá al plantel\ncon un link",
    sticker: "SE CARGA SOLO",
    cta: "Creá tu equipo"
  },
  {
    archivo: "03-escuela.svg",
    fondo: join(raiz, "public", "assets", "ia", "jugador-botines.jpg"),
    kicker: "PARA LA ESCUELA",
    titular: "La escuelita\ntambién juega torneo",
    sticker: "TABLA Y FIXTURE",
    cta: "Sumá tu escuela"
  },
  {
    archivo: "04-femenino.svg",
    fondo: join(raiz, "public", "assets", "ia", "futbol-femenino.jpg"),
    kicker: "FÚTBOL FEMENINO",
    titular: "El femenino\ntambién tiene tabla",
    sticker: "TORNEO PROPIO",
    cta: "Armá el torneo femenino"
  },
  {
    archivo: "05-cancha.svg",
    fondo: join(raiz, "public", "assets", "ia", "jugador-telefono.jpg"),
    kicker: "PARA EL DUEÑO DE CANCHA",
    titular: "Que te reserven\nsin llamarte",
    sticker: "SIN COMISIÓN",
    cta: "Sumá tu cancha"
  }
];

for (const pieza of piezas) {
  const { archivo, ...datos } = pieza;
  writeFileSync(join(salida, archivo), dibujarFoto({ ...datos, logo }), "utf8");
  console.log(`ok · contenido/fotos/${archivo}`);
}
