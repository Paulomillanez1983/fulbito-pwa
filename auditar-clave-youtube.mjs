/**
 * Herramienta local: saca la dirección de ingesta y la clave del canal de YouTube de Fulbito.
 *
 * Usa las credenciales de produccion (client id, client secret y refresh token) que se bajan con
 * `vercel env pull`. Es el paso que hace que nadie tenga que pegar claves a mano: la app ya tiene el
 * permiso del canal, asi que la clave se pide sola cuando se necesita.
 *
 * Uso: node auditar-clave-youtube.mjs <archivo del env>
 * Va con el prefijo `auditar-` y por eso no sube en los despliegues.
 */
import { readFileSync } from "node:fs";

const env = readFileSync(process.argv[2], "utf8");
const mapa = {};
for (const linea of env.split("\n")) {
  const corte = linea.indexOf("=");
  if (corte > 0) mapa[linea.slice(0, corte).trim()] = linea.slice(corte + 1).trim().replace(/^"|"$/g, "");
}

const cuerpo = new URLSearchParams({
  client_id: mapa.YOUTUBE_CLIENT_ID ?? "",
  client_secret: mapa.YOUTUBE_CLIENT_SECRET ?? "",
  grant_type: "refresh_token",
  refresh_token: mapa.YOUTUBE_REFRESH_TOKEN ?? ""
});

const respuesta = await fetch("https://oauth2.googleapis.com/token", { body: cuerpo, method: "POST" });
const tokens = await respuesta.json();
if (!tokens.access_token) {
  console.log("NO se pudo autenticar:", JSON.stringify(tokens).slice(0, 240));
  process.exit(1);
}
console.log("permiso del canal: OK");

const cabeceras = { Authorization: `Bearer ${tokens.access_token}` };
const lista = await (await fetch("https://www.googleapis.com/youtube/v3/liveStreams?part=id,snippet,cdn&mine=true", { headers: cabeceras })).json();
if (!lista.items?.length) {
  console.log("El canal no tiene ninguna transmision creada (liveStreams vacio).");
  process.exit(1);
}
for (const stream of lista.items) {
  console.log(`nombre=${stream.snippet.title}`);
  console.log(`ingesta=${stream.cdn.ingestionInfo.ingestionAddress}`);
  console.log(`clave=${stream.cdn.ingestionInfo.streamName}`);
}
