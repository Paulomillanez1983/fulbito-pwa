/**
 * Pruebas contra la base REAL. Sirven para no afirmar cosas del esquema sin evidencia.
 *
 * Uso: node scripts/probar-rpc-mapa.mjs
 * Lee las claves publicas de .env.local.
 *
 * Cubre dos cosas:
 *  1. `professors_mapa`: la llamada que hace el mapa (los NOMBRES de los parametros no los valida
 *     el typecheck; si uno se llamara distinto, todo compilaria y el mapa caeria al respaldo en
 *     silencio).
 *  2. Que columnas existen de verdad en `professors`, en particular si hay una de Google Maps.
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

/** La misma llamada que hace `professors-screen.tsx`, con las coordenadas de Villa Cornu. */
const { data, error } = await supabase.rpc("professors_mapa", {
  p_lat: -31.310099,
  p_lng: -64.27541,
  p_radio_km: 25,
  p_kinds: null,
  p_limit: 2000
});

console.log("[professors_mapa] error:", error ? `${error.code ?? ""} ${error.message}` : "ninguno");
console.log("[professors_mapa] filas:", Array.isArray(data) ? data.length : "no es array");
if (Array.isArray(data) && data[0]) {
  console.log("[professors_mapa] columnas:", Object.keys(data[0]).join(", "));
}

/** ¿Existe `professors.google_maps_url`? Se pregunta de verdad, no se supone. */
const conMaps = await supabase
  .from("professors")
  .select("id,name,slug,neighborhood,google_maps_url")
  .eq("slug", "paulo-millanez-muff0t4z")
  .maybeSingle();

console.log(
  "[professors.google_maps_url] error:",
  conMaps.error ? `${conMaps.error.code ?? ""} ${conMaps.error.message}` : "ninguno"
);
if (conMaps.data) {
  console.log("[professors.google_maps_url] valor:", JSON.stringify(conMaps.data.google_maps_url));
}
