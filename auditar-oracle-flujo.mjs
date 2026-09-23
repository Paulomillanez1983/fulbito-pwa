/**
 * Herramienta local: completar de una sola pasada el asistente de Oracle y crear la maquina.
 *
 * Por que asi: manejar el panel a los toques, campo por campo, se traba (es un panel pesado y la
 * pestana queda colgada). Este flujo recarga la pagina y hace todo de corrido: imagen Ubuntu, forma
 * gratis, llave generada por Oracle y crear.
 *
 * Uso: node auditar-oracle-flujo.mjs [crear]
 * Va con el prefijo `auditar-` y por eso no sube en los despliegues.
 */
import { chromium } from "@playwright/test";

const crear = process.argv[2] === "crear";
const url = "https://cloud.oracle.com/compute/instances/create?region=sa-saopaulo-1";

const navegador = await chromium.connectOverCDP(process.env.CDP ?? "http://127.0.0.1:9222");
const paginas = navegador.contexts().flatMap((contexto) => contexto.pages());
const pagina = paginas.find((candidata) => candidata.url().includes("cloud.oracle.com/compute"));
if (!pagina) {
  console.error("No encontre la pestana del asistente.");
  process.exit(1);
}

const paso = (texto) => console.log(`--> ${texto}`);

/** Busca un boton por su texto en la pagina y en los marcos. */
async function boton(nombre) {
  for (const marco of [pagina, ...pagina.frames()]) {
    const candidato = marco.getByRole("button", { name: nombre, exact: true }).first();
    if (await candidato.isVisible().catch(() => false)) return candidato;
  }
  return null;
}

paso("recargando el asistente");
await pagina.goto(url, { waitUntil: "domcontentloaded", timeout: 180000 });
await pagina.waitForTimeout(15000);

const nombreDeLaMaquina = "puente-fulbito";
const campoNombre = pagina.frames().length ? null : null;
void campoNombre;
for (const marco of [pagina, ...pagina.frames()]) {
  const campo = marco.locator('input[aria-describedby*="-ua"]').first();
  if ((await campo.count().catch(() => 0)) === 0) continue;
  const valor = await campo.inputValue().catch(() => "");
  if (valor.startsWith("instance-")) {
    await campo.fill(nombreDeLaMaquina);
    paso(`nombre puesto: ${nombreDeLaMaquina}`);
    break;
  }
}

paso("eligiendo la imagen Ubuntu 24.04");
const cambiarImagen = await boton("Change image");
if (cambiarImagen) {
  await cambiarImagen.click();
  await pagina.waitForTimeout(4000);
  for (const marco of [pagina, ...pagina.frames()]) {
    const pestana = marco.getByText("Ubuntu", { exact: true }).first();
    if (await pestana.isVisible().catch(() => false)) {
      await pestana.click().catch(() => null);
      paso("pestana Ubuntu");
      break;
    }
  }
  await pagina.waitForTimeout(4000);
  for (const marco of [pagina, ...pagina.frames()]) {
    const imagen = marco.getByText("Canonical Ubuntu 24.04", { exact: true }).first();
    if (await imagen.isVisible().catch(() => false)) {
      await imagen.click().catch(() => null);
      paso("imagen elegida");
      break;
    }
  }
  await pagina.waitForTimeout(3000);
  const aceptar = await boton("Select image");
  if (aceptar) {
    await aceptar.click().catch(() => null);
    paso("confirmé la imagen");
    await pagina.waitForTimeout(4000);
  }
} else {
  paso("no encontre el boton de cambiar imagen (¿ya estaba elegida?)");
}

paso("pidiendo que Oracle genere el par de llaves");
for (const marco of [pagina, ...pagina.frames()]) {
  const opcion = marco.locator('input[value="downloadKeyPair"]').first();
  if ((await opcion.count().catch(() => 0)) === 0) continue;
  await opcion.check({ force: true }).catch(() => null);
  paso(`llave generada por Oracle: ${(await opcion.isChecked().catch(() => false)) ? "marcado" : "no"}`);
  break;
}

for (let intento = 1; intento <= 5; intento += 1) {
  const crearBoton = await boton("Create");
  if (crearBoton) {
    paso("llegué al boton Create");
    if (crear) {
      await crearBoton.click().catch(() => null);
      paso("APRETE CREAR");
      await pagina.waitForTimeout(20000);
    }
    break;
  }
  const siguiente = await boton("Next");
  if (!siguiente) {
    paso(`intento ${intento}: no hay Next`);
    break;
  }
  await siguiente.click().catch(() => null);
  paso(`intento ${intento}: apreté Next`);
  await pagina.waitForTimeout(7000);
}

const lineas = [];
for (const marco of [pagina, ...pagina.frames()]) {
  const texto = await marco.evaluate(() => document.body?.innerText ?? "").catch(() => "");
  for (const linea of texto.split("\n")) lineas.push(linea.trim());
}
console.log("--- estado ---");
for (const linea of lineas.filter((linea) => linea && /creat|provision|running|work request|error|required|instance|always free|public ip/i.test(linea)).slice(0, 40)) {
  console.log(linea);
}

await navegador.close();
