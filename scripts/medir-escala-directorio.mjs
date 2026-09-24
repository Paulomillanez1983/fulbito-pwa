/**
 * Mide lo que de verdad pesa el directorio, para no contestar "si, escala" o "no, no escala"
 * de memoria.
 *
 * La pregunta del usuario fue concreta: "esto va a servir para uso masivo, para mas de 100.000
 * usuarios". La respuesta no se opina: se mide el peso de UNA fila real, se multiplica por el
 * numero que se quiere soportar, y se mira si eso puede viajar a un telefono.
 *
 * Uso: node scripts/medir-escala-directorio.mjs
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const crudo = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const env = Object.fromEntries(
  crudo
    .split(/\r?\n/)
    .filter((linea) => linea && !linea.trim().startsWith("#"))
    .map((linea) => {
      const corte = linea.indexOf("=");
      return [linea.slice(0, corte).trim(), linea.slice(corte + 1).trim()];
    })
);

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

const COLUMNAS_DIRECTORIO =
  "id,slug,name,neighborhood,kind,disciplines,bio,phone,instagram_url,photo_url,latitude,longitude";
const COLUMNAS_MAPA = "id,name,neighborhood,kind,disciplines,bio,phone,instagram_url,photo_url,latitude,longitude,km";

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

function informe(titulo, fila, columnas) {
  if (!fila) {
    console.log(`\n${titulo}: SIN FILAS (no se puede medir el peso por fila).`);
    return null;
  }
  const bytes = Buffer.byteLength(JSON.stringify(fila), "utf8");
  console.log(`\n${titulo}`);
  console.log(`  columnas que viajan : ${columnas.split(",").length}`);
  console.log(`  peso de UNA fila    : ${bytes} bytes`);
  for (const n of [1_000, 10_000, 100_000]) {
    console.log(`  con ${String(n).padStart(7)} fichas : ${kb(bytes * n)}`);
  }
  return bytes;
}

// 1. El directorio, tal cual lo pide la pantalla hoy: sin limit, sin paginacion.
const dir = await supabase.from("professors").select(COLUMNAS_DIRECTORIO).eq("status", "verified");
const bytesDirectorio = informe(
  "DIRECTORIO (lo que pide components/professors-screen.tsx -> loadProfessors)",
  dir.data?.[0] ?? null,
  COLUMNAS_DIRECTORIO
);

// Cuantas filas hay publicadas hoy (conteo exacto, no una estimacion).
const conteo = await supabase
  .from("professors")
  .select("id", { count: "exact", head: true })
  .eq("status", "verified");
console.log(`\nFichas publicadas hoy: ${conteo.count ?? "?"}`);

// 2. El mapa por radio: cuantas filas devuelve y cuanto pesan.
const mapa = await supabase.rpc("professors_mapa", {
  p_lat: -34.6083,
  p_lng: -58.3712,
  p_radio_km: 25,
  p_kinds: null,
  p_limit: 2000
});
informe("MAPA por radio (professors_mapa, 25 km de Plaza de Mayo)", mapa.data?.[0] ?? null, COLUMNAS_MAPA);

// 3. El limite real del servidor: se pide mas de lo que puede dar y se lee hasta donde llego.
//    Es la diferencia entre "no hay tope" y "hay un tope y te enteras o no".
const sonda = await supabase.from("professors").select("id").eq("status", "verified").range(0, 99_999);
console.log(`\nSonda de tope del servidor: se pidieron 100.000 filas, llegaron ${sonda.data?.length ?? "?"}.`);
console.log(`  (si el numero es menor que el total y no hay error, el tope existe y TRUNCA EN SILENCIO)`);

if (bytesDirectorio) {
  console.log("\n--- Veredicto medido ---");
  console.log(`  Un telefono en 4G tarda ~1 s por cada 1,5 MB.`);
  for (const n of [1_000, 10_000, 100_000]) {
    const segundos = ((bytesDirectorio * n) / (1.5 * 1024 * 1024)).toFixed(1);
    console.log(`  ${String(n).padStart(7)} fichas: ${kb(bytesDirectorio * n).padStart(9)}  ~${segundos} s de descarga`);
  }
}
