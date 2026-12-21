#!/usr/bin/env node
/**
 * PODAR EL BUCKET `social` DE SUPABASE (21/12/2026)
 *
 *   node scripts/social/podar-storage.mjs             → borra lo que tenga más de 21 días
 *   node scripts/social/podar-storage.mjs --simular   → dice qué borraría, sin borrar
 *   SOCIAL_DIAS_STORAGE=14 node scripts/social/podar-storage.mjs
 *
 * POR QUÉ EXISTE. Instagram no acepta archivos: acepta URLs públicas. Por eso `publicar-api.mjs` sube
 * a Supabase Storage (bucket `social`, carpeta `posts/`) las placas del carrusel, la portada de
 * Facebook y el video del día. Meta los descarga una vez y listo; el objeto no lo usa nadie más
 * (la app no lee este bucket).
 *
 * EL PROBLEMA MEDIDO EL 21/12/2026. El bucket tenía 328 objetos y 731,8 MB (~12 MB por día), y el
 * proyecto está en el plan gratuito: 1 GB de Storage en total (1.024 MB), con 738,9 MB ya usados entre
 * todos los buckets. A este ritmo se llenaba en unos tres meses y la publicación empezaría a fallar
 * con "Storage rechazó el video". Nada borraba lo viejo solo.
 *
 * QUÉ BORRA. Sólo `posts/` y sólo lo que tenga más de `SOCIAL_DIAS_STORAGE` días (21 por defecto: Meta
 * ya lo ingirió y ninguna métrica ni verificación vuelve a pedir esa URL). No toca `carousel/` ni
 * `reels/` (tres archivos de una prueba del 21/10, 3 MB: no vale la pena tocarlos).
 *
 * CÓMO FALLA. Si faltan las claves o la API no contesta, lo dice y sale en 0: la poda es
 * mantenimiento y nunca puede tumbar una publicación.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");

/* Mismas claves y mismo `.env.local` que el resto de los scripts sociales (para correrlo a mano). */
function leerEnv() {
  const ruta = join(raiz, ".env.local");
  const pares = {};
  if (existsSync(ruta)) {
    for (const linea of readFileSync(ruta, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
      const m = linea.replace(/^\uFEFF/, "").match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
      if (m) pares[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
    }
  }
  const env = { ...pares, ...process.env };
  for (const k of Object.keys(env)) if (typeof env[k] === "string") env[k] = env[k].replace(/^\uFEFF/, "").trim();
  return env;
}

const env = leerEnv();
const BUCKET = "social";
/* Sin barra final: la API lista por carpeta (`prefix: "posts"`). Con "posts/" devolvía 0 objetos. */
const CARPETA = "posts";
const DIAS = Number(env.SOCIAL_DIAS_STORAGE ?? 21);
const simular = process.argv.includes("--simular");

const url = String(env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
const clave = env.SUPABASE_SERVICE_ROLE_KEY ?? "";

const mb = (objetos) =>
  (objetos.reduce((suma, o) => suma + Number(o?.metadata?.size ?? 0), 0) / 1048576).toFixed(1).replace(".", ",");

if (!url || !clave) {
  console.log("podar: faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY; no se toca nada.");
  process.exit(0);
}

const cabeceras = { apikey: clave, Authorization: `Bearer ${clave}`, "Content-Type": "application/json" };

async function listar() {
  const todos = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await fetch(`${url}/storage/v1/object/list/${BUCKET}`, {
      method: "POST",
      headers: cabeceras,
      body: JSON.stringify({ prefix: CARPETA, limit: 1000, offset, sortBy: { column: "created_at", order: "asc" } })
    });
    if (!r.ok) throw new Error(`list ${r.status} ${(await r.text()).slice(0, 200)}`);
    const lote = await r.json();
    if (!Array.isArray(lote) || lote.length === 0) break;
    todos.push(...lote);
    if (lote.length < 1000) break;
  }
  return todos;
}

async function borrar(prefixes) {
  const r = await fetch(`${url}/storage/v1/object/${BUCKET}`, {
    method: "DELETE",
    headers: cabeceras,
    body: JSON.stringify({ prefixes })
  });
  if (!r.ok) throw new Error(`delete ${r.status} ${(await r.text()).slice(0, 200)}`);
}

try {
  const objetos = (await listar())
    /* Las subcarpetas vienen con id null; y el nombre puede venir con o sin la carpeta delante. */
    .filter((o) => typeof o?.name === "string" && o.id)
    .map((o) => ({ ...o, name: o.name.startsWith(`${CARPETA}/`) ? o.name : `${CARPETA}/${o.name}` }));
  const corte = Date.now() - DIAS * 86400000;
  const viejos = objetos.filter((o) => {
    /* Sin fecha no se borra: ante la duda, se conserva. */
    const cuando = Date.parse(o.created_at ?? o.updated_at ?? "");
    return Number.isFinite(cuando) && cuando < corte;
  });
  const quedan = objetos.filter((o) => !viejos.includes(o));

  console.log(
    `podar: bucket ${BUCKET}/${CARPETA} · ${objetos.length} objetos (${mb(objetos)} MB) · ` +
      `${viejos.length} con más de ${DIAS} días (${mb(viejos)} MB)`
  );

  if (simular) {
    for (const o of viejos.slice(0, 8)) console.log(`  - ${o.name}  ${o.created_at}`);
    console.log(viejos.length > 8 ? `  … y ${viejos.length - 8} más. (simulación: no se borró nada)` : "(simulación: no se borró nada)");
    process.exit(0);
  }

  let borrados = 0;
  for (let i = 0; i < viejos.length; i += 100) {
    const trozo = viejos.slice(i, i + 100).map((o) => o.name);
    await borrar(trozo);
    borrados += trozo.length;
  }

  console.log(
    `podar: ${borrados} borrados · quedan ${quedan.length} objetos (${mb(quedan)} MB) · antes ${mb(objetos)} MB`
  );
} catch (error) {
  console.log(`::warning::No se pudo podar el bucket ${BUCKET}: ${String(error.message ?? error).slice(0, 200)}`);
}
process.exit(0);
