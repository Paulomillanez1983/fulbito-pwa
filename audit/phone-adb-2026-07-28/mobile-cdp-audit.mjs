import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";

const outDir = path.resolve("audit/phone-adb-2026-07-28");
const screenshotDir = path.join(outDir, "screenshots");
const dataDir = path.join(outDir, "data");

async function ensureDirs() {
  await fs.mkdir(screenshotDir, { recursive: true });
  await fs.mkdir(dataDir, { recursive: true });
}

async function pageSnapshot(page, label) {
  const safe = label.replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
  const text = await page.locator("body").innerText({ timeout: 5000 }).catch((error) => `SNAPSHOT_TEXT_ERROR: ${error.message}`);
  const url = page.url();
  await fs.writeFile(path.join(dataDir, `${safe}.txt`), `URL: ${url}\n\n${text}`, "utf8");
  await page.screenshot({ path: path.join(screenshotDir, `${safe}.png`), fullPage: false }).catch(() => {});
  return { label, url, text };
}

async function clickFirst(page, names, label) {
  for (const name of names) {
    const locator = page.getByRole("button", { name: new RegExp(name, "i") }).first();
    if (await locator.count().catch(() => 0)) {
      await locator.click({ timeout: 5000 });
      await page.waitForTimeout(1200);
      return pageSnapshot(page, label);
    }
    const textLocator = page.getByText(new RegExp(name, "i")).first();
    if (await textLocator.count().catch(() => 0)) {
      await textLocator.click({ timeout: 5000 });
      await page.waitForTimeout(1200);
      return pageSnapshot(page, label);
    }
  }
  return { label, error: `No encontre boton/texto: ${names.join(", ")}` };
}

async function navigate(page, url, label) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(2200);
  return pageSnapshot(page, label);
}

async function main() {
  await ensureDirs();
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
  const context = browser.contexts()[0];
  const pages = context.pages();
  let page = pages.find((item) => item.url().startsWith("https://fulbito-pwa.vercel.app")) ?? pages[0];
  const consoleEvents = [];
  page.on("console", (msg) => {
    if (["error", "warning"].includes(msg.type())) {
      consoleEvents.push({ type: msg.type(), text: msg.text(), location: msg.location() });
    }
  });
  page.on("pageerror", (error) => {
    consoleEvents.push({ type: "pageerror", text: error.message, location: {} });
  });

  const results = [];
  results.push(await navigate(page, "https://fulbito-pwa.vercel.app/", "02-public-home"));
  results.push(await navigate(page, "https://fulbito-pwa.vercel.app/app?start=friendly", "03-friendly-entry"));
  results.push(await clickFirst(page, ["Amistoso", "Crear amistoso", "Nueva invitacion", "Crear invitacion"], "04-friendly-action"));
  results.push(await navigate(page, "https://fulbito-pwa.vercel.app/app?start=tournament", "05-tournament-entry"));
  results.push(await clickFirst(page, ["Torneo", "Crear torneo", "Crear torneo pro"], "06-tournament-action"));
  results.push(await navigate(page, "https://fulbito-pwa.vercel.app/app?tab=squad", "07-squad-tab"));
  results.push(await clickFirst(page, ["Titulares", "Formacion", "Suplentes", "Invitar", "Editar club"], "08-squad-action"));
  results.push(await navigate(page, "https://fulbito-pwa.vercel.app/app?tab=venues", "09-venues-tab"));
  results.push(await clickFirst(page, ["Usar mi ubicacion", "Usar mi ubicación", "Registrar una cancha", "Cancha Pro"], "10-venues-action"));
  results.push(await navigate(page, "https://fulbito-pwa.vercel.app/app?tab=matches", "11-matches-tab"));
  results.push(await navigate(page, "https://fulbito-pwa.vercel.app/app?tab=league", "12-league-tab"));
  results.push(await navigate(page, "https://fulbito-pwa.vercel.app/admin", "13-admin-entry"));

  await fs.writeFile(path.join(dataDir, "mobile-cdp-results.json"), JSON.stringify({ results, consoleEvents }, null, 2), "utf8");
  await browser.close();
}

main().catch(async (error) => {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(path.join(dataDir, "mobile-cdp-fatal.txt"), error.stack || error.message, "utf8");
  process.exitCode = 1;
});
