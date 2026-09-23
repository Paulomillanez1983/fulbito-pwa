/**
 * Herramienta local: arma el enlace "Larix Grove" del canal de Kick.
 *
 * Sirve para probar la idea de un toque: el enlace lleva el destino (servidor + clave) y la grafica
 * adentro, asi que al tocarlo en el telefono la app de transmision se abre con todo cargado.
 *
 * Va con el prefijo `auditar-` y por eso no sube en los despliegues. Uso:
 *   node auditar-grove.mjs <idDePartido> <archivoDeSalida>
 */
import { readFileSync, writeFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

const [matchId, salida] = process.argv.slice(2);
if (!matchId) {
  console.error("Falta el id del partido.");
  process.exit(1);
}

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.trim().startsWith("#") && line.includes("="))
    .map((line) => {
      const corte = line.indexOf("=");
      return [line.slice(0, corte).trim(), line.slice(corte + 1).trim().replace(/^["']|["']$/g, "")];
    })
);

const clave = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, clave);

const { data, error } = await supabase
  .from("live_stream_credentials")
  .select("provider, stream_url, stream_key, updated_at")
  .eq("provider", "kick")
  .maybeSingle();

if (error || !data) {
  console.error("error:", error?.message ?? "sin credenciales de Kick");
  process.exit(1);
}

// El destino completo, como lo pide cualquier app: la direccion y la clave pegadas.
const servidor = String(data.stream_url ?? "").replace(/\/+$/, "");
const claveDeKick = String(data.stream_key ?? "");
const destino = claveDeKick && !servidor.endsWith(claveDeKick) ? `${servidor}/${claveDeKick}` : servidor;

const grafica = `https://fulbito-pwa.vercel.app/overlay/${matchId}`;
const parametros = [
  `conn[][url]=${encodeURIComponent(destino)}`,
  "conn[][name]=Fulbito%20TV",
  "conn[][mode]=av",
  "conn[][active]=on",
  // La grafica como capa web encima del video (el marcador en vivo).
  `widget[][url]=${encodeURIComponent(grafica)}`,
  "widget[][name]=Grafica%20Fulbito%20TV",
  "widget[][mode]=s",
  "widget[][w]=1920",
  "widget[][h]=1080",
  "widget[][fps]=30",
  "overlay[][type]=txt",
  "overlay[][text]=%3C%25date('dd%2FMM%20HH%3Amm'%2C%20en_US)%25%3E",
  "overlay[][x]=0.02",
  "overlay[][y]=0.02",
  "overlay[][size]=0.9"
];
const grove = `larix://set/v1?${parametros.join("&")}`;

if (salida) writeFileSync(salida, grove, "utf8");

// Nunca se imprime la clave: solo se muestra de donde sale y cuantos caracteres tiene.
console.log(`servidor: ${servidor}`);
console.log(`clave: ${claveDeKick.slice(0, 8)}... (${claveDeKick.length} caracteres)`);
console.log(`destino armado: ${servidor}/${claveDeKick.slice(0, 8)}...`);
console.log(`grafica: ${grafica}`);
console.log(`largo del enlace Grove: ${grove.length}`);
