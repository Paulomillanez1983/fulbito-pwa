/**
 * Lista cada regla de CSS cuya letra queda por debajo de 12 px en un telefono.
 *
 * No adivina: recorre las hojas, resuelve `rem` contra la raiz de 16 px y muestra el selector, el
 * tamaño y la linea, para poder subir lo que no se lee sin tocar lo que esta bien.
 *
 * Uso: node auditar-tipografia.mjs [minimoEnPx]
 */
import { readFileSync } from "node:fs";

const minimo = Number(process.argv[2] ?? 12);
const root = 16;
const archivos = ["app/critical.css", "app/globals.css"];

function px(valor) {
  const texto = valor.trim().toLowerCase();
  if (texto.endsWith("rem")) return Number.parseFloat(texto) * root;
  if (texto.endsWith("em")) return Number.parseFloat(texto) * root;
  if (texto.endsWith("px")) return Number.parseFloat(texto);
  const numero = Number.parseFloat(texto);
  return Number.isFinite(numero) ? numero : null;
}

for (const archivo of archivos) {
  const css = readFileSync(archivo, "utf8");
  const lineas = css.split(/\r?\n/);
  const encontrados = [];
  let selector = "";
  let profundidad = 0;
  let buffer = "";
  let lineaSelector = 0;
  let media = "";

  lineas.forEach((linea, indice) => {
    const limpia = linea.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const caracter of limpia) {
      if (caracter === "{") {
        profundidad += 1;
        if (profundidad === 1) {
          selector = buffer.trim();
          lineaSelector = indice + 1;
          if (selector.startsWith("@media") || selector.startsWith("@supports")) media = selector;
        }
        buffer = "";
      } else if (caracter === "}") {
        profundidad = Math.max(0, profundidad - 1);
        if (profundidad === 0) media = "";
        buffer = "";
      } else {
        buffer += caracter;
      }
    }

    const declaracion = limpia.match(/font-size\s*:\s*([^;]+);/);
    if (declaracion && selector) {
      const valor = px(declaracion[1]);
      if (valor !== null && valor < minimo) {
        encontrados.push({ selector, valor, linea: indice + 1, media: profundidad > 1 ? media : "", regla: lineas[lineaSelector - 1].trim() });
      }
    }
  });

  console.log(`\n##### ${archivo} — reglas por debajo de ${minimo}px (${encontrados.length})`);
  for (const item of encontrados) {
    console.log(`  ${String(item.valor.toFixed(2)).padStart(6)}px  linea ${String(item.linea).padStart(6)}  ${item.selector}${item.media ? `   [${item.media}]` : ""}`);
  }
}
