/**
 * Auditoria movil: mide cajas reales en pantallas de celular.
 *
 * Que busca, en este orden de gravedad:
 *  1. desborde horizontal (la pantalla se corre de costado);
 *  2. toques chicos (menos de 44 px, el minimo comodo con el dedo);
 *  3. texto por debajo de 12 px (ilegible en un telefono);
 *  4. campos con letra menor a 16 px (iOS hace zoom al enfocar y rompe la pantalla).
 *
 * Uso: node auditar-movil.mjs [http://localhost:3000] [--shots]
 */
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.argv.find((arg) => arg.startsWith("http")) ?? "http://localhost:3000";
const shots = process.argv.includes("--shots");
const friendCode = process.env.FRIEND_CODE ?? "car-mqkt9h92-8s5v";

const targets = [
  { name: "inicio", path: "/" },
  { name: "app-sin-sesion", path: "/app" },
  { name: "amistoso-publico", path: `/f/${friendCode}` }
];

const viewports = [
  { name: "320x568", width: 320, height: 568 },
  { name: "360x640", width: 360, height: 640 },
  { name: "390x844", width: 390, height: 844 },
  { name: "414x896", width: 414, height: 896 }
];

const medir = () => {
  const vw = window.innerWidth;
  const describe = (el) => {
    const cls = typeof el.className === "string" ? el.className.split(/\s+/).filter(Boolean).slice(0, 3).join(".") : "";
    const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 42);
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${cls ? `.${cls}` : ""}${text ? ` "${text}"` : ""}`;
  };
  const visible = (el, style) => style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0.05;
  const out = { vw, scrollWidth: document.documentElement.scrollWidth, overflow: [], taps: [], tiny: [], zoom: [] };

  for (const el of Array.from(document.body.querySelectorAll("*"))) {
    const style = getComputedStyle(el);
    if (!visible(el, style)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) continue;
    const box = { w: Math.round(rect.width), h: Math.round(rect.height), right: Math.round(rect.right), left: Math.round(rect.left) };

    if (rect.right > vw + 1.5 || rect.left < -1.5) out.overflow.push({ el: describe(el), ...box, pos: style.position });

    const tag = el.tagName.toLowerCase();
    const interactive = ["a", "button", "input", "select", "textarea"].includes(tag) || el.getAttribute("role") === "button";
    if (interactive) {
      const area = rect.width * rect.height;
      if (rect.height < 44 || rect.width < 44) out.taps.push({ el: describe(el), ...box, area: Math.round(area) });
    }

    const hasOwnText = Array.from(el.childNodes).some((node) => node.nodeType === 3 && (node.textContent ?? "").trim().length > 1);
    const fontSize = Number.parseFloat(style.fontSize);
    if (hasOwnText && fontSize < 12) out.tiny.push({ el: describe(el), size: fontSize });
    if (["input", "select", "textarea"].includes(tag) && fontSize < 16) out.zoom.push({ el: describe(el), size: fontSize });
  }

  return out;
};

/** Elementos que ya sabemos que son delicados: se miden aparte y se ve si algo se parte. */
const detalle = () => {
  const filas = [];
  const medir = (selector) => {
    for (const el of Array.from(document.querySelectorAll(selector))) {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const texto = (el.textContent ?? "").trim().replace(/\s+/g, " ");
      filas.push({
        que: `${selector} "${texto.slice(0, 24)}"`,
        ancho: Math.round(rect.width),
        alto: Math.round(rect.height),
        letra: Number.parseFloat(style.fontSize).toFixed(2),
        lineas: el.getClientRects().length,
        recorta: el.scrollWidth > el.clientWidth + 1 ? `recorta +${el.scrollWidth - el.clientWidth}` : ""
      });
    }
  };
  medir(".game-tabbar a > span");
  medir(".game-tabbar button > span");
  medir(".hero-mode-card__hint");
  medir(".game-brand__season");
  return filas;
};

const browser = await chromium.launch();
if (shots) mkdirSync("capturas-movil", { recursive: true });

for (const viewport of viewports) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    // Sin esto el service worker sirve la copia vieja del sitio dentro del mismo
    // navegador y una medicion "de produccion" puede estar midiendo el bundle anterior.
    serviceWorkers: "block",
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36"
  });
  const page = await context.newPage();

  for (const target of targets) {
    const url = `${base}${target.path}`;
    console.log(`\n=== ${viewport.name} · ${target.name} · ${url}`);
    try {
      await page.goto(url, { waitUntil: "load", timeout: 60000 });
      await page.waitForTimeout(2200);
      const data = await page.evaluate(medir);
      const meta = await page.evaluate(() => {
        const viewportMeta = document.querySelector('meta[name="viewport"]');
        return { viewport: viewportMeta ? viewportMeta.getAttribute("content") : null, title: document.title };
      });

      console.log(`  viewport meta: ${meta.viewport ?? "AUSENTE"}`);
      console.log(`  ancho de pantalla ${data.vw} · ancho del documento ${data.scrollWidth}${data.scrollWidth > data.vw + 1 ? "  <-- DESBORDA" : ""}`);
      if (data.overflow.length) {
        console.log(`  desborde (${data.overflow.length}):`);
        for (const item of data.overflow.slice(0, 12)) console.log(`    ${item.pos} ${item.w}x${item.h} right=${item.right} ${item.el}`);
      }
      if (data.zoom.length) {
        console.log(`  campos que hacen zoom en iOS (${data.zoom.length}):`);
        for (const item of data.zoom.slice(0, 10)) console.log(`    ${item.size}px ${item.el}`);
      }
      if (data.tiny.length) {
        console.log(`  texto menor a 12px (${data.tiny.length}):`);
        for (const item of data.tiny.slice(0, 12)) console.log(`    ${item.size}px ${item.el}`);
      }
      if (data.taps.length) {
        console.log(`  toques menores a 44px (${data.taps.length}):`);
        for (const item of data.taps.slice(0, 14)) console.log(`    ${item.w}x${item.h} ${item.el}`);
      }

      const filas = await page.evaluate(detalle);
      if (filas.length) {
        console.log("  detalle:");
        for (const fila of filas) {
          console.log(
            `    letra ${fila.letra}px  ${String(fila.ancho).padStart(4)}x${String(fila.alto).padStart(3)}  lineas ${fila.lineas}  ${fila.recorta}  ${fila.que}`
          );
        }
      }

      if (shots) {
        await page.screenshot({ path: `capturas-movil/${viewport.name}-${target.name}.png`, fullPage: true });
      }
    } catch (error) {
      console.log(`  ERROR: ${error.message.split("\n")[0]}`);
    }
  }

  await context.close();
}

await browser.close();
