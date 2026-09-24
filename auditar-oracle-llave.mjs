/**
 * Herramienta local: pegar la llave publica en el asistente de Oracle, desde el telefono.
 *
 * El campo de "SSH public key" cambia de id cada vez que el panel se vuelve a dibujar, asi que en vez
 * de un id fijo se busca el ultimo campo de texto visible y vacio del formulario (la llave es el ultimo
 * dato que se carga antes de crear la maquina).
 *
 * Uso: node auditar-oracle-llave.mjs <archivoConLaLlavePublica>
 * Va con el prefijo `auditar-` y por eso no sube en los despliegues.
 */
import { readFileSync } from "node:fs";

import { chromium } from "@playwright/test";

const ruta = process.argv[2];
if (!ruta) {
  console.error("Falta la ruta del archivo con la llave publica.");
  process.exit(1);
}
const llave = readFileSync(ruta, "utf8").trim();

const navegador = await chromium.connectOverCDP(process.env.CDP ?? "http://127.0.0.1:9222");
const paginas = navegador.contexts().flatMap((contexto) => contexto.pages());
console.log("pestanas:");
for (const candidata of paginas) console.log(`  - ${candidata.url().slice(0, 90)}`);

// La del asistente, no la de registro de la cuenta.
const pagina =
  paginas.find((candidata) => candidata.url().includes("cloud.oracle.com/compute")) ??
  paginas.find((candidata) => candidata.url().includes("cloud.oracle.com")) ??
  null;
if (!pagina) {
  console.error("No encontre la pestana del panel de Oracle.");
  process.exit(1);
}
console.log(`usando: ${pagina.url()}`);

let pegado = false;
for (const marco of [pagina, ...pagina.frames()]) {
  const resultado = await marco
    .evaluate((valor) => {
      // El campo de la llave: input de texto, editable, visible y vacio. Se toma el ultimo.
      const candidatos = [...document.querySelectorAll("input")].filter((elemento) => {
        const tipo = (elemento.getAttribute("type") ?? "text").toLowerCase();
        if (!["text", "url", ""].includes(tipo)) return false;
        if (elemento.readOnly || elemento.disabled) return false;
        const rect = elemento.getBoundingClientRect();
        return rect.height > 20 && !elemento.value;
      });
      const campo = candidatos[candidatos.length - 1];
      if (!campo) return null;
      // Se escribe como lo haria una persona: el panel reacciona al evento "input".
      const escritor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
      escritor?.call(campo, valor);
      campo.dispatchEvent(new Event("input", { bubbles: true }));
      campo.dispatchEvent(new Event("change", { bubbles: true }));
      campo.dispatchEvent(new Event("blur", { bubbles: true }));
      return { id: campo.id || "(sin id)", total: document.querySelectorAll("input").length };
    }, llave)
    .catch(() => null);
  if (!resultado) continue;
  console.log(`llave pegada en el campo ${resultado.id} (de ${resultado.total} campos)`);
  pegado = true;
  break;
}

console.log(pegado ? "LISTO" : "NO encontre el campo de la llave");
await navegador.close();
