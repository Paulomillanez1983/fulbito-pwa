/**
 * Herramienta local: deja al puente listo para los caminos POR PARTIDO.
 *
 * QUE PROBLEMA ARREGLA
 *
 * El puente organiza todo por nombre de camino, y hasta ahora habia uno solo (`celular`) para todos los
 * partidos. Con un solo camino, dos partidos seguidos entran por el mismo lugar: del lado del canal son la
 * misma transmision, asi que el segundo no abre un video nuevo -sigue el que estaba- y si el envio del
 * partido anterior todavia vive, el nuevo se encuentra el camino ocupado y no sale al aire.
 *
 * QUE HACE ESTE SCRIPT
 *
 * Agrega al archivo del puente dos caminos con comodin -`celular-<sello>` y `celular-youtube-<sello>`-
 * COPIANDO tal cual la configuracion de los caminos que ya existen. No inventa nada: el comando de reenvio
 * ya usa `$MTX_PATH`, que es el nombre del camino, asi que el mismo comando sirve para cualquier partido.
 *
 * Y deja los caminos viejos (`celular`, `celular-youtube`) como estan. Eso es a proposito: asi el cambio se
 * puede prender y apagar desde la app sin tocar el servidor. Primero se corre esto, y recien despues se
 * pone `PUENTE_POR_PARTIDO=1` en la app. Al reves, el video entraria por un camino que el puente no
 * reenvia: el apreton contestaria que si y el canal quedaria en negro.
 *
 * RED DE SEGURIDAD: copia el archivo antes de tocarlo y, si el servicio no queda "active", vuelve solo a
 * la configuracion anterior.
 *
 * Uso:
 *   node auditar-puente-por-partido.mjs <llave ssh>            (revisa y aplica)
 *   node auditar-puente-por-partido.mjs <llave ssh> revisar    (solo muestra como esta: no toca nada)
 *
 *   Ejemplo (PowerShell): node auditar-puente-por-partido.mjs "$env:USERPROFILE\.ssh\fulbito-puente"
 */
import { execFileSync } from "node:child_process";
import { unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const argumentos = process.argv.slice(2);
const sshKey = argumentos[0];
const soloRevisar = argumentos.includes("revisar");
if (!sshKey) {
  console.error("Falta la llave ssh. Uso: node auditar-puente-por-partido.mjs <llave ssh> [revisar]");
  process.exit(1);
}

const DESTINO_SSH = "ubuntu@163.176.127.139";
const SSH = ["-i", sshKey, "-o", "StrictHostKeyChecking=no", "-o", "ConnectTimeout=20", DESTINO_SSH];
const porSsh = (comando) => execFileSync("ssh", [...SSH, comando], { encoding: "utf8" });
const RUTA = "/etc/fulbito-puente/mediamtx.yml";
// Las llaves del camino por partido, tal como quedan escritas en el archivo del puente.
const CLAVES = ["~^celular-[a-z0-9_-]+$", "~^celular-youtube-[a-z0-9_-]+$"];

/** Oculta la clave del canal: la configuracion se puede mostrar, los secretos no. */
const ocultar = (texto) => String(texto).replace(/\b(live2\/|app\/|app#)[^\s"']+/g, "$1CLAVE-OCULTA");

/**
 * Saca del archivo el bloque de un camino, tal cual esta escrito.
 *
 * Un bloque empieza en `  <nombre>:` y sigue hasta la proxima linea que arranca otro camino (dos espacios
 * y una letra) o el final del archivo. Se devuelve crudo a proposito: lo que se copia tiene que ser
 * exactamente lo que ya funciona.
 */
function bloqueDelCamino(yml, nombre) {
  const lineas = yml.split("\n");
  const inicio = lineas.findIndex((linea) => linea.trim() === `${nombre}:`);
  if (inicio === -1) return "";
  const cuerpo = [];
  for (let i = inicio + 1; i < lineas.length; i += 1) {
    if (/^  \S/.test(lineas[i])) break;
    cuerpo.push(lineas[i]);
  }
  return cuerpo.join("\n").replace(/\s+$/, "");
}

console.log("== 1/4 El puente responde y se puede entrar por SSH");
console.log(`   servicio: ${porSsh("systemctl is-active fulbito-puente").trim()}`);

const yml = porSsh(`sudo cat ${RUTA}`);
console.log("== 2/4 Como esta hoy");
console.log(
  yml
    .split("\n")
    .filter((linea) => /^  \S.*:$/.test(linea) || /runOnReady:/.test(linea))
    .map((linea) => "   " + ocultar(linea.trim()).slice(0, 116))
    .join("\n")
);

// El archivo del puente nombra los caminos con comodin entre comillas, porque `~` solo no es un texto.
const yaEsta = CLAVES.some((clave) => yml.includes(clave));
if (soloRevisar) {
  console.log(yaEsta ? "   -> los caminos por partido YA estan" : "   -> los caminos por partido NO estan");
  process.exit(0);
}
if (yaEsta) {
  console.log("== 3/4 Los caminos por partido ya estaban: no se toca nada.");
  console.log("   Para usarlos desde la app: PUENTE_POR_PARTIDO=1 (Production) y volver a desplegar.");
  process.exit(0);
}

const bloqueKick = bloqueDelCamino(yml, "celular");
const bloqueYouTube = bloqueDelCamino(yml, "celular-youtube");
if (!bloqueKick) {
  console.error("FALLO: no encontre el camino `celular` en la configuracion del puente. No se toco nada.");
  process.exit(1);
}
if (bloqueYouTube) console.log("   (tambien esta el camino de YouTube: se copia igual)");

// El comando de reenvio usa `$MTX_PATH`, que es el nombre del camino: el mismo texto sirve para todos.
const nuevoBloque = (clave, cuerpo) => [`  "${clave}":`, cuerpo, ""].join("\n");
const agregados = [
  nuevoBloque(CLAVES[0], bloqueKick),
  ...(bloqueYouTube ? [nuevoBloque(CLAVES[1], bloqueYouTube)] : [])
].join("\n");

// Se insertan justo antes de los caminos viejos, que quedan intactos.
const nuevo = yml.replace(/^  celular:/m, `${agregados}  celular:`);

console.log("== 3/4 Subiendo la configuracion");
const temporal = join(tmpdir(), "mediamtx-por-partido.yml");
writeFileSync(temporal, nuevo, "utf8");
execFileSync("scp", ["-i", sshKey, "-o", "StrictHostKeyChecking=no", temporal, `${DESTINO_SSH}:/tmp/mediamtx-nuevo.yml`]);
unlinkSync(temporal);

porSsh(`sudo cp ${RUTA} ${RUTA}.bak-por-partido`);
porSsh(`sudo cp /tmp/mediamtx-nuevo.yml ${RUTA} && rm -f /tmp/mediamtx-nuevo.yml`);
porSsh("sudo systemctl restart fulbito-puente");
porSsh("sleep 4");

const estado = porSsh("systemctl is-active fulbito-puente").trim();
if (estado !== "active") {
  // Mejor como estaba que un puente caido: sin puente no sale NINGUN vivo.
  porSsh(`sudo cp ${RUTA}.bak-por-partido ${RUTA} && sudo systemctl restart fulbito-puente`);
  console.error("FALLO: la configuracion nueva no arranco. Se volvio a la anterior.");
  process.exit(1);
}

console.log("== 4/4 Comprobado");
console.log(`   servicio: ${estado}`);
console.log(
  porSsh(`sudo grep -n -E '^  "~\\^celular|^  celular' ${RUTA}`)
    .split("\n")
    .filter(Boolean)
    .map((linea) => "   " + ocultar(linea))
    .join("\n")
);

console.log("");
console.log("LISTO: el puente ya conoce los caminos por partido, y los viejos siguen funcionando.");
console.log("Falta el otro lado, que es desde la app (Vercel, Production):");
console.log("   1) agregar  PUENTE_POR_PARTIDO=1");
console.log("   2) volver a desplegar para que la app lo lea");
console.log("   3) transmitir dos partidos seguidos y comprobar que cada uno abre SU transmision");
console.log("");
console.log("Para volver atras: sacar PUENTE_POR_PARTIDO. La app vuelve al camino de siempre, sin tocar el servidor.");
