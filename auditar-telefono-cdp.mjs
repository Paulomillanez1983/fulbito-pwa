/**
 * Herramienta local: manejar el Chrome del TELEFONO con precision (no a ciegas).
 *
 * Se conecta por control remoto al Chrome del telefono (antes hay que hacer:
 *   adb forward tcp:9222 localabstract:chrome_devtools_remote
 * ) y permite leer la pantalla, tocar por texto o por selector, escribir y sacar capturas. Es la forma
 * de completar formularios largos (como el panel de la nube) sin depender de coordenadas.
 *
 * Uso:
 *   node auditar-telefono-cdp.mjs ver
 *   node auditar-telefono-cdp.mjs abrir <url>
 *   node auditar-telefono-cdp.mjs tocar "<texto o selector>"
 *   node auditar-telefono-cdp.mjs escribir <selector> <texto>
 *   node auditar-telefono-cdp.mjs capturar <archivo.png>
 *   node auditar-telefono-cdp.mjs bajar            (baja una pantalla)
 *   node auditar-telefono-cdp.mjs html             (imprime el texto visible del cuerpo)
 *
 * Va con el prefijo `auditar-` y por eso no sube en los despliegues.
 */
import { readFileSync, writeFileSync } from "node:fs";

import { chromium } from "@playwright/test";

const [accion, a, b] = process.argv.slice(2);
const endpoint = process.env.CDP ?? "http://127.0.0.1:9222";

const navegador = await chromium.connectOverCDP(endpoint);
const contextos = navegador.contexts();
let pagina = null;
for (const contexto of contextos) {
  for (const candidata of contexto.pages()) {
    if (candidata.url().startsWith("http")) pagina = candidata;
  }
}
if (!pagina) {
  const todas = contextos.flatMap((contexto) => contexto.pages());
  pagina = todas[todas.length - 1] ?? null;
}
if (!pagina) {
  console.error("No encontre ninguna pestana abierta en el telefono.");
  process.exit(1);
}

switch (accion) {
  case "ver":
    console.log(`url: ${pagina.url()}`);
    console.log(`titulo: ${await pagina.title()}`);
    break;

  case "abrir":
    await pagina.goto(a, { waitUntil: "load", timeout: 120000 });
    console.log(`abierta: ${pagina.url()}`);
    break;

  case "html": {
    const texto = await pagina.evaluate(() => document.body?.innerText ?? "");
    console.log(texto.slice(0, 4000));
    break;
  }

  case "escritorio": {
    // Hace que el Chrome del telefono dibuje la pantalla como si fuera una computadora: los paneles
    // pesados (como el de la nube) muestran asi su version completa, con todos los campos.
    const ancho = Number(a ?? 1440);
    const alto = Number(b ?? 900);
    const contexto = navegador.contexts()[0];
    const sesion = await contexto.newCDPSession(pagina);
    await sesion.send("Emulation.setDeviceMetricsOverride", {
      width: ancho,
      height: alto,
      deviceScaleFactor: 1,
      mobile: false
    });
    console.log(`pantalla ancha puesta: ${ancho}x${alto}`);
    await pagina.waitForTimeout(3000);
    break;
  }

  case "volver-telefono": {
    const contexto = navegador.contexts()[0];
    const sesion = await contexto.newCDPSession(pagina);
    await sesion.send("Emulation.clearDeviceMetricsOverride");
    console.log("volvi a la pantalla del telefono");
    break;
  }

  case "todos": {
    // Todos los campos, incluso los que no se ven, con su ubicacion y su valor.
    for (const marco of [pagina, ...pagina.frames()]) {
      const lista = await marco
        .evaluate(() => {
          const salida = [];
          for (const elemento of document.querySelectorAll("input, textarea, select")) {
            const rect = elemento.getBoundingClientRect();
            salida.push({
              tag: elemento.tagName.toLowerCase(),
              tipo: elemento.getAttribute("type") ?? "",
              valor: elemento.value ? String(elemento.value).slice(0, 40) : "",
              marcas: elemento.outerHTML.slice(0, 90).replace(/\s+/g, " "),
              marcado: Boolean(elemento.checked),
              x: Math.round(rect.x),
              y: Math.round(rect.y),
              alto: Math.round(rect.height)
            });
          }
          return salida;
        })
        .catch(() => []);
      if (lista.length) {
        console.log(`--- ${marco.url().slice(0, 60)} ---`);
        for (const campo of lista) console.log(JSON.stringify(campo));
      }
    }
    break;
  }

  case "clickf": {
    // Toca por selector CSS, buscando en la pagina y en todos los marcos.
    let hecho = false;
    for (const marco of [pagina, ...pagina.frames()]) {
      const objetivo = marco.locator(a).first();
      const visible = await objetivo.isVisible().catch(() => false);
      if (!visible) continue;
      await objetivo.click({ timeout: 15000 }).catch(() => null);
      hecho = true;
      console.log(`toque el selector: ${a}`);
      break;
    }
    if (!hecho) console.log(`no encontre visible: ${a}`);
    await pagina.waitForTimeout(2000);
    break;
  }

  case "marcar": {
    // Marca una opcion (radio/check) de verdad: dispara los eventos que el panel espera.
    let hecho = false;
    for (const marco of [pagina, ...pagina.frames()]) {
      const opcion = marco.locator(a).first();
      const existe = (await opcion.count().catch(() => 0)) > 0;
      if (!existe) continue;
      await opcion.check({ timeout: 15000, force: true }).catch(() => null);
      const marcado = await opcion.isChecked().catch(() => false);
      console.log(`marcar ${a} -> ${marcado ? "marcado" : "no quedo marcado"}`);
      hecho = true;
      break;
    }
    if (!hecho) console.log(`no encontre la opcion: ${a}`);
    await pagina.waitForTimeout(1500);
    break;
  }

  case "fillf": {
    // Escribe en un campo (selector CSS) buscando en la pagina y en todos los marcos.
    // El texto puede venir de un archivo: se pasa como @C:\ruta\al\archivo (util para llaves largas).
    const texto = String(b ?? "").startsWith("@") ? readFileSync(String(b).slice(1), "utf8").trim() : b;
    let hecho = false;
    for (const marco of [pagina, ...pagina.frames()]) {
      const campo = marco.locator(a).first();
      const visible = await campo.isVisible().catch(() => false);
      if (!visible) continue;
      await campo.click({ timeout: 15000 }).catch(() => null);
      await campo.fill(texto);
      hecho = true;
      console.log(`escribi en: ${a}`);
      break;
    }
    if (!hecho) console.log(`no encontre el campo: ${a}`);
    break;
  }

  case "tecla":
    // Para cerrar paneles sin tocar botones peligrosos (Escape, Tab, Enter...).
    await pagina.keyboard.press(a || "Escape");
    await pagina.waitForTimeout(2000);
    console.log(`tecla: ${a || "Escape"}`);
    break;

  case "buscar": {
    // Imprime solo las lineas que coinciden con un patron, en la pagina y en todos los marcos.
    const patron = new RegExp(a, "i");
    for (const marco of [pagina, ...pagina.frames()]) {
      const texto = await marco.evaluate(() => document.body?.innerText ?? "").catch(() => "");
      const lineas = texto.split("\n").filter((linea) => patron.test(linea));
      if (lineas.length) {
        console.log(`--- ${marco.url().slice(0, 70)} ---`);
        for (const linea of lineas.slice(0, 60)) console.log(linea.trim());
      }
    }
    break;
  }

  case "tocarf": {
    // Toca un boton o enlace por su texto, buscando en la pagina y en todos los marcos.
    let hecho = false;
    for (const marco of [pagina, ...pagina.frames()]) {
      const objetivo = marco.getByText(a, { exact: false }).first();
      const visible = await objetivo.isVisible().catch(() => false);
      if (!visible) continue;
      await objetivo.click({ timeout: 15000 }).catch(() => null);
      hecho = true;
      console.log(`toque en el marco: ${marco.url().slice(0, 60)} -> ${a}`);
      break;
    }
    if (!hecho) console.log(`no encontre el texto: ${a}`);
    await pagina.waitForTimeout(2500);
    break;
  }

  case "textof": {
    // El texto visible de cada marco, para saber que pantalla esta mostrando cada uno.
    for (const marco of [pagina, ...pagina.frames()]) {
      const texto = await marco.evaluate(() => document.body?.innerText ?? "").catch(() => "");
      if (!texto.trim()) continue;
      console.log(`--- ${marco.url().slice(0, 70)} ---`);
      console.log(texto.slice(0, 2500));
    }
    break;
  }

  case "tocar": {
    const porTexto = pagina.getByText(a, { exact: false }).first();
    const visible = await porTexto.isVisible().catch(() => false);
    if (visible) {
      await porTexto.click({ timeout: 15000 });
      console.log(`toque en el texto: ${a}`);
    } else {
      await pagina.locator(a).first().click({ timeout: 15000 });
      console.log(`toque en el selector: ${a}`);
    }
    await pagina.waitForTimeout(2500);
    break;
  }

  case "escribir": {
    const campo = pagina.locator(a).first();
    await campo.click({ timeout: 15000 });
    await campo.fill(texto);
    console.log(`escrito en ${a}`);
    break;
  }

  case "capturar": {
    const datos = await pagina.screenshot({ fullPage: false });
    writeFileSync(b ?? a, datos);
    console.log(`captura: ${b ?? a}`);
    break;
  }

  case "bajar":
    await pagina.mouse.wheel(0, 700);
    await pagina.waitForTimeout(1200);
    console.log("bajÃ© una pantalla");
    break;

  case "campos": {
    // Los formularios de la consola viven adentro de marcos: hay que mirar en todos.
    const marcos = [pagina, ...pagina.frames()];
    for (const marco of marcos) {
      const etiqueta = marco === pagina ? "PAGINA" : `MARCO ${marco.url().slice(0, 90)}`;
      const campos = await marco
        .evaluate(() => {
          const salida = [];
          for (const elemento of document.querySelectorAll("input, textarea, select, button, [role=button]")) {
            const rect = elemento.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            const texto = (elemento.textContent ?? "").trim().slice(0, 40);
            salida.push({
              tag: elemento.tagName.toLowerCase(),
              tipo: elemento.getAttribute("type") ?? "",
              nombre: elemento.getAttribute("name") ?? elemento.getAttribute("aria-label") ?? elemento.id ?? "",
              valor: elemento.value ? String(elemento.value).slice(0, 30) : "",
              texto,
              x: Math.round(rect.x),
              y: Math.round(rect.y)
            });
          }
          return salida;
        })
        .catch(() => []);
      if (campos.length) {
        console.log(`--- ${etiqueta} (${campos.length}) ---`);
        for (const campo of campos) console.log(JSON.stringify(campo));
      }
    }
    break;
  }

  default:
    console.log("Acciones: ver | abrir | html | tocar | escribir | capturar | bajar");
}

await navegador.close();

