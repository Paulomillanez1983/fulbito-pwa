/**
 * Herramienta local: avanzar el asistente de Oracle y crear la maquina.
 *
 * Aprieta "Next" las veces que haga falta y, cuando aparece el boton final "Create", lo aprieta una
 * sola vez. Despues cuenta en que estado quedo.
 *
 * Uso: node auditar-oracle-crear.mjs        (solo avanza y muestra el estado)
 *      node auditar-oracle-crear.mjs crear  (ademas aprieta "Create")
 * Va con el prefijo `auditar-` y por eso no sube en los despliegues.
 */
import { chromium } from "@playwright/test";

const crear = process.argv[2] === "crear";

const navegador = await chromium.connectOverCDP(process.env.CDP ?? "http://127.0.0.1:9222");
const paginas = navegador.contexts().flatMap((contexto) => contexto.pages());
const pagina = paginas.find((candidata) => candidata.url().includes("cloud.oracle.com/compute"));
if (!pagina) {
  console.error("No encontre la pestana del asistente.");
  process.exit(1);
}
console.log(`asistente: ${pagina.url()}`);

/** Busca un boton por su texto exacto en la pagina y en todos los marcos. */
async function buscarBoton(nombre) {
  for (const marco of [pagina, ...pagina.frames()]) {
    const boton = marco.getByRole("button", { name: nombre, exact: true }).first();
    const visible = await boton.isVisible().catch(() => false);
    if (visible) return boton;
  }
  return null;
}

for (let intento = 1; intento <= 4; intento += 1) {
  const crearBoton = await buscarBoton("Create");
  if (crearBoton) {
    console.log("llegue al boton Create");
    if (crear) {
      await crearBoton.click();
      console.log("APRETE CREAR");
      await pagina.waitForTimeout(12000);
    }
    break;
  }
  const siguiente = await buscarBoton("Next");
  if (!siguiente) {
    console.log(`intento ${intento}: no hay boton Next visible`);
    break;
  }
  await siguiente.click().catch(() => null);
  console.log(`intento ${intento}: apreté Next`);
  await pagina.waitForTimeout(6000);
}

const texto = await pagina
  .evaluate(() => document.body?.innerText ?? "")
  .catch(() => "");
const interesantes = texto
  .split("\n")
  .map((linea) => linea.trim())
  .filter((linea) => /creat|provision|running|work request|error|required|instance|always free/i.test(linea));
console.log("--- estado ---");
for (const linea of interesantes.slice(0, 30)) console.log(linea);

await navegador.close();
