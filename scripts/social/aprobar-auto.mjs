#!/usr/bin/env node
/**
 * APROBAR SI CUMPLE LAS EXIGENCIAS (28/10/2026)
 *
 *   node scripts/social/aprobar-auto.mjs             aprueba la pieza de hoy si cumple todo
 *   node scripts/social/aprobar-auto.mjs --fecha=2026-10-28
 *   node scripts/social/aprobar-auto.mjs --simular    dice qué haría, sin escribir nada
 *
 * POR QUÉ EXISTE. El 27/10 se puso el corte de aprobación —una pieza no sale hasta que alguien la
 * mira— porque el motor publicaba solo y cada error llegaba al feed (`publicar-si-corresponde.mjs`
 * :114-126). El corte funcionó, pero dejó el día dependiendo de una persona: si nadie toca `modo:
 * aprobar`, a la hora de la pieza no se publica nada y el día se pierde.
 *
 * La orden del dueño (28/10/2026) es al revés: la pieza se aprueba sola, siempre que cumpla las
 * exigencias que ya están escritas en el motor. O sea: el corte no se afloja, se automatiza.
 *
 * QUÉ MIRA — y de dónde sale cada dato. No revalida nada por su cuenta: lee la evidencia que
 * produjeron los dueños de cada regla, para no tener dos versiones de la misma exigencia.
 *
 *   1. Que haya pieza hoy                            → `contenido/calendario.json`
 *   2. Que el manifiesto la dé por lista             → `contenido/publicar/manifiesto.json`
 *      (`estado: "lista para subir"`)
 *   3. Las cuatro marcas: logo, titular, llamado y   → `manifiesto.piezas[].controles`, escrito por
 *      la dirección del sitio (`publicar.mjs:68-80`, que corta si falta una)
 *   4. El PNG existe y no está vacío                 → el archivo que declara el manifiesto
 *   5. Los videos: reel de IG/FB, Short y 16:9       → `contenido/reels/`, con el mismo nombre base
 *      del manifiesto (`publicar-api.mjs:180` corta si falta el de IG/FB)
 *   6. El texto no está roto (sin `undefined`)       → el `.txt` del manifiesto (`publicar.mjs:82-86`)
 *   7. Ninguna palabra de riesgo para Meta           → `lenguaje.mjs: revisarPieza` (el mismo que usa
 *      `publicar.mjs:50-54`)
 *
 * EL CORTE DE TIKTOK NO SE EXIGE. Su video (`reel-tk-…`) se informa pero no bloquea: hoy TikTok está
 * apagado por falta de `TIKTOK_REFRESH_TOKEN`, y exigirlo dejaría el día sin publicar en ninguna red
 * por una red que no publica.
 *
 * SI FALTA ALGO NO APRUEBA, y lo dice con `::warning::` nombrando qué falta. El día entonces queda
 * esperando como hasta hoy: se puede aprobar a mano con `modo: aprobar` (que sigue existiendo como
 * escape para una urgencia). Nunca "aprueba igual": una pieza incompleta no sale.
 *
 * Sale siempre en 0: "no aprobado" no es una caída del motor, es una decisión, y `publicar-si-
 * corresponde.mjs` ya sabe qué hacer (SKIP sin aprobación). Lo que sí es rojo es el día que publica
 * incompleto, y eso lo marca ese mismo script.
 */
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { revisarPieza } from "./lenguaje.mjs";

const RAIZ = process.cwd();
const CARPETA = join(RAIZ, "contenido");
const ESTADO = join(CARPETA, "publicado.json");
const MANIFIESTO = join(CARPETA, "publicar", "manifiesto.json");
const REELS = join(CARPETA, "reels");

const arg = (nombre) => process.argv.find((a) => a.startsWith(`--${nombre}=`))?.split("=")[1];
const simular = process.argv.includes("--simular");
const hoyEnArgentina = () => new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
const fecha = arg("fecha") ?? hoyEnArgentina();

/** Los cuatro videos que sí son obligatorios, más TikTok que solo se informa. */
const VIDEOS_OBLIGATORIOS = [
  ["Instagram y Facebook · reel", (base) => `reel-${base}.mp4`],
  ["Facebook · reel propio", (base) => `reel-fb-${base}.mp4`],
  ["YouTube · Short 9:16", (base) => `reel-yt-${base}.mp4`],
  ["YouTube · 16:9", (base) => `reel-tv-${base}.mp4`]
];
const VIDEO_INFORMATIVO = ["TikTok · reel propio", (base) => `reel-tk-${base}.mp4`];

const kb = (ruta) => Math.round(statSync(ruta).size / 1024);

if (!existsSync(join(CARPETA, "calendario.json"))) {
  console.log("SIN PIEZA: no hay calendario. No se aprueba nada.");
  process.exit(0);
}

const calendario = JSON.parse(readFileSync(join(CARPETA, "calendario.json"), "utf8"));
const pieza = calendario.dias?.[fecha]?.[0];

if (!pieza) {
  console.log(`SIN PIEZA: el calendario no tiene nada para ${fecha}. No se aprueba nada.`);
  process.exit(0);
}

const faltantes = [];

if (!existsSync(MANIFIESTO)) {
  faltantes.push("no existe contenido/publicar/manifiesto.json (falta correr publicar.mjs)");
} else {
  const manifiesto = JSON.parse(readFileSync(MANIFIESTO, "utf8"));
  const entrada = (manifiesto.piezas ?? []).find((p) => p.fecha === fecha);

  if (!entrada) {
    faltantes.push("el manifiesto no tiene entrada para hoy (falta correr publicar.mjs)");
  } else {
    if (entrada.estado !== "lista para subir") {
      faltantes.push(`el manifiesto dice "${entrada.estado}", no "lista para subir"`);
    }

    const marcas = (entrada.controles ?? []).filter((c) => !c.endsWith(":ok"));
    if (!entrada.controles?.length) faltantes.push("el manifiesto no trae los controles de la pieza");
    else if (marcas.length) faltantes.push(`faltan marcas: ${marcas.join(", ")}`);

    if (!entrada.png) {
      faltantes.push("el manifiesto no declara el PNG");
    } else {
      const rutaPng = join(RAIZ, entrada.png);
      if (!existsSync(rutaPng)) faltantes.push(`no existe ${entrada.png}`);
      else if (kb(rutaPng) < 20) faltantes.push(`${entrada.png} pesa ${kb(rutaPng)} KB: parece vacío`);

      /* El mismo nombre base que usa el publicador: el del PNG del manifiesto. */
      const base = basename(entrada.png).replace(/\.png$/, "");

      for (const [nombre, armar] of VIDEOS_OBLIGATORIOS) {
        const archivo = armar(base);
        const ruta = join(REELS, archivo);
        if (!existsSync(ruta)) faltantes.push(`falta el video de ${nombre}: ${archivo}`);
        else if (kb(ruta) < 100) faltantes.push(`${archivo} pesa ${kb(ruta)} KB: no puede ser un video`);
      }

      const [nombreTk, armarTk] = VIDEO_INFORMATIVO;
      if (!existsSync(join(REELS, armarTk(base)))) {
        console.log(`Aviso: no está el video de ${nombreTk} (${armarTk(base)}). No bloquea: TikTok está apagado.`);
      }

      if (!entrada.texto) {
        faltantes.push("el manifiesto no declara el texto");
      } else {
        const rutaTexto = join(RAIZ, entrada.texto);
        if (!existsSync(rutaTexto)) faltantes.push(`no existe ${entrada.texto}`);
        else {
          const texto = readFileSync(rutaTexto, "utf8").trim();
          if (!texto) faltantes.push("el texto está vacío");
          else if (texto.includes("undefined")) faltantes.push("el texto tiene un enlace roto (undefined)");
        }
      }
    }
  }
}

/* La barrera de lenguaje es la misma que aplica el publicador, con el mismo módulo. */
const riesgos = revisarPieza(pieza);
if (riesgos.length) faltantes.push(`palabras de riesgo para Meta: ${riesgos.join(", ")}`);

if (faltantes.length) {
  console.log(`NO SE APRUEBA ${fecha}: la pieza no cumple las exigencias.`);
  for (const falta of faltantes) console.log(`  - ${falta}`);
  console.log("::warning::La pieza quedó esperando: no cumple las exigencias para aprobarse sola.");
  console.log("::notice::Se puede aprobar a mano con el workflow en modo 'aprobar' si es una urgencia.");
  process.exit(0);
}

const aprobadoPorque = [
  "cuatro marcas presentes (logo, titular, llamado, sitio)",
  "PNG con peso real",
  "videos de Instagram/Facebook, Facebook, Short y 16:9",
  "texto sin enlaces rotos",
  "sin palabras de riesgo para Meta"
];

if (simular) {
  console.log(`SIMULACIÓN: ${fecha} se aprobaría.`);
  for (const motivo of aprobadoPorque) console.log(`  - ${motivo}`);
  process.exit(0);
}

const estado = existsSync(ESTADO) ? JSON.parse(readFileSync(ESTADO, "utf8")) : {};
const dia = estado[fecha] ?? {};

if (dia.publicado === true) {
  console.log(`${fecha} ya está publicada: no hay nada que aprobar.`);
  process.exit(0);
}

if (dia.aprobado === true) {
  console.log(`${fecha} ya estaba aprobada (${dia.aprobadoPor ?? "sin registrar"}).`);
  process.exit(0);
}

/* Se registra quién aprobó y por qué, para que quede en el historial de git: una aprobación sin
   motivo escrito es indistinguible de un descuido. */
estado[fecha] = {
  ...dia,
  aprobado: true,
  aprobadoEl: new Date().toISOString(),
  aprobadoPor: "motor",
  aprobadoPorque
};
writeFileSync(ESTADO, `${JSON.stringify(estado, null, 2)}\n`, "utf8");

console.log(`Aprobada ${fecha}: cumple las exigencias del motor.`);
for (const motivo of aprobadoPorque) console.log(`  - ${motivo}`);
console.log("::notice::Pieza aprobada automáticamente: cumple las exigencias. Se publica a su hora.");
