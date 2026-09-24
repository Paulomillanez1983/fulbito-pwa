/**
 * Revisa que los tests de `tests/security` no dependan del fin de linea del working copy.
 *
 * POR QUE ESTO IMPORTA Y NO ES UNA MANIA: los tests leen los archivos del repo y les hacen
 * expresiones regulares multilinea. Si el test NO normaliza CRLF y la maquina tiene el working copy
 * en CRLF (que es lo que hace git en Windows), las regex que buscan `;\n` no encuentran nada y el
 * test falla — o peor, pasa por casualidad. En un clon de Linux el mismo test ve LF y da distinto.
 *
 * O sea: sin normalizar, el resultado del test depende del sistema operativo que lo corre, y un test
 * que cambia de veredicto segun donde se ejecute no protege nada.
 *
 * Uso: node scripts/revisar-tests-crlf.mjs
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DIR = "tests/security";
const NORMALIZA = /replace\(\/\\r\\n\/g/;

let fragiles = 0;

for (const nombre of readdirSync(DIR).sort()) {
  const ruta = join(DIR, nombre);
  const texto = readFileSync(ruta, "utf8");
  if (!/readFileSync/.test(texto)) continue;
  const normaliza = NORMALIZA.test(texto);
  if (normaliza) continue;
  fragiles++;
  console.log(`SIN NORMALIZAR  ${nombre}`);
}

console.log(
  fragiles
    ? `\n${fragiles} archivo(s) leen archivos sin normalizar CRLF: su resultado depende del sistema operativo.`
    : "\nTodos los tests normalizan CRLF."
);
