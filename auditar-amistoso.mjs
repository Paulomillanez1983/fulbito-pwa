/**
 * Herramienta local: lista los ultimos amistosos con el nombre de sus equipos.
 *
 * Es para poder abrir la grafica de un partido real (`/overlay/<id>`) sin tener que buscarlo a mano
 * en la base. Va con el prefijo `auditar-` y por eso no sube en los despliegues.
 */
import { readFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.trim().startsWith("#") && line.includes("="))
    .map((line) => {
      const corte = line.indexOf("=");
      // Algunas herramientas escriben el valor entre comillas: hay que sacarlas.
      const valor = line.slice(corte + 1).trim().replace(/^["']|["']$/g, "");
      return [line.slice(0, corte).trim(), valor];
    })
);

const clave = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, clave);

const { data, error } = await supabase
  .from("friendly_matches")
  .select("id,title,status,home_score,away_score,created_at,home_team_id,away_team_id")
  .order("created_at", { ascending: false })
  .limit(10);

if (error) {
  console.error("error:", error.message);
  process.exit(1);
}

const ids = [...new Set((data ?? []).flatMap((f) => [f.home_team_id, f.away_team_id]).filter(Boolean))];
const { data: teams } = await supabase.from("teams").select("id,name,short_name").in("id", ids);
const nombre = new Map((teams ?? []).map((t) => [t.id, t.name]));

for (const f of data ?? []) {
  const local = nombre.get(f.home_team_id) ?? "?";
  const visita = nombre.get(f.away_team_id) ?? "?";
  console.log(`${f.id} | ${local} vs ${visita} | ${f.status} | ${f.home_score}-${f.away_score} | ${f.created_at}`);
}
