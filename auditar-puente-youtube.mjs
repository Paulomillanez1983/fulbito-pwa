/**
 * Herramienta local: deja lista la salida a YouTube en el servidor del puente.
 *
 * Hace dos cosas, sin que nadie pegue nada a mano y sin imprimir ningun secreto:
 *  1. Le pide a YouTube la clave del canal (con las credenciales que ya estan en produccion y el permiso
 *     que se autorizo una sola vez).
 *  2. Agrega en MediaMTX un camino nuevo (`celular-youtube`) que reenvia a YouTube con el mismo metodo
 *     que Kick: la imagen se COPIA y el sonido se convierte a AAC.
 *
 * Red de seguridad: antes de tocar el archivo hace copia, y si el servicio no queda "active" vuelve solo
 * a la configuracion anterior. Tambien borra el archivo temporal (que lleva la clave dentro).
 *
 * Uso: node auditar-puente-youtube.mjs <archivo del env> <llave ssh>
 * Va con el prefijo `auditar-` y por eso no sube en los despliegues.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const argumentos = process.argv.slice(2);
// Se puede llamar solo con la llave (el archivo del env lo baja el script) o con los dos datos.
const sshKey = argumentos.length > 1 ? argumentos[1] : argumentos[0];
const envPath = argumentos.length > 1 ? argumentos[0] : "";
if (!sshKey) {
  console.error("Falta la llave ssh");
  process.exit(1);
}

const DESTINO_SSH = "ubuntu@163.176.127.139";
const SSH = ["-i", sshKey, "-o", "StrictHostKeyChecking=no", DESTINO_SSH];
const porSsh = (comando) => execFileSync("ssh", [...SSH, comando], { encoding: "utf8" });

/*
 * 1) Las credenciales de produccion (nunca se imprimen).
 *
 * Si no me pasan el archivo con las variables, las baja el propio script con el CLI de Vercel: asi no
 * depende de encadenar comandos en la consola (que en este entorno se desvia de shell y rompe las comillas).
 */
let rutaEnv = envPath;
let envPrestado = false;
if (!rutaEnv || !existsSync(rutaEnv)) {
  rutaEnv = join(tmpdir(), "fulbito-env-produccion.txt");
  const cli = "C:\\Users\\paulo\\AppData\\Roaming\\npm\\node_modules\\vercel\\dist\\index.js";
  execFileSync("node", [cli, "env", "pull", rutaEnv, "--environment=production", "--yes"], { cwd: process.cwd() });
  envPrestado = true;
}
const env = readFileSync(rutaEnv, "utf8");
const mapa = {};
for (const linea of env.split("\n")) {
  const corte = linea.indexOf("=");
  if (corte > 0) mapa[linea.slice(0, corte).trim()] = linea.slice(corte + 1).trim().replace(/^"|"$/g, "");
}

// 2) Permiso + clave del canal.
const cuerpo = new URLSearchParams({
  client_id: mapa.YOUTUBE_CLIENT_ID ?? "",
  client_secret: mapa.YOUTUBE_CLIENT_SECRET ?? "",
  grant_type: "refresh_token",
  refresh_token: mapa.YOUTUBE_REFRESH_TOKEN ?? ""
});
const tokens = await (await fetch("https://oauth2.googleapis.com/token", { body: cuerpo, method: "POST" })).json();
if (!tokens.access_token) {
  console.log("FALLO: no se pudo autenticar con YouTube (revisar las credenciales de produccion)");
  process.exit(1);
}
console.log("permiso del canal: OK");

const lista = await (
  await fetch("https://www.googleapis.com/youtube/v3/liveStreams?part=id,snippet,cdn&mine=true", {
    headers: { Authorization: `Bearer ${tokens.access_token}` }
  })
).json();
const stream = lista.items?.[0];
if (!stream) {
  console.log("FALLO: el canal no tiene ninguna transmision creada en YouTube");
  process.exit(1);
}
// La direccion de ingesta que devuelve la API es rtmp://; el puente va con rtmps (cifrado).
const destino = "rtmps://a.rtmp.youtube.com/live2/" + stream.cdn.ingestionInfo.streamName;
console.log("clave del canal: OK (no se imprime)");

// 3) El archivo de configuracion del puente.
const yml = porSsh("cat /etc/fulbito-puente/mediamtx.yml");
if (yml.includes("celular-youtube:")) {
  console.log("El camino de YouTube ya estaba en la configuracion: no se toca nada mas.");
  process.exit(0);
}

const prefijo = "ffmpeg -hide_banner -loglevel warning -nostdin -i rtsp://127.0.0.1:$RTSP_PORT/$MTX_PATH -c:v copy -c:a aac -b:a 128k -ar 48000 -f flv ";
const linea = '    runOnReady: "' + prefijo + destino + '"';
const bloque = [
  "  celular-youtube:",
  "    # Salida a YouTube: mismo metodo que Kick (la imagen se copia y el sonido pasa a AAC).",
  linea,
  "    runOnReadyRestart: yes",
  ""
].join("\n");

if (!/^  celular:/m.test(yml)) {
  console.log("FALLO: no encontre el camino `celular` en la configuracion del puente");
  process.exit(1);
}
const nuevo = yml.replace(/^  celular:/m, bloque + "  celular:");

const temporal = join(tmpdir(), "mediamtx-nuevo.yml");
writeFileSync(temporal, nuevo, "utf8");

// 4) Subir, hacer copia, reiniciar y comprobar.
execFileSync("scp", ["-i", sshKey, "-o", "StrictHostKeyChecking=no", temporal, `${DESTINO_SSH}:/tmp/mediamtx-nuevo.yml`]);
unlinkSync(temporal);
console.log("configuracion nueva subida");

porSsh("sudo cp /etc/fulbito-puente/mediamtx.yml /etc/fulbito-puente/mediamtx.yml.bak");
porSsh("sudo cp /tmp/mediamtx-nuevo.yml /etc/fulbito-puente/mediamtx.yml && rm -f /tmp/mediamtx-nuevo.yml");
porSsh("sudo systemctl restart fulbito-puente");
execFileSync("ssh", [...SSH, "sleep 4"], { encoding: "utf8" });

const estado = porSsh("systemctl is-active fulbito-puente").trim();
if (estado !== "active") {
  // Se vuelve a la configuracion anterior: mejor como estaba que un puente caido.
  porSsh("sudo cp /etc/fulbito-puente/mediamtx.yml.bak /etc/fulbito-puente/mediamtx.yml && sudo systemctl restart fulbito-puente");
  console.log("FALLO: la configuracion nueva no arranco, se volvio a la anterior");
  process.exit(1);
}

// Se borra el archivo de variables si lo bajamos nosotros: no queda ningun secreto en disco.
if (envPrestado && existsSync(rutaEnv)) unlinkSync(rutaEnv);

console.log("puente al aire con la salida de YouTube: OK");
console.log(porSsh("sudo grep -n -A3 'celular-youtube' /etc/fulbito-puente/mediamtx.yml | sed 's/live2\\/.*/live2\\/CLAVE-OCULTA/'"));
