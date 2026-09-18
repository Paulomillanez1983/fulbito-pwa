import { chromium } from "playwright";

const BASE_URL = "https://fulbito-pwa.vercel.app";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const pages = browser.contexts().flatMap((context) => context.pages());
const fulbitoPages = pages.filter((candidate) => candidate.url().includes("fulbito-pwa.vercel.app"));

if (!fulbitoPages.length) {
  throw new Error("No hay una pagina de Fulbito abierta en Chrome para Android.");
}

const visiblePage = await Promise.all(
  fulbitoPages.map(async (candidate) => ({
    page: candidate,
    visible: await candidate.evaluate(() => document.visibilityState === "visible"),
  })),
);
const page = visiblePage.find((candidate) => candidate.visible)?.page ?? visiblePage[0].page;
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
const states = [];

page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => pageErrors.push(error.message));
page.on("requestfailed", (request) => {
  const failure = request.failure();
  const reason = failure?.errorText ?? "request failed";
  if (!reason.includes("ERR_ABORTED")) failedRequests.push(`${request.method()} ${request.url()} :: ${reason}`);
});

const clean = (value = "") => value.replace(/\s+/g, " ").trim();

async function waitForStableUi() {
  await page.waitForTimeout(650);
  await page.locator("body").waitFor({ state: "visible", timeout: 10000 });
}

async function go(path) {
  await page.goto(`${BASE_URL}${path}`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await waitForStableUi();
}

async function clickButtonStartingWith(label) {
  const candidates = page.locator("button:visible");
  const count = await candidates.count();
  for (let index = 0; index < count; index += 1) {
    const candidate = candidates.nth(index);
    const text = clean(await candidate.innerText().catch(() => ""));
    if (!text.toLocaleLowerCase("es").startsWith(label.toLocaleLowerCase("es"))) continue;
    if (await candidate.isDisabled().catch(() => true)) return { clicked: false, text, reason: "disabled" };
    await candidate.evaluate((element) => element.click());
    await waitForStableUi();
    return { clicked: true, text };
  }
  return { clicked: false, reason: "not-found" };
}

async function collect(label, extra = {}) {
  const snapshot = await page.evaluate(() => {
    const tidy = (value = "") => value.replace(/\s+/g, " ").trim();
    const visible = (element) => {
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.visibility !== "hidden" && style.display !== "none" && rect.width > 0 && rect.height > 0;
    };
    const controls = [...document.querySelectorAll("button, a, input, select, textarea")]
      .filter(visible)
      .slice(0, 220)
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName.toLowerCase(),
          text: tidy(element.textContent ?? "").slice(0, 130),
          ariaLabel: element.getAttribute("aria-label"),
          name: element.getAttribute("name"),
          type: element.getAttribute("type"),
          disabled: "disabled" in element ? Boolean(element.disabled) : false,
          href: element instanceof HTMLAnchorElement ? element.href : null,
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
      });
    const formControls = controls.filter((control) => ["input", "select", "textarea"].includes(control.tag));
    const actionable = controls.filter((control) => control.tag === "button" || control.tag === "a");
    const names = actionable.map((control) => control.ariaLabel || control.text).filter(Boolean);
    const duplicateNames = Object.entries(
      names.reduce((result, name) => ({ ...result, [name]: (result[name] ?? 0) + 1 }), {}),
    )
      .filter(([, count]) => count > 1)
      .map(([name, count]) => ({ name, count }));
    return {
      title: document.title,
      headings: [...document.querySelectorAll("h1, h2, h3")].filter(visible).map((heading) => tidy(heading.textContent ?? "")).slice(0, 40),
      body: tidy(document.body.innerText).slice(0, 8500),
      controls: actionable.slice(0, 100),
      formControls,
      duplicateNames,
      undersizedTargets: actionable
        .filter((control) => !control.disabled && (control.width < 40 || control.height < 40))
        .slice(0, 40),
      viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio },
    };
  });
  states.push({ label, url: page.url(), ...snapshot, ...extra });
}

await go("/app");
await collect("home");

await go("/app?tab=squad");
await collect("squad-initial");
for (const tab of ["Formacion", "Suplentes", "Invitar", "Editar club", "Titulares"]) {
  const action = await clickButtonStartingWith(tab);
  await collect(`squad-${tab.toLowerCase().replace(/\s+/g, "-")}`, { action });
}

await go("/app?tab=matches");
await collect("matches-initial");
const matchOpen = await clickButtonStartingWith("Abrir partido");
await collect("matches-detail", { action: matchOpen });

await go("/app?tab=league");
await collect("league-initial");
for (const tab of ["Eliminatorias", "Clasificacion"]) {
  const action = await clickButtonStartingWith(tab);
  await collect(`league-${tab.toLowerCase()}`, { action });
}

await go("/app?tab=venues");
await collect("venues-search");
const registerMode = await clickButtonStartingWith("Registrar sede");
await collect("venues-register", { action: registerMode });
const freeMode = await clickButtonStartingWith("Gratis");
await collect("venues-free", { action: freeMode });
const continueFree = await clickButtonStartingWith("Continuar");
await collect("venues-free-validation", { action: continueFree });
const proMode = await clickButtonStartingWith("Cancha Pro");
await collect("venues-pro", { action: proMode });

for (const [label, path] of [
  ["admin-home", "/admin"],
  ["admin-tournaments", "/admin/torneos"],
  ["admin-pricing", "/admin/precios"],
  ["admin-advertising", "/admin/publicidad"],
  ["admin-venues", "/admin/canchas"],
]) {
  await go(path);
  await collect(label);
}

console.log(JSON.stringify({
  generatedAt: new Date().toISOString(),
  device: "Samsung SM-S711B / Chrome Android via CDP",
  states,
  consoleErrors: [...new Set(consoleErrors)],
  pageErrors: [...new Set(pageErrors)],
  failedRequests: [...new Set(failedRequests)].slice(0, 80),
}, null, 2));

await browser.close();
