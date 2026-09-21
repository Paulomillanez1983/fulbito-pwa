/**
 * Campos de formulario: en iOS, un campo con letra menor a 16 px hace que la pantalla se
 * acerque sola al enfocar y quede descolocada. Es el defecto movil mas visible y mas facil
 * de no ver en una computadora.
 *
 * Uso: node auditar-campos.mjs
 */
import { readFileSync } from "node:fs";

const root = 16;
const archivos = ["app/globals.css", "app/critical.css", "app/overlay/[id]/overlay.css"];

function px(valor) {
  const texto = valor.trim().toLowerCase();
  if (texto.startsWith("clamp")) return null;
  if (texto.endsWith("rem") || texto.endsWith("em")) return Number.parseFloat(texto) * root;
  if (texto.endsWith("px")) return Number.parseFloat(texto);
  const numero = Number.parseFloat(texto);
  return Number.isFinite(numero) ? numero : null;
}

for (const archivo of archivos) {
  let css;
  try {
    css = readFileSync(archivo, "utf8");
  } catch {
    continue;
  }
  // Cada regla: selector { cuerpo }
  const reglas = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const campos = [];
  let media = "";
  for (const regla of reglas) {
    const selector = regla[1].trim().replace(/\s+/g, " ");
    if (selector.startsWith("@media") || selector.startsWith("@supports") || selector.startsWith("@container")) {
      media = selector.split("{")[0].trim();
      continue;
    }
    if (!/\b(input|select|textarea)\b/i.test(selector)) continue;
    if (selector.includes(":")) continue; // estados (focus, hover) no definen el tamaño base
    const cuerpo = regla[2];
    if (!/font-size\s*:/.test(cuerpo)) continue;
    const valor = px(cuerpo.match(/font-size\s*:\s*([^;]+);/)[1]);
    if (valor === null) continue;
    campos.push({ selector: selector.slice(0, 90), valor, media });
  }

  console.log(`\n##### ${archivo} — campos con font-size declarado (${campos.length})`);
  for (const campo of campos) {
    const alerta = campo.valor < 16 ? "  <-- hace zoom en iOS" : "";
    console.log(`  ${String(campo.valor.toFixed(2)).padStart(6)}px  ${campo.selector}${campo.media ? `   [${campo.media}]` : ""}${alerta}`);
  }
  if (!campos.length) console.log("  (sin declaraciones propias de font-size en campos)");
}
