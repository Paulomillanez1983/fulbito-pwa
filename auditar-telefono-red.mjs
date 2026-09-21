/**
 * Graba lo que pasa en la red del telefono mientras se toca un boton.
 *
 * Sirve para ver la respuesta cruda del servidor (estado y cuerpo) y no quedarse con el
 * mensaje genérico que muestra la app.
 *
 * Uso: node auditar-telefono-red.mjs ".live-fast-path"
 */
import { chromium } from "@playwright/test";

const selector = process.argv[2] ?? ".live-fast-path";

const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
let pagina = null;
for (const contexto of browser.contexts()) {
  for (const p of contexto.pages()) if (p.url().includes("fulbito")) pagina = p;
}
if (!pagina) {
  console.log("sin pestana de Fulbito");
  await browser.close();
  process.exit(1);
}

const registros = [];
pagina.on("response", async (respuesta) => {
  const url = respuesta.url();
  if (!url.includes("/api/")) return;
  let cuerpo = "";
  try {
    cuerpo = await respuesta.text();
  } catch {
    cuerpo = "(sin cuerpo)";
  }
  registros.push({
    estado: respuesta.status(),
    metodo: respuesta.request().method(),
    url: url.replace("https://fulbito-pwa.vercel.app", ""),
    envio: respuesta.request().postData()?.slice(0, 600) ?? "",
    cuerpo: cuerpo.slice(0, 900)
  });
});

const boton = pagina.locator(selector).first();
if (await boton.count()) {
  await boton.click({ timeout: 15000 });
  console.log(`toque ${selector}`);
} else {
  console.log(`no encontre ${selector}`);
}

await pagina.waitForTimeout(18000);

console.log(`\n--- ${registros.length} llamadas a /api ---`);
for (const registro of registros) {
  console.log(`\n[${registro.estado}] ${registro.metodo} ${registro.url}`);
  if (registro.envio) console.log(`  envio: ${registro.envio}`);
  console.log(`  respuesta: ${registro.cuerpo}`);
}

const texto = await pagina.evaluate(() => document.body.innerText ?? "");
const sospechosas = texto.split("\n").filter((l) => /error|no se pudo|inesperad|unexpected|fall/i.test(l));
console.log(`\n--- mensajes de error visibles ---\n${sospechosas.join("\n") || "(ninguno)"}`);

await browser.close();
