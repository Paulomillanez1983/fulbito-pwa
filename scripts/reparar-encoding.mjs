/**
 * Repara el dano de codificacion que introdujo el reemplazo masivo del dominio con PowerShell.
 *
 * QUE PASO. El cambio de dominio se hizo con PowerShell asi:
 *     $c = Get-Content -LiteralPath $p -Raw       # en PS 5.1 esto lee el archivo como ANSI (cp1252)
 *     Set-Content -LiteralPath $p -Encoding UTF8  # y lo vuelve a escribir como UTF-8, con BOM
 *
 * Los archivos estan en UTF-8. Al leerlos como cp1252, cada acento se convierte en basura
 * ("Cordoba" con acento -> "CÃ³rdoba") y asi queda guardado. Es doble codificacion clasica, mas un
 * BOM al principio de cada archivo.
 *
 * COMO SE REPARA. Al reves: se toman los bytes UTF-8 del archivo y se decodifican como cp1252, lo
 * que devuelve el texto original.
 *
 * POR QUE NO SE USA TextDecoder("windows-1252"). Porque Node solo lo soporta si fue compilado con
 * ICU completo, y cuando no lo tiene TIRA UNA EXCEPCION. Eso fue lo que paso en el primer intento:
 * el script murio, no reparo nada y no quedo claro por que. Ahora la tabla de cp1252 esta escrita
 * a mano: no depende de como este compilado Node.
 *
 * RED DE SEGURIDAD: la reparacion solo se aplica si REALMENTE reduce la cantidad de basura. Un
 * archivo sano no se toca.
 *
 * Uso: node scripts/reparar-encoding.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";

const ARCHIVOS = [
  "lib/site.ts",
  "app/layout.tsx",
  "components/arena-experience.tsx",
  "components/external-browser-gate.tsx",
  "app/api/reverse-geocode/route.ts",
  "lib/kick-live.ts",
  "scripts/renderizar-og-puestos.mjs",
  "app/globals.css",
  // Este no fue parte del cambio de dominio: se corrompio despues, con el mismo patron de
  // PowerShell, al agregarle `slug` al select del perfil propio. Si se usa PowerShell para editar
  // texto con acentos, este es el precio.
  "components/professors-screen.tsx"
];

const MARCADORES = /Ã|Â|â€|ï»¿/g;

/**
 * cp1252 es latin1 salvo en el rango 0x80-0x9F, donde pone comillas tipograficas, guiones largos y
 * el simbolo del euro en vez de caracteres de control. Solo esa parte hace falta a mano.
 */
const CP1252_ALTOS = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020,
  0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152,
  0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022,
  0x96: 0x2013, 0x97: 0x2014, 0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a,
  0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178
};

/**
 * La direccion de la reparacion, que en el primer intento estuvo al reves.
 *
 * El dano fue: bytes UTF-8 correctos -> leidos como cp1252 (queda un texto con basura) -> guardados
 * como UTF-8. Para deshacerlo hay que ir en el sentido contrario: tomar el texto con basura, volver
 * a sus bytes ORIGINALES interpretando cada caracter como cp1252, y recien ahi decodificar esos
 * bytes como UTF-8.
 *
 * Lo que habia antes tomaba los bytes del texto YA corrupto y los decodificaba como cp1252, lo que
 * simplemente devuelve el mismo texto corrupto: una operacion que no hace nada, y por eso el script
 * informaba "ya estaba sano" sin reparar nada.
 */
const CP1252_INVERSA = new Map();
for (let byte = 0; byte <= 0xff; byte += 1) CP1252_INVERSA.set(byte, byte);
for (const [byte, punto] of Object.entries(CP1252_ALTOS)) CP1252_INVERSA.set(punto, Number(byte));

function reparar(texto) {
  const bytes = [];
  for (const caracter of texto) {
    const punto = caracter.codePointAt(0);
    const byte = CP1252_INVERSA.get(punto);
    if (byte === undefined) {
      // Un caracter que cp1252 no representa: no lo toca, lo deja tal cual.
      bytes.push(...Buffer.from(caracter, "utf8"));
    } else {
      bytes.push(byte);
    }
  }
  return Buffer.from(bytes).toString("utf8");
}

let archivosTocados = 0;
let marcadoresTotales = 0;

for (const archivo of ARCHIVOS) {
  let original;
  try {
    original = readFileSync(archivo, "utf8");
  } catch {
    console.log(`${archivo}: no existe, se saltea`);
    continue;
  }

  const antes = (original.match(MARCADORES) ?? []).length;
  const teniaBom = original.charCodeAt(0) === 0xfeff;

  const sinBom = teniaBom ? original.slice(1) : original;
  const candidato = reparar(sinBom);
  const despues = (candidato.match(MARCADORES) ?? []).length;

  let final = sinBom;
  let reparado = false;
  if (despues < antes) {
    final = candidato;
    reparado = true;
  }

  const bomSueltos = (final.match(/\uFEFF/g) ?? []).length;
  if (bomSueltos) final = final.split("\uFEFF").join("");

  if (reparado || teniaBom || bomSueltos) {
    writeFileSync(archivo, final, "utf8");
    archivosTocados += 1;
  }
  marcadoresTotales += reparado ? despues : antes;

  console.log(
    `${archivo}: basura ${antes} -> ${reparado ? despues : antes}` +
      `${reparado ? " REPARADO" : " (ya estaba sano)"}` +
      `${teniaBom ? " | BOM quitado" : ""}` +
      `${bomSueltos ? " | BOM sueltos: " + bomSueltos : ""}`
  );
}

console.log("");
console.log(`Archivos tocados: ${archivosTocados}`);
console.log(`Basura que queda en total: ${marcadoresTotales}`);
