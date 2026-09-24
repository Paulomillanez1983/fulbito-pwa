/**
 * Busca restos de la corrupcion de encoding que introdujo un reemplazo masivo con PowerShell.
 *
 * Por que existe: esa corrupcion no rompe el build ni ningun test — solo hace que al usuario le
 * llegue "Â·" en vez de "·", o "ElegÃ" en vez de "Elegí". Se arreglo una vez leyendo la lista de
 * palabras sospechosas, y volver a mirarlo a ojo es como no mirarlo. Esto lo hace en un segundo.
 *
 * Los dos patrones son la firma de UTF-8 leido como cp1252:
 *   "Ã", "Â", "â"  -> el byte alto de una secuencia UTF-8 de dos o tres bytes.
 *   U+FFFD        -> el caracter de reemplazo que queda cuando ya no se puede recuperar.
 *
 * Uso: node scripts/buscar-encoding-roto.mjs
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, extname } from "node:path";

const IGNORAR = new Set(["node_modules", ".next", ".git", ".vercel", "capturas"]);
const EXTENSIONES = new Set([".ts", ".tsx", ".mjs", ".js", ".jsx", ".css", ".json", ".md", ".sql"]);
const FIRMAS = /[\u00c3\u00c2\u00e2\ufffd]/;

const hallazgos = [];

function recorrer(dir) {
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORAR.has(entrada.name)) continue;
    const ruta = join(dir, entrada.name);
    if (entrada.isDirectory()) {
      recorrer(ruta);
      continue;
    }
    if (!EXTENSIONES.has(extname(entrada.name))) continue;
    const lineas = readFileSync(ruta, "utf8").split(/\r?\n/);
    lineas.forEach((linea, i) => {
      if (FIRMAS.test(linea)) hallazgos.push(`${ruta}:${i + 1}: ${linea.trim().slice(0, 130)}`);
    });
  }
}

recorrer(".");

if (!hallazgos.length) {
  console.log("Sin basura de encoding en el codigo.");
} else {
  console.log(`${hallazgos.length} linea(s) con basura de encoding:\n`);
  for (const h of hallazgos) console.log("  " + h);
}
