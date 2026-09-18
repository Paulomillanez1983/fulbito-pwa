import { chromium } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

const baseUrl = process.env.FULBITO_AUDIT_URL || "https://fulbito-pwa.vercel.app";
const cdpEndpoint = process.env.CHROME_CDP || "http://127.0.0.1:9222";
const auditRoot = path.resolve("audit/phone-adb-2026-07-28");
const screenshotDir = path.join(auditRoot, "screenshots", "deep-current-account");
const reportPath = path.join(auditRoot, "reports", "deep-current-account-results.json");

const report = {
  startedAt: new Date().toISOString(),
  baseUrl,
  device: "Samsung Android / Chrome via ADB CDP",
  checkpoints: [],
  findings: [],
  console: [],
  pageErrors: [],
  failedRequests: [],
  badResponses: [],
};

await fs.mkdir(screenshotDir, { recursive: true });
await fs.mkdir(path.dirname(reportPath), { recursive: true });

const normalize = (value = "") => value.replace(/\s+/g, " ").trim();
const slug = (value) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 72);

function finding(flow, severity, title, evidence = {}) {
  report.findings.push({
    flow,
    severity,
    title,
    evidence,
    at: new Date().toISOString(),
  });
}

async function attachToFulbito() {
  const browser = await chromium.connectOverCDP(cdpEndpoint);
  const context = browser.contexts()[0];
  if (!context) throw new Error("Chrome no expuso un contexto por CDP.");

  const host = new URL(baseUrl).hostname;
  const page =
    context.pages().find((candidate) => {
      try {
        return new URL(candidate.url()).hostname === host;
      } catch {
        return false;
      }
    }) || (await context.newPage());

  page.setDefaultTimeout(7000);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });

  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) {
      report.console.push({
        type: message.type(),
        text: message.text(),
        url: page.url(),
      });
    }
  });
  page.on("pageerror", (error) => {
    report.pageErrors.push({ message: error.message, stack: error.stack, url: page.url() });
  });
  page.on("requestfailed", (request) => {
    report.failedRequests.push({
      method: request.method(),
      url: request.url(),
      reason: request.failure()?.errorText || "unknown",
    });
  });
  page.on("response", (response) => {
    if (response.status() >= 400 && !response.url().includes("favicon")) {
      report.badResponses.push({
        status: response.status(),
        method: response.request().method(),
        url: response.url(),
      });
    }
  });

  return { browser, context, page, cdp };
}

async function settle(page) {
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForTimeout(850);
}

async function closeBlockingOverlay(page) {
  const selectors = [
    "button[aria-label*='cerrar publicidad' i]",
    "button[aria-label*='cerrar sponsor' i]",
    "button[aria-label='Cerrar']",
    "button[aria-label='Close']",
  ];
  for (const selector of selectors) {
    const button = page.locator(selector).first();
    if (await button.isVisible().catch(() => false)) {
      await button.click({ force: true }).catch(() => {});
      await page.waitForTimeout(300);
      return true;
    }
  }
  return false;
}

async function go(page, pathname) {
  await page.goto(`${baseUrl}${pathname}`, { waitUntil: "domcontentloaded" });
  await settle(page);
  await closeBlockingOverlay(page);
  await settle(page);
}

async function clickNamed(page, names, wait = 650) {
  const candidates = Array.isArray(names) ? names : [names];
  for (const name of candidates) {
    const exact = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
    const locators = [
      page.getByRole("button", { name: exact }).first(),
      page.getByRole("link", { name: exact }).first(),
      page.getByRole("tab", { name: exact }).first(),
    ];
    for (const locator of locators) {
      if (await locator.isVisible().catch(() => false)) {
        await locator.click({ force: true }).catch(() => {});
        await page.waitForTimeout(wait);
        await closeBlockingOverlay(page);
        return true;
      }
    }
  }
  return false;
}

async function snapshot(page, flow, label) {
  await settle(page);
  const number = String(report.checkpoints.length + 1).padStart(2, "0");
  const screenshotPath = path.join(screenshotDir, `${number}-${slug(label)}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: false }).catch(() => {});

  const data = await page.evaluate(() => {
    const visible = (element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity || 1) > 0
      );
    };
    const accessibleName = (element) =>
      (
        element.getAttribute("aria-label") ||
        element.getAttribute("title") ||
        element.innerText ||
        element.value ||
        element.getAttribute("placeholder") ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim();

    const selector =
      "button,a,input,select,textarea,[role='button'],[role='tab'],[tabindex]:not([tabindex='-1'])";
    const controls = [...document.querySelectorAll(selector)]
      .filter(visible)
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName.toLowerCase(),
          role: element.getAttribute("role") || "",
          name: accessibleName(element),
          type: element.getAttribute("type") || "",
          href: element.getAttribute("href") || "",
          disabled:
            "disabled" in element
              ? Boolean(element.disabled) || element.getAttribute("aria-disabled") === "true"
              : element.getAttribute("aria-disabled") === "true",
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          x: Math.round(rect.x),
          y: Math.round(rect.y),
        };
      });

    const namedControls = controls.filter((control) => control.name && !control.disabled);
    const duplicateNames = Object.entries(
      namedControls.reduce((totals, control) => {
        const key = control.name.toLocaleLowerCase();
        totals[key] = (totals[key] || 0) + 1;
        return totals;
      }, {}),
    )
      .filter(([, count]) => count > 1)
      .map(([name, count]) => ({ name, count }));

    const unlabeled = controls.filter(
      (control) =>
        !control.disabled &&
        !control.name &&
        !["hidden", "file"].includes(control.type) &&
        control.width >= 12 &&
        control.height >= 12,
    );
    const undersized = controls.filter(
      (control) =>
        !control.disabled &&
        control.name &&
        control.width >= 12 &&
        control.height >= 12 &&
        (control.width < 44 || control.height < 44),
    );
    const headings = [...document.querySelectorAll("h1,h2,h3,[role='heading']")]
      .filter(visible)
      .map((element) => accessibleName(element))
      .filter(Boolean);
    const bodyText = (document.body?.innerText || "").replace(/\s+/g, " ").trim();
    const viewport = {
      width: window.innerWidth,
      height: window.innerHeight,
      dpr: window.devicePixelRatio,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
    };

    return {
      url: location.href,
      title: document.title,
      bodyText: bodyText.slice(0, 5000),
      headings: headings.slice(0, 40),
      controls: controls.slice(0, 180),
      duplicateNames: duplicateNames.slice(0, 40),
      unlabeled: unlabeled.slice(0, 30),
      undersized: undersized.slice(0, 60),
      viewport,
      horizontalOverflow: viewport.scrollWidth > viewport.width + 2,
    };
  });

  const checkpoint = { flow, label, screenshotPath, ...data };
  report.checkpoints.push(checkpoint);

  if (data.horizontalOverflow) {
    finding(flow, "high", "La vista genera scroll horizontal.", {
      label,
      viewport: data.viewport,
    });
  }
  if (data.unlabeled.length) {
    finding(flow, "medium", "Hay controles interactivos visibles sin nombre accesible.", {
      label,
      controls: data.unlabeled,
    });
  }

  return checkpoint;
}

function countControl(checkpoint, pattern) {
  return checkpoint.controls.filter((control) => pattern.test(control.name)).length;
}

function textIncludes(checkpoint, pattern) {
  return pattern.test(checkpoint.bodyText);
}

async function auditHome(page) {
  await go(page, "/app");
  const home = await snapshot(page, "home", "Inicio autenticado");

  if (textIncludes(home, /Entrar con Google|Continuar con Google/i)) {
    finding("home", "critical", "La sesión activa del teléfono cayó nuevamente en la puerta de Google.");
  }
  if (countControl(home, /^Crear torneo$/i) > 1) {
    finding("home", "high", "Inicio muestra más de un botón idéntico Crear torneo.", {
      count: countControl(home, /^Crear torneo$/i),
    });
  }
  if (!textIncludes(home, /amistoso/i)) {
    finding("home", "medium", "Inicio no presenta una entrada clara al modo amistoso.");
  }
  if (!textIncludes(home, /notific/i)) {
    finding("home", "medium", "No se identifica una bandeja de notificaciones en la cuenta autenticada.");
  }
}

async function auditFriendly(page) {
  await go(page, "/app?start=friendly");
  const friendly = await snapshot(page, "friendly", "Amistoso");
  const whatsappButtons = countControl(friendly, /WhatsApp/i);

  if (!textIncludes(friendly, /tu equipo|rival|fecha|hora/i)) {
    finding("friendly", "high", "El configurador de amistoso no explica equipo, rival, fecha y hora.");
  }
  if (whatsappButtons > 1) {
    finding("friendly", "high", "Amistoso muestra más de una acción de WhatsApp.", {
      whatsappButtons,
      matchingControls: friendly.controls.filter((control) => /WhatsApp/i.test(control.name)),
    });
  }
  if (textIncludes(friendly, /CAR vs LSB|LSB vs CAR/i) && whatsappButtons !== 1) {
    finding("friendly", "high", "El amistoso existente no tiene una única invitación por WhatsApp.", {
      whatsappButtons,
    });
  }
}

async function auditTournament(page) {
  await go(page, "/app?start=tournament");
  const tournament = await snapshot(page, "tournament", "Crear y gestionar torneo");

  if (countControl(tournament, /^Crear torneo$/i) > 1) {
    finding("tournament", "high", "El flujo de torneo repite la acción principal Crear torneo.", {
      count: countControl(tournament, /^Crear torneo$/i),
    });
  }
  if (!textIncludes(tournament, /8 equipos|16 equipos|32 equipos|cantidad de equipos/i)) {
    finding("tournament", "medium", "No se ve un selector claro de cantidad de equipos.");
  }
  if (!textIncludes(tournament, /5v5|5 vs 5/i) || !textIncludes(tournament, /7v7|7 vs 7/i)) {
    finding("tournament", "medium", "No se ven formatos de juego claros dentro del torneo.");
  }
  if (!textIncludes(tournament, /mis torneos|torneos activos|copa/i)) {
    finding("tournament", "medium", "El usuario no tiene una referencia visible a sus torneos existentes.");
  }
}

async function auditSquad(page) {
  await go(page, "/app?tab=squad");
  const main = await snapshot(page, "squad", "Equipo principal");

  if (!textIncludes(main, /equipo|club/i)) {
    finding("squad", "critical", "La ruta Equipo no presenta contexto de club.");
  }

  const tabs = [
    ["Titulares"],
    ["Formación", "Formacion"],
    ["Suplentes"],
    ["Invitar"],
    ["Editar club"],
  ];
  const tabSnapshots = [];
  for (const names of tabs) {
    const clicked = await clickNamed(page, names);
    if (!clicked) {
      finding("squad", "high", `No se encontró el control ${names[0]} en Equipo.`);
      continue;
    }
    tabSnapshots.push(await snapshot(page, "squad", `Equipo - ${names[0]}`));
  }

  const invite = tabSnapshots.find((item) => /Invitar$/i.test(item.label));
  if (invite) {
    const unavailable = textIncludes(invite, /link no disponible/i);
    const blockedContext = textIncludes(invite, /primero inscrib|invitación bloqueada|copa/i);
    if (unavailable && !blockedContext) {
      finding("squad", "high", "La invitación de jugadores está indisponible sin explicar cómo desbloquearla.");
    }
    if (!unavailable && countControl(invite, /WhatsApp/i) !== 1) {
      finding("squad", "high", "El panel Invitar debe tener exactamente una acción de WhatsApp.", {
        whatsappButtons: countControl(invite, /WhatsApp/i),
      });
    }
  }

  const edit = tabSnapshots.find((item) => /Editar club$/i.test(item.label));
  if (edit && !edit.controls.some((control) => control.type === "file")) {
    finding("squad", "high", "Editar club no expone una entrada para reemplazar el escudo.");
  }

  const publicClubList = tabSnapshots.some(
    (item) => /EQUIPOS\s+\d+\s+clubes/i.test(item.bodyText) || /VER CLUB|SELECCIONADO/i.test(item.bodyText),
  );
  if (publicClubList) {
    finding("squad", "medium", "El panel privado de Equipo mezcla un catálogo público de otros clubes.");
  }
}

async function auditVenues(page) {
  await go(page, "/app?tab=venues");
  const main = await snapshot(page, "venues", "Canchas");
  if (!textIncludes(main, /usar mi ubicación|actualizar ubicación/i)) {
    finding("venues", "high", "Canchas no ofrece localización como primer paso.");
  }

  await clickNamed(page, ["Registrar una cancha", "Registrar cancha"]);
  const registration = await snapshot(page, "venues", "Registro de cancha");
  if (!textIncludes(registration, /gratis/i) || !textIncludes(registration, /cancha pro/i)) {
    finding("venues", "high", "Registro no separa claramente modalidad Gratis y Cancha Pro.");
  }

  await clickNamed(page, ["Gratis"]);
  const free = await snapshot(page, "venues", "Registro gratis");
  for (const field of [/nombre/i, /domicilio|dirección/i, /whatsapp|teléfono/i]) {
    if (!textIncludes(free, field)) {
      finding("venues", "high", `Cancha Gratis no muestra el campo requerido ${field}.`);
    }
  }

  await clickNamed(page, ["Cancha Pro", "Pro"]);
  const pro = await snapshot(page, "venues", "Registro pro");
  if (!pro.controls.some((control) => control.type === "file")) {
    finding("venues", "high", "Cancha Pro no muestra carga de imágenes/comprobante.");
  }
  if (!textIncludes(pro, /Mercado Pago/i) || !textIncludes(pro, /próximamente|proximamente/i)) {
    finding("venues", "medium", "Cancha Pro no deja clara la futura opción de Mercado Pago.");
  }
  if (countControl(pro, /Mercado Pago/i) > 1) {
    finding("venues", "medium", "La opción Mercado Pago aparece duplicada.", {
      count: countControl(pro, /Mercado Pago/i),
    });
  }
}

async function auditMatches(page) {
  await go(page, "/app?tab=matches");
  const list = await snapshot(page, "matches", "Partidos");

  const matchCandidate = list.controls.find(
    (control) =>
      /CAR.*LSB|LSB.*CAR|Abrir partido|Ver partido/i.test(control.name) &&
      !/YouTube|Kick/i.test(control.name),
  );
  if (matchCandidate) {
    const exact = matchCandidate.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const target = page
      .locator("button,a,[role='button']")
      .filter({ hasText: new RegExp(exact, "i") })
      .first();
    if (await target.isVisible().catch(() => false)) {
      await target.click({ force: true }).catch(() => {});
      await page.waitForTimeout(650);
    }
  }

  const detail = await snapshot(page, "matches", "Partido y Fulbito Live");
  if (!textIncludes(detail, /Fulbito Live|YouTube|Kick|transmisión externa|transmision externa/i)) {
    finding("matches", "high", "Partidos no ofrece una puerta visible a Fulbito Live o enlaces externos.");
  }
  const externalLinks = detail.controls.filter(
    (control) => /YouTube|Kick|Ver en|Abrir canal/i.test(control.name) && /^https?:/i.test(control.href),
  );
  report.liveMetadata = {
    externalLinks,
    note: "Se validaron controles y enlaces; no se inició una transmisión real.",
  };
}

async function auditLeague(page) {
  await go(page, "/app?tab=league");
  const classification = await snapshot(page, "league", "Liga - clasificación");
  if (textIncludes(classification, /campeón|campeon/i) && !textIncludes(classification, /por definir|todavía|aun no/i)) {
    finding("league", "high", "Liga parece mostrar un campeón sin contexto de finalización.", {
      bodyText: classification.bodyText.slice(0, 1000),
    });
  }

  if (await clickNamed(page, ["Eliminatorias"])) {
    const bracket = await snapshot(page, "league", "Liga - eliminatorias");
    if (textIncludes(bracket, /campeón|campeon/i) && !textIncludes(bracket, /por definir|todavía|aun no/i)) {
      finding("league", "high", "El cuadro eliminatorio parece hardcodear un campeón.");
    }
  }
}

async function auditNotifications(page) {
  await go(page, "/app");
  const before = await snapshot(page, "notifications", "Notificaciones cerradas");
  const notificationButton = before.controls.find((control) => /notific|campana/i.test(control.name));
  if (!notificationButton) return;

  const escaped = notificationButton.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const target = page
    .locator("button,a,[role='button']")
    .filter({ hasText: new RegExp(escaped, "i") })
    .first();
  if (await target.isVisible().catch(() => false)) {
    await target.click({ force: true }).catch(() => {});
    await page.waitForTimeout(500);
    const open = await snapshot(page, "notifications", "Notificaciones abiertas");
    if (textIncludes(open, /undefined|null|usuario desconocido/i)) {
      finding("notifications", "high", "La bandeja contiene referencias inválidas o sin propietario.");
    }
  }
}

async function auditAdmin(page) {
  await go(page, "/admin");
  const main = await snapshot(page, "admin", "Admin principal");
  if (textIncludes(main, /no autorizado|acceso denegado/i)) {
    report.admin = { authorized: false };
    return;
  }

  const requestedTabs = [
    "Resumen",
    "Solicitudes",
    "Torneos",
    "Canchas",
    "Publicidad",
    "Precios",
    "Fulbito Live",
    "Auditoría",
  ];
  const sections = [];
  for (const tab of requestedTabs) {
    const clicked = await clickNamed(page, [tab], 550);
    if (!clicked) continue;
    const section = await snapshot(page, "admin", `Admin - ${tab}`);
    sections.push({
      tab,
      headings: section.headings,
      bodyText: section.bodyText.slice(0, 900),
      url: section.url,
    });
  }

  report.admin = { authorized: true, sections };
  if (sections.length < 5) {
    finding("admin", "high", "El administrador no expone suficientes módulos segmentados.", {
      found: sections.map((section) => section.tab),
    });
  }
  const duplicateSectionBodies = [];
  for (let index = 0; index < sections.length; index += 1) {
    for (let other = index + 1; other < sections.length; other += 1) {
      if (
        normalize(sections[index].bodyText).slice(0, 500) ===
        normalize(sections[other].bodyText).slice(0, 500)
      ) {
        duplicateSectionBodies.push([sections[index].tab, sections[other].tab]);
      }
    }
  }
  if (duplicateSectionBodies.length) {
    finding("admin", "high", "Hay botones del administrador que muestran el mismo módulo.", {
      duplicateSectionBodies,
    });
  }
}

const { page, cdp } = await attachToFulbito();
let exitCode = 0;
try {
  await auditHome(page);
  await auditFriendly(page);
  await auditTournament(page);
  await auditSquad(page);
  await auditVenues(page);
  await auditMatches(page);
  await auditLeague(page);
  await auditNotifications(page);
  await auditAdmin(page);
} catch (error) {
  exitCode = 1;
  finding("harness", "critical", "La auditoría se interrumpió.", {
    message: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
    url: page.url(),
  });
} finally {
  report.finishedAt = new Date().toISOString();
  report.summary = {
    checkpoints: report.checkpoints.length,
    findings: report.findings.length,
    critical: report.findings.filter((item) => item.severity === "critical").length,
    high: report.findings.filter((item) => item.severity === "high").length,
    medium: report.findings.filter((item) => item.severity === "medium").length,
    console: report.console.length,
    pageErrors: report.pageErrors.length,
    failedRequests: report.failedRequests.length,
    badResponses: report.badResponses.length,
  };
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2), "utf8");
  await cdp.detach().catch(() => {});
  console.log(
    JSON.stringify(
      {
        reportPath,
        summary: report.summary,
        findings: report.findings.map(({ flow, severity, title }) => ({ flow, severity, title })),
      },
      null,
      2,
    ),
  );
}

process.exit(exitCode);
