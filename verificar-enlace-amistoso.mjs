/**
 * Comprueba el enlace que se comparte de un amistoso: a donde lleva, que dice el bloque
 * del partido y si la pagina publica se queda o se manda sola a la app.
 *
 * Uso: node verificar-enlace-amistoso.mjs [http://localhost:3000] [codigo]
 */
import { chromium } from "@playwright/test";

const base = process.argv.find((arg) => arg.startsWith("http")) ?? "http://localhost:3000";
const code = process.argv.find((arg) => arg.startsWith("car-") || arg.startsWith("rival")) ?? "car-mqkt9h92-8s5v";
const url = `${base}/f/${encodeURIComponent(code)}?share=match`;

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  serviceWorkers: "block"
});
const page = await context.newPage();

await page.goto(url, { waitUntil: "load", timeout: 60000 });
await page.waitForTimeout(3200);

const datos = await page.evaluate(() => {
  const bloque = document.querySelector(".friendly-watch");
  const cta = document.querySelector(".friendly-watch__cta");
  const entrar = document.querySelector(".invite-landing__button");
  return {
    direccion: window.location.href,
    titulo: document.querySelector("h1")?.textContent?.trim() ?? null,
    descripcion: document.querySelector(".invite-landing__copy > p")?.textContent?.trim() ?? null,
    bloque: bloque
      ? {
          etapa: bloque.getAttribute("data-stage"),
          etiqueta: bloque.querySelector(".friendly-watch__kicker")?.textContent?.trim(),
          titular: bloque.querySelector(".friendly-watch__headline")?.textContent?.trim(),
          detalle: bloque.querySelector(".friendly-watch__detail")?.textContent?.trim()
        }
      : null,
    botonCanal: cta ? { texto: cta.textContent.trim(), destino: cta.getAttribute("href"), nuevaPestana: cta.getAttribute("target") === "_blank" } : null,
    botonApp: entrar ? { texto: entrar.textContent.trim(), destino: entrar.getAttribute("href") } : null
  };
});

console.log(JSON.stringify(datos, null, 2));
await browser.close();
