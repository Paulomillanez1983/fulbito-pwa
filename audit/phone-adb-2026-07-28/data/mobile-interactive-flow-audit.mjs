import { chromium } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

const baseUrl = process.env.FULBITO_AUDIT_URL || "https://fulbito-pwa.vercel.app";
const outRoot = path.resolve("audit/phone-adb-2026-07-28");
const screenshotDir = path.join(outRoot, "screenshots");
const reportDir = path.join(outRoot, "reports");
const cdpEndpoint = process.env.CHROME_CDP || "http://127.0.0.1:9222";

const state = {
  startedAt: new Date().toISOString(),
  baseUrl,
  device: "ADB Chrome CDP",
  auth: "unknown",
  flows: [],
  issues: [],
  consoleErrors: [],
  pageErrors: [],
};

await fs.mkdir(screenshotDir, { recursive: true });
await fs.mkdir(reportDir, { recursive: true });

function slug(input) {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

function recordIssue(flow, severity, message, evidence = {}) {
  state.issues.push({
    flow,
    severity,
    message,
    evidence,
    at: new Date().toISOString(),
  });
}

async function attachPage() {
  const browser = await chromium.connectOverCDP(cdpEndpoint);
  const context = browser.contexts()[0] || (await browser.newContext());
  const pages = context.pages();
  const targetHost = new URL(baseUrl).hostname;
  const page =
    pages.find((candidate) => {
      try {
        return new URL(candidate.url()).hostname === targetHost;
      } catch {
        return false;
      }
    }) || (await context.newPage());
  page.setDefaultTimeout(6000);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  page.on("console", (msg) => {
    if (["error", "warning"].includes(msg.type())) {
      state.consoleErrors.push({ type: msg.type(), text: msg.text(), url: page.url() });
    }
  });
  page.on("pageerror", (err) => state.pageErrors.push({ message: err.message, stack: err.stack }));
  return { browser, page, cdp };
}

async function refreshServiceWorker(page) {
  await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return;
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update();
  }).catch(() => {});
}

async function settle(page) {
  await page.waitForTimeout(900);
  await closeOverlay(page);
}

async function closeOverlay(page) {
  const closeCandidates = [
    "button[aria-label*='cerrar' i]",
    "button[aria-label*='close' i]",
    "button:has-text('×')",
    "button:has-text('Cerrar')",
  ];
  for (const selector of closeCandidates) {
    const target = page.locator(selector).first();
    if (await target.isVisible().catch(() => false)) {
      await target.click({ force: true }).catch(() => {});
      await page.waitForTimeout(300);
    }
  }
}

async function snapshot(page, label) {
  await settle(page);
  const fileBase = `${String(state.flows.length + 1).padStart(2, "0")}-${slug(label)}`;
  const screenshotPath = path.join(screenshotDir, `${fileBase}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: false }).catch(() => {});
  const data = await page.evaluate(() => {
    const visible = (el) => {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    };
    const bodyText = document.body?.innerText || "";
    const controls = [...document.querySelectorAll("button,a,input,select,textarea")]
      .filter(visible)
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        text: (el.innerText || el.value || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "").trim(),
        type: el.getAttribute("type") || "",
        href: el.getAttribute("href") || "",
        disabled: Boolean(el.disabled) || el.getAttribute("aria-disabled") === "true",
      }))
      .slice(0, 120);
    return {
      title: document.title,
      url: location.href,
      bodyText,
      controls,
      counts: {
        googleButtons: (bodyText.match(/Google/g) || []).length,
        crearTorneo: (bodyText.match(/Crear torneo/g) || []).length,
        crearAmistoso: (bodyText.match(/Crear amistoso/g) || []).length,
        invitarWhatsApp: (bodyText.match(/Invitar por WhatsApp/g) || []).length,
        linkNoDisponible: (bodyText.match(/Link no disponible/g) || []).length,
        mercadoPago: (bodyText.match(/Mercado Pago/g) || []).length,
        youtube: (bodyText.match(/YouTube/g) || []).length,
        kick: (bodyText.match(/Kick/g) || []).length,
      },
    };
  });
  state.flows.push({ label, screenshotPath, ...data });
  await fs.writeFile(path.join(reportDir, `${fileBase}.json`), JSON.stringify(data, null, 2), "utf8");
  return data;
}

async function clickByText(page, texts, options = {}) {
  const list = Array.isArray(texts) ? texts : [texts];
  for (const text of list) {
    const locators = [
      page.getByRole("button", { name: new RegExp(text, "i") }).first(),
      page.getByRole("link", { name: new RegExp(text, "i") }).first(),
      page.getByText(new RegExp(text, "i")).first(),
    ];
    for (const locator of locators) {
      if (await locator.isVisible().catch(() => false)) {
        await locator.click({ force: true }).catch(() => {});
        await page.waitForTimeout(options.wait ?? 900);
        return true;
      }
    }
  }
  return false;
}

async function fillFirstVisible(page, labels, value) {
  const list = Array.isArray(labels) ? labels : [labels];
  for (const label of list) {
    const locators = [
      page.getByPlaceholder(new RegExp(label, "i")).first(),
      page.getByLabel(new RegExp(label, "i")).first(),
    ];
    for (const locator of locators) {
      if (await locator.isVisible().catch(() => false)) {
        await locator.fill(value).catch(() => {});
        return true;
      }
    }
  }
  return false;
}

async function selectGoogleAccountIfNeeded(page) {
  await page.waitForTimeout(1200);
  if (!/accounts\.google\.com/.test(page.url())) return false;

  const preferredAccounts = [
    "cleanygoprueba@gmail.com",
    "paulomillanezapps@gmail.com",
    "nullum.app@gmail.com",
    "voltex.electromantenimiento@gmail.com",
    "paulomillanez@gmail.com",
  ];

  for (const account of preferredAccounts) {
    if (await clickByText(page, account, { wait: 2500 })) return true;
  }

  const firstAccount = page.locator("[data-identifier], [role='link'], [role='button']").filter({ hasText: /@/ }).first();
  if (await firstAccount.isVisible().catch(() => false)) {
    await firstAccount.click({ force: true }).catch(() => {});
    await page.waitForTimeout(2500);
    return true;
  }

  await clickByText(page, ["Continuar", "Continue", "Aceptar", "Permitir"], { wait: 2500 });
  return true;
}

async function ensureLoggedIn(page, startPath) {
  await page.goto(`${baseUrl}${startPath}`, { waitUntil: "domcontentloaded" });
  await refreshServiceWorker(page);
  await page.reload({ waitUntil: "domcontentloaded" });
  await snapshot(page, `entry ${startPath}`);
  const text = await page.locator("body").innerText().catch(() => "");
  const looksLogged = !/Entrar con Google|Continuar con Google|Todo empieza con Google/i.test(text);
  if (looksLogged) {
    state.auth = "already-authenticated-or-no-gate";
    return true;
  }

  await clickByText(page, ["Entrar con Google", "Continuar con Google", "Google"], { wait: 2500 });
  await selectGoogleAccountIfNeeded(page);
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForTimeout(2500);
  await closeOverlay(page);
  const after = await snapshot(page, `after login ${startPath}`);
  const stillGate = /Entrar con Google|Continuar con Google|Todo empieza con Google/i.test(after.bodyText);
  state.auth = stillGate ? "blocked-or-public-gate" : "authenticated";
  if (stillGate) {
    recordIssue("auth", "critical", "El flujo sigue mostrando acceso con Google despues de intentar login.", {
      url: page.url(),
      visibleText: after.bodyText.slice(0, 700),
    });
  }
  return !stillGate;
}

async function auditHomeAndModes(page) {
  await page.goto(`${baseUrl}/app`, { waitUntil: "domcontentloaded" });
  const home = await snapshot(page, "home app");
  if (home.counts.crearTorneo > 1) {
    recordIssue("home", "medium", "Aparece mas de una llamada visible a Crear torneo.", home.counts);
  }
  if (!/Jugar amistoso|Crear amistoso|Amistoso/i.test(home.bodyText)) {
    recordIssue("home", "medium", "No se ve una entrada clara a amistoso desde inicio.", home.counts);
  }
}

async function auditFriendly(page) {
  await page.goto(`${baseUrl}/app?start=friendly`, { waitUntil: "domcontentloaded" });
  let data = await snapshot(page, "friendly start");

  await fillFirstVisible(page, ["Titulo", "Nombre del amistoso"], "QA Rival ADB");
  await fillFirstVisible(page, ["Notas"], "Prueba ADB: amistoso auditado desde celular.");
  const dateInput = page.locator("input[type='date']").first();
  if (await dateInput.isVisible().catch(() => false)) await dateInput.fill("2026-08-15").catch(() => {});
  const timeInput = page.locator("input[type='time']").first();
  if (await timeInput.isVisible().catch(() => false)) await timeInput.fill("20:00").catch(() => {});

  await clickByText(page, ["Crear invitacion de amistoso", "Crear invitación de amistoso"], { wait: 1600 });
  data = await snapshot(page, "friendly after create attempt");
  if (data.counts.invitarWhatsApp > 1) {
    recordIssue("friendly", "high", "Hay botones duplicados de Invitar por WhatsApp en amistoso.", data.counts);
  }
  if (!/Invitar por WhatsApp|Completa|equipo|cancha|fecha/i.test(data.bodyText)) {
    recordIssue("friendly", "medium", "El intento de crear amistoso no deja claro el proximo paso.", {
      visibleText: data.bodyText.slice(0, 900),
    });
  }
}

async function auditTournament(page) {
  await page.goto(`${baseUrl}/app?start=tournament`, { waitUntil: "domcontentloaded" });
  const data = await snapshot(page, "tournament start");
  if (data.counts.crearTorneo > 1) {
    recordIssue("tournament", "medium", "La pantalla de torneo muestra Crear torneo repetido.", data.counts);
  }
  if (!/cantidad de equipos|8|16|32|5v5|7v7|11v11|grupos|eliminatoria/i.test(data.bodyText)) {
    recordIssue("tournament", "medium", "No se ve claramente la configuracion guiada de torneo.", {
      visibleText: data.bodyText.slice(0, 1200),
    });
  }
}

async function auditSquad(page) {
  await page.goto(`${baseUrl}/app?tab=squad`, { waitUntil: "domcontentloaded" });
  let data = await snapshot(page, "squad main");

  const expectedTabs = ["Titulares", "Formacion", "Formación", "Suplentes", "Invitar", "Editar club"];
  for (const tab of expectedTabs) {
    await clickByText(page, tab, { wait: 700 });
    const snap = await snapshot(page, `squad tab ${tab}`);
    if (/Invitar/i.test(tab) && snap.counts.linkNoDisponible > 0) {
      recordIssue("squad", "high", "El boton de invitacion de jugadores aparece bloqueado/no disponible.", {
        tab,
        visibleText: snap.bodyText.slice(0, 1000),
      });
    }
  }

  data = await snapshot(page, "squad final");
  if (/EQUIPOS[\s\S]*clubes/i.test(data.bodyText) && /Ver club|Seleccionado/i.test(data.bodyText)) {
    recordIssue("squad", "medium", "En Equipo todavia aparecen otros clubes/listado publico; puede confundir al dueño del equipo.", {
      visibleText: data.bodyText.slice(0, 1200),
    });
  }
}

async function auditVenues(page) {
  await page.goto(`${baseUrl}/app?tab=venues`, { waitUntil: "domcontentloaded" });
  let data = await snapshot(page, "venues main");
  await clickByText(page, ["Registrar una cancha", "Registrar cancha"], { wait: 800 });
  data = await snapshot(page, "venues registration open");
  await clickByText(page, ["Gratis"], { wait: 500 });
  await snapshot(page, "venues free mode");
  await clickByText(page, ["Cancha Pro", "PRO"], { wait: 500 });
  data = await snapshot(page, "venues pro mode");
  if (!/Logo|foto principal|Adjuntar comprobante|Mercado Pago|Alias|CVU/i.test(data.bodyText)) {
    recordIssue("venues", "high", "Cancha Pro no muestra todo el flujo de pago/fotos dentro del registro.", {
      visibleText: data.bodyText.slice(0, 1300),
    });
  }
  if (/Proximamente|Próximamente/i.test(data.bodyText) && data.bodyText.match(/Proximamente|Próximamente/g)?.length > 1) {
    recordIssue("venues", "low", "Mercado Pago/Proximamente puede estar repetido o desordenado.", data.counts);
  }
}

async function auditLeagueAndMatches(page) {
  await page.goto(`${baseUrl}/app?tab=matches`, { waitUntil: "domcontentloaded" });
  const matches = await snapshot(page, "matches");
  if (!/Fulbito Live|YouTube|Kick|transmision|transmisión|En vivo/i.test(matches.bodyText)) {
    recordIssue("matches", "medium", "No se ve entrada clara a transmision externa/Fulbito Live desde Partidos.", {
      visibleText: matches.bodyText.slice(0, 900),
    });
  }

  await page.goto(`${baseUrl}/app?tab=league`, { waitUntil: "domcontentloaded" });
  await snapshot(page, "league");
}

async function auditAdmin(page) {
  await page.goto(`${baseUrl}/admin`, { waitUntil: "domcontentloaded" });
  const data = await snapshot(page, "admin");
  if (!/Torneos|Canchas|Publicidad|Precios|Pendientes|Aprobados|Finalizados/i.test(data.bodyText)) {
    recordIssue("admin", "medium", "Admin no muestra segmentacion clara de torneos/canchas/publicidad/precios en la primera vista o requiere login.", {
      visibleText: data.bodyText.slice(0, 1000),
      url: data.url,
    });
  }
}

const { browser, page, cdp } = await attachPage();
try {
  await ensureLoggedIn(page, "/app?start=tournament");
  await auditHomeAndModes(page);
  await auditFriendly(page);
  await auditTournament(page);
  await auditSquad(page);
  await auditVenues(page);
  await auditLeagueAndMatches(page);
  await auditAdmin(page);
} finally {
  state.finishedAt = new Date().toISOString();
  state.summary = {
    flowSnapshots: state.flows.length,
    issues: state.issues.length,
    consoleErrors: state.consoleErrors.length,
    pageErrors: state.pageErrors.length,
  };
  const resultPath = path.join(reportDir, "mobile-interactive-flow-results.json");
  await fs.writeFile(resultPath, JSON.stringify(state, null, 2), "utf8");
  console.log(JSON.stringify({ resultPath, summary: state.summary, issues: state.issues }, null, 2));
  await cdp.detach().catch(() => {});
  await browser.close().catch(() => {});
}
