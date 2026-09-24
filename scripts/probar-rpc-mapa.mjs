/**
 * Prueba la llamada que hace el mapa contra la base de verdad.
 *
 * Existe porque compilar no alcanza: el typecheck valida que TypeScript este conforme, pero no que
 * los NOMBRES de los parametros existan del lado del servidor. Si `p_kinds` se llamara distinto, o
 * `p_radio_km` no existiera, todo compilaria igual y el mapa se quedaria sin datos en silencio,
 * cayendo siempre al respaldo sin que nadie se entere.
 *
 * Uso: node scripts/probar-rpc-mapa.mjs
 * Lee las claves publicas de .env.local.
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

console.log("error:", error ? `${error.code ?? ""} ${error.message}` : "ninguno");
console.log("filas:", Array.isArray(data) ? data.length : "no es array");
if (Array.isArray(data) && data[0]) {
  const f = data[0];
  console.log("primera:", JSON.stringify({ name: f.name, kind: f.kind, neighborhood: f.neighborhood, km: f.km }));
  console.log("columnas:", Object.keys(f).join(", "));
}

/** Y con el filtro por tipo, para comprobar que `p_kinds` viaja como array de texto. */
const soloClubes = await supabase.rpc("professors_mapa", {
  p_lat: -31.310099,
  p_lng: -64.27541,
  p_radio_km: 25,
  p_kinds: ["club"],
  p_limit: 2000
});
console.log("solo clubes -> error:", soloClubes.error ? soloClubes.error.message : "ninguno", "| filas:", soloClubes.data?.length);
