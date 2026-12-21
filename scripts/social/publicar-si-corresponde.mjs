#!/usr/bin/env node
/**
 * PUBLICAR SI ES LA HORA (21/10/2026)
 *
 *   node scripts/social/publicar-si-corresponde.mjs
 *
 * Se ejecuta cada hora. Hace tres comprobaciones y, si las tres pasan, publica:
 *
 *   1. ¿Hay pieza para hoy? Si no, no hace nada.
 *   2. ¿Ya se publicó hoy? Si sí, no hace nada.
 *   3. ¿Es la hora que eligió el motor? Si no, no hace nada.
 *
 * Por qué así: la pieza se prepara a las 00:10, pero publicarla en ese momento arruinaría el
 * experimento de horarios. El horario es el dato que estamos midiendo, así que la publicación espera
 * a que llegue su hora.
 *
 * La hora se compara contra Argentina (UTC-3, sin horario de verano).
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decidir } from "./horario.mjs";
import { estaCompleto, hayAlgoPublicado, leerRedes, redesQueFaltan } from "./estado-publicacion.mjs";
import { resolver } from "./slug.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const carpeta = join(raiz, "contenido");
const estadoRuta = join(carpeta, "publicado.json");
const forzar = process.argv.includes("--forzar");

const ahora = new Date();
const argentina = new Date(ahora.getTime() - 3 * 60 * 60 * 1000);
const dos = (n) => String(n).padStart(2, "0");
const fecha = `${argentina.getUTCFullYear()}-${dos(argentina.getUTCMonth() + 1)}-${dos(argentina.getUTCDate())}`;
const horaActual = dos(argentina.getUTCHours());

const estado = existsSync(estadoRuta) ? JSON.parse(readFileSync(estadoRuta, "utf8")) : {};

/* REINTENTO POR RED (27/10/2026).
 *
 * Antes: si el día tenía algo publicado, se salteaba entero. Con Instagram arriba y Facebook caído,
 * Facebook no se reintentaba nunca.
 *
 * Ahora: si el día está completo, se saltea. Si falta una red, se vuelve a correr **salteando las que
 * ya salieron** (`--saltar`), así el job horario reintenta solo lo que falta y no puede duplicar lo
 * que ya está. Los registros viejos, sin detalle por red, se respetan: no se reintentan. */
const previo = estado[fecha] ?? null;
const redesPrevias = previo?.redes ?? null;
let saltar = [];

if (previo?.publicado && !forzar) {
  if (!redesPrevias) {
    console.log(`SKIP ya publicado ${fecha} a las ${previo.hora} (registro viejo, sin detalle por red)`);
    process.exit(0);
  }
  const faltanAhora = redesQueFaltan(redesPrevias);
  if (!faltanAhora.length) {
    console.log(`SKIP ya publicado ${fecha} a las ${previo.hora} (completo)`);
    process.exit(0);
  }
  saltar = Object.entries(redesPrevias)
    .filter(([, red]) => red?.ok)
    .map(([nombre]) => nombre);
  console.log(
    `REINTENTO ${fecha}: falta ${faltanAhora.join(", ")}.` +
      (saltar.length ? ` Se saltea lo ya publicado: ${saltar.join(", ")}.` : "")
  );
}

const calendarioRuta = join(carpeta, "calendario.json");
if (!existsSync(calendarioRuta)) {
  console.log("SKIP no hay calendario");
  process.exit(0);
}

const calendario = JSON.parse(readFileSync(calendarioRuta, "utf8"));
const pieza = calendario.dias?.[fecha]?.[0];

if (!pieza) {
  console.log(`SKIP no hay pieza para ${fecha}`);
  process.exit(0);
}

const minutosActuales = argentina.getUTCMinutes();
const minutosAhora = Number(horaActual) * 60 + minutosActuales;
const ahoraTexto = `${horaActual}:${dos(minutosActuales)}`;

/* ANTES: se comparaba la hora contra la hora, y si no coincidía se esperaba. Con la generación
   atrasada, la hora pasaba sin que la pieza existiera y no se publicaba nunca. Ahora, si la hora ya
   pasó y la pieza sigue sin salir, se publica en esta pasada. Ver `horario.mjs`. */
const decision = decidir(pieza.hora, minutosAhora, { forzar });

if (decision.accion === "esperar") {
  console.log(`SKIP todavía no: son las ${ahoraTexto} y la pieza va a las ${pieza.hora}`);
  process.exit(0);
}

/* Si la pieza está aprobada, el atraso no la frena: el dueño la miró y la quiere publicada hoy. Sin
   esto, aprobar a las 21:00 una pieza de las 19:30 no publicaba nada y el día se perdía en silencio. */
if (decision.accion === "tarde" && estado[fecha]?.aprobado === true) {
  console.log(`Aprobada con atraso: se publica igual (la pieza iba a las ${pieza.hora}, son las ${ahoraTexto}).`);
}

if (decision.accion === "tarde" && estado[fecha]?.aprobado !== true) {
  console.log(
    `SKIP fuera de hora: la pieza iba a las ${pieza.hora}, son las ${ahoraTexto} y el atraso es de ${Math.round(decision.atraso / 60)} h.`
  );
  process.exit(0);
}

/* NADA SE PUBLICA SIN APROBACIÓN (27/10/2026). LA APROBACIÓN SE AUTOMATIZÓ (28/10/2026).
   El motor generaba y publicaba solo, así que cada error llegaba al feed y se descubría después: de
   ahí viene el "arreglás una cosa y rompés otra". El corte sigue: la pieza necesita `aprobado: true`.
   Lo que cambió es quién lo pone. Antes era una persona (`modo: aprobar`); ahora lo pone
   `aprobar-auto.mjs` cuando la pieza cumple las exigencias del motor, y esa decisión queda escrita en
   `publicado.json` con su motivo. Si no las cumple, no hay `aprobado` y este bloque frena igual.
   `--forzar` sigue sirviendo para una urgencia. */
if (!forzar && estado[fecha]?.aprobado !== true) {
  console.log(
    `SKIP sin aprobación: la pieza ${fecha} no cumple todavía las exigencias del motor ` +
      "(ver el paso \"Aprobar la pieza si cumple las exigencias\")."
  );
  console.log("::notice::Pieza esperando. Se puede aprobar a mano con modo 'aprobar' si es una urgencia.");
  process.exit(0);
}

if (forzar) {
  console.log(`Modo forzado: se publica ahora (la pieza estaba para las ${pieza.hora})`);
} else if (decision.atraso > 5) {
  console.log(`RECUPERO: la pieza iba a las ${pieza.hora} y no salió. Se publica ahora, ${decision.atraso} min tarde.`);
}

/* Este trabajo corre sin dependencias instaladas (para no gastar minutos). Si el PNG ya existe, se
   usa tal cual; solo se rasteriza cuando falta, y en ese caso hace falta `sharp`. */
  /* Nombre nuevo con identidad, o el viejo si la pieza ya estaba renderizada (slug.mjs). */
  const pngListo = join(carpeta, "publicar", resolver({ ...pieza, fecha }, (n) => existsSync(join(carpeta, "publicar", n)), ".png"));
if (!existsSync(pngListo)) {
try {
  execFileSync(process.execPath, [join(aqui, "publicar.mjs"), "--fecha", fecha], {
    cwd: raiz,
    stdio: "pipe"
  });
} catch (error) {
  console.log(`SKIP no se pudo preparar el PNG (probablemente falte el trabajo de las 00:01): ${error.message.split("\n")[0]}`);
  process.exit(0);
}
} else {
  console.log("PNG ya preparado");
}

let salida = "";
let revento = false;
try {
  salida = execFileSync(
    process.execPath,
    [join(aqui, "publicar-api.mjs"), "--fecha", fecha, ...(saltar.length ? ["--saltar", saltar.join(",")] : [])],
    { cwd: raiz, encoding: "utf8" }
  );
} catch (error) {
  /* SI REVIENTA, NO SE PIERDE EL ESTADO (27/10/2026).
     Antes, un error acá hacía `process.exit(1)` sin escribir nada. Si Instagram ya había publicado y
     el que fallaba era el paso siguiente, la hora próxima veía el estado viejo y **volvía a publicar
     la misma pieza**: el 26/10 pasó exactamente eso. Ahora se recupera la salida parcial y el estado
     se escribe igual: con `redes.ig.ok`, la próxima pasada no republica. */
  salida = `${error.stdout ?? ""}\n${error.stderr ?? ""}\n${error.message ?? ""}`;
  revento = true;
  console.error(`La publicación falló: ${salida.trim().split("\n").slice(0, 3).join(" | ")}`);
}

console.log(salida.trim());

/* EL ESTADO ES POR RED (27/10/2026). Antes era una sola línea:
     const ok = /Instagram publicado/.test(salida);
   Si Instagram salía y Facebook fallaba, el día quedaba "publicado" y Facebook no se reintentaba
   nunca. Ahora `redes` dice qué pasó en cada una, `publicado` significa "hay algo publicado, no
   republicar" y `completo` significa "están todas". */
/* Se MEZCLA con lo que había: en un reintento, las redes salteadas no imprimen nada y si se
   reemplazara el objeto se perdería el registro de lo que sí salió en la pasada anterior. */
const redes = { ...(redesPrevias ?? {}), ...leerRedes(salida) };
const publicado = hayAlgoPublicado(redes);
const completo = estaCompleto(redes);
const faltan = redesQueFaltan(redes);

/* Se guarda el id del post: sin él no se pueden pedir las métricas después. */
const idPublicacion = redes.ig?.id ?? null;
/* El comentario con el enlace se guarda porque es el que hay que fijar a mano: Meta no deja fijarlo
   por API, así que sin este dato habría que buscarlo en cada publicación.
   LA EXPRESIÓN ESTABA MAL (21/12/2026): buscaba "Primer comentario en Instagram: <id>" y el publicador
   imprime "Comentario de Instagram: <id>" (`publicar-api.mjs`). Por eso `comentario_ig` quedó null en
   las 62 publicaciones. Se aceptan las dos formas. */
const comentarioIg =
  (salida.match(/(?:Primer comentario en Instagram|Comentario de Instagram):\s*(\d+)/) ?? [])[1] ?? null;
const comentarioFb = (salida.match(/Primer comentario en Facebook:\s*(\d+)/) ?? [])[1] ?? null;
mkdirSync(carpeta, { recursive: true });
estado[fecha] = {
  /* LA APROBACIÓN SE CONSERVA (28/10/2026). Antes este objeto se escribía desde cero y el `aprobado`
     se perdía: en el historial no quedaba ni quién la dio ni con qué motivo, así que una publicación
     aprobada era indistinguible de una forzada. Ahora viaja al registro con su razón. */
  ...(estado[fecha]?.aprobado === true
    ? {
        aprobado: true,
        aprobadoEl: estado[fecha].aprobadoEl ?? null,
        aprobadoPor: estado[fecha].aprobadoPor ?? "manual",
        aprobadoPorque: estado[fecha].aprobadoPorque ?? null
      }
    : {}),
  /* `publicado` mantiene el significado viejo para no romper a quien lo lee: hay algo publicado. */
  publicado,
  /* Lo nuevo: por red, y si el día quedó completo. */
  completo,
  redes,
  faltan,
  hora: pieza.hora,
  pilar: pieza.pilar,
  media_id: idPublicacion,
  comentario_ig: comentarioIg,
  comentario_fb: comentarioFb,
  /* Cuánto se apartó de la hora sorteada. Sirve para saber si el horario medido es el real. */
  atraso_min: decision.atraso,
  medida: false,
  titular: pieza.titular,
  cuando: new Date().toISOString()
};
writeFileSync(estadoRuta, JSON.stringify(estado, null, 2), "utf8");

if (!completo) {
  console.log(
    `::warning::La publicación quedó incompleta: falta ${faltan.join(", ")}. ` +
      `No se republica para no duplicar${publicado ? " lo que ya salió" : ""}; lo verifica y lo marca "verificar.mjs".`
  );
  console.log(`Redes: ${JSON.stringify(redes)}`);
}

/* En rojo si reventó o si faltó una red: el estado igual quedó escrito arriba, y el paso de guardado
   del workflow corre con `always()`, así que la próxima pasada no va a duplicar. */
process.exit(revento || !completo ? 1 : 0);
