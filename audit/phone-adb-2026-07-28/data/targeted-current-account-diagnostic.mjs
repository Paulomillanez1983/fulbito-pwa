import { chromium } from "@playwright/test";

const baseUrl = process.env.FULBITO_AUDIT_URL || "https://fulbito-pwa.vercel.app";
const cdpEndpoint = process.env.CHROME_CDP || "http://127.0.0.1:9222";

const browser = await chromium.connectOverCDP(cdpEndpoint);
const context = browser.contexts()[0];
if (!context) throw new Error("Chrome no expuso un contexto por CDP.");

const host = new URL(baseUrl).hostname;
const matchingPages = context.pages().filter((candidate) => {
  try {
    return new URL(candidate.url()).hostname === host;
  } catch {
    return false;
  }
});
const targets = await fetch(`${cdpEndpoint}/json`).then((response) => response.json());
const foregroundTargetId = targets.find((target) => {
  if (target.type !== "page") return false;
  try {
    return new URL(target.url).hostname === host;
  } catch {
    return false;
  }
})?.id;

let page = matchingPages[0];
for (const candidate of matchingPages) {
  const session = await context.newCDPSession(candidate);
  const targetInfo = await session.send("Target.getTargetInfo").catch(() => null);
  await session.detach().catch(() => {});
  if (targetInfo?.targetInfo?.targetId === foregroundTargetId) {
    page = candidate;
    break;
  }
}
page ||= await context.newPage();
console.error(`AUDIT_PAGE ${foregroundTargetId || "fallback"} ${page.url()}`);

page.setDefaultTimeout(7000);
const cdp = await context.newCDPSession(page);
await cdp.send("Network.enable");
await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });

const result = {
  startedAt: new Date().toISOString(),
  account: null,
  squad: {},
  venues: {},
  errors: [],
};

page.on("pageerror", (error) => result.errors.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") result.errors.push(`console: ${message.text()}`);
});

async function settle(wait = 650) {
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForTimeout(wait);
}

async function closeOverlay() {
  const close = page
    .locator(
      "button[aria-label*='cerrar publicidad' i],button[aria-label*='cerrar sponsor' i],button[aria-label='Cerrar']",
    )
    .first();
  if (await close.isVisible().catch(() => false)) {
    await close.click({ force: true }).catch(() => {});
    await page.waitForTimeout(250);
  }
}

async function go(pathname) {
  await page.goto(`${baseUrl}${pathname}`, { waitUntil: "domcontentloaded" });
  await settle(900);
  await closeOverlay();
}

async function clickNamed(name) {
  const prefix = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$)`, "i");
  for (const locator of [
    page.getByRole("button", { name: prefix }).first(),
    page.getByRole("tab", { name: prefix }).first(),
    page.getByRole("link", { name: prefix }).first(),
  ]) {
    if (await locator.isVisible().catch(() => false)) {
      await locator.evaluate((element) => element.click());
      await settle();
      return true;
    }
  }
  return false;
}

async function clickIn(scopeSelector, name) {
  const scope = page.locator(scopeSelector);
  const prefix = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$)`, "i");
  for (const role of ["button", "tab", "link"]) {
    const locator = scope.getByRole(role, { name: prefix }).first();
    if (await locator.isVisible().catch(() => false)) {
      await locator.evaluate((element) => element.click());
      await settle();
      return true;
    }
  }
  return false;
}

async function stateSnapshot() {
  const text = await visibleText();
  return {
    url: page.url(),
    heading: await page.locator("h1,h2").first().innerText().catch(() => null),
    squadPanel: await page
      .locator("nav[aria-label='Menu de equipo'] button.is-active")
      .first()
      .innerText()
      .catch(() => null),
    mainTab: await page
      .locator("nav[aria-label='Navegacion principal'] button.is-active")
      .first()
      .innerText()
      .catch(() => null),
    textStart: text.slice(0, 500),
  };
}

async function visibleText() {
  return page.locator("body").innerText().then((value) => value.replace(/\s+/g, " ").trim());
}

async function controls() {
  return page.evaluate(() => {
    const visible = (element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
    };
    return Array.from(document.querySelectorAll("button,a,input,select,textarea,label"))
      .filter((element) => visible(element))
      .map((element) => ({
        tag: element.tagName.toLowerCase(),
        type: element.getAttribute("type") || "",
        name: (
          element.getAttribute("aria-label") ||
          element.getAttribute("placeholder") ||
          element.getAttribute("title") ||
          element.textContent ||
          ""
        )
          .replace(/\s+/g, " ")
          .trim(),
        href: element instanceof HTMLAnchorElement ? element.getAttribute("href") || "" : "",
      }));
  });
}

try {
  await go("/app?tab=squad");
  result.squad.route = await stateSnapshot();
  result.account = (await visibleText()).match(/(?:FULBITO ARENA ONLINE).*?(?:Equipo rapido: [^]+?)?(?=Inicio Partidos|$)/i)?.[0] || null;

  const squadMain = await visibleText();
  result.squad.initial = {
    selectedTeam: squadMain.match(/(?:PANEL DEL CLUB|CLUB)\s+([A-ZÁÉÍÓÚÑ0-9 ]{2,30})/i)?.[1]?.trim() || null,
    hasOtherClubCatalog: /EQUIPOS\s+\d+\s+clubes|VER CLUB|SELECCIONADO/i.test(squadMain),
    teamNames: Array.from(
      new Set(
        (await controls())
          .filter((control) => /equipo|club/i.test(control.name))
          .map((control) => control.name)
          .slice(0, 20),
      ),
    ),
  };

  result.squad.benchClicked = await clickIn("nav[aria-label='Menu de equipo']", "Suplentes");
  console.error("AUDIT_STEP bench-opened");
  result.squad.benchState = await stateSnapshot();
  const benchControls = await controls();
  result.squad.bench = {
    whatsappActions: benchControls.filter(
      (control) => control.tag === "a" && /whatsapp|invitar jugadores/i.test(control.name),
    ),
    text: (await visibleText()).slice(0, 1600),
  };

  result.squad.inviteClicked = await clickIn("nav[aria-label='Menu de equipo']", "Invitar");
  console.error("AUDIT_STEP invite-opened");
  result.squad.inviteState = await stateSnapshot();
  const inviteControls = await controls();
  result.squad.invite = {
    whatsappActions: inviteControls.filter(
      (control) => control.tag === "a" && /whatsapp|enviar enlace/i.test(control.name),
    ),
    disabledReason: (await visibleText()).match(/INVITACI[ÓO]N BLOQUEADA[^]+?(?=ENTRADA|$)/i)?.[0] || null,
  };

  result.squad.editClicked = await clickIn("nav[aria-label='Menu de equipo']", "Editar club");
  console.error("AUDIT_STEP edit-opened");
  result.squad.editState = await stateSnapshot();
  const editControls = await controls();
  result.squad.edit = {
    visibleUploadControls: editControls.filter((control) => /escudo|foto|imagen|subir|cambiar/i.test(control.name)),
    allFileInputs: await page.locator("input[type='file']").count(),
    editorText: (await visibleText()).slice(-1800),
  };

  result.venues.tabClicked = await clickIn("nav[aria-label='Navegacion principal']", "Canchas");
  await settle(900);
  console.error("AUDIT_STEP venues-loaded");
  result.venues.route = await stateSnapshot();
  const venuesMainText = await visibleText();
  result.venues.initial = {
    locationFirstStep: /usar mi ubicaci[oó]n|actualizar ubicaci[oó]n/i.test(venuesMainText),
    registrationOpen: /Selecciona la ubicaci[oó]n/i.test(venuesMainText),
  };

  if (!result.venues.initial.registrationOpen) {
    await clickNamed("Registrar una cancha");
  }
  await clickNamed("Gratis");
  result.venues.freeState = await stateSnapshot();
  const freeControls = await controls();
  result.venues.free = {
    requiredInputs: freeControls
      .filter((control) => control.tag === "input")
      .map((control) => control.name)
      .filter(Boolean),
    hasAddress: freeControls.some((control) => /domicilio|direcci[oó]n/i.test(control.name)),
  };

  await clickNamed("Cancha PRO");
  console.error("AUDIT_STEP venue-pro-opened");
  result.venues.proState = await stateSnapshot();
  const proControls = await controls();
  const proText = await visibleText();
  result.venues.pro = {
    visibleUploadControls: proControls.filter((control) => /foto|imagen|comprobante|adjuntar/i.test(control.name)),
    allFileInputs: await page.locator("input[type='file']").count(),
    hasPaymentAccount: /alias|cvu/i.test(proText),
    hasMercadoPagoFuture: /mercado pago/i.test(proText) && /pr[oó]ximamente/i.test(proText),
  };
} finally {
  result.finishedAt = new Date().toISOString();
  console.log(JSON.stringify(result, null, 2));
  await cdp.detach().catch(() => {});
  setTimeout(() => process.exit(0), 25);

}
