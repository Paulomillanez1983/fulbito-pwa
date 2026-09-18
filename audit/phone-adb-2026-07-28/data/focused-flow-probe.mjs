import { chromium } from "playwright";
import path from "node:path";

const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const pages = browser
  .contexts()
  .flatMap((context) => context.pages())
  .filter((page) => page.url().includes("fulbito-pwa.vercel.app"));

if (!pages.length) {
  throw new Error("No hay una pagina de Fulbito abierta en Chrome para Android.");
}

const pageStates = await Promise.all(
  pages.map(async (page, index) => ({
    index,
    page,
    url: page.url(),
    title: await page.title(),
    visibility: await page.evaluate(() => document.visibilityState),
  })),
);
const active = pageStates.find((entry) => entry.visibility === "visible") ?? pageStates[0];
const page = active.page;
const mode = process.argv[2] ?? "current";
const routeByMode = {
  squad: "/app?tab=squad",
  tournaments: "/app?tab=league",
  matches: "/app?tab=matches",
  venues: "/app?tab=venues",
  admin: "/admin",
};

const consoleErrors = [];
const pageErrors = [];
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => pageErrors.push(error.message));

if (routeByMode[mode]) {
  await page.goto(`https://fulbito-pwa.vercel.app${routeByMode[mode]}`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
}
await page.waitForTimeout(2500);

const controls = await page.locator("button, a, input, select, textarea").evaluateAll((nodes) =>
  nodes.slice(0, 160).map((node) => ({
    tag: node.tagName.toLowerCase(),
    text: (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 140),
    ariaLabel: node.getAttribute("aria-label"),
    name: node.getAttribute("name"),
    type: node.getAttribute("type"),
    disabled: "disabled" in node ? node.disabled : false,
    href: node instanceof HTMLAnchorElement ? node.href : null,
  })),
);
const headings = await page.locator("h1, h2, h3, [role='heading']").evaluateAll((nodes) =>
  nodes.slice(0, 80).map((node) => ({
    text: (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 180),
    level: node.getAttribute("aria-level") ?? node.tagName.toLowerCase(),
  })),
);
const bodyText = (await page.locator("body").innerText()).replace(/\n{3,}/g, "\n\n");
const screenshotPath = path.resolve("audit", "phone-adb-2026-07-28", `${mode}-current-account.png`);
let screenshotError = null;
try {
  await page.screenshot({ path: screenshotPath, fullPage: false, timeout: 8000 });
} catch (error) {
  screenshotError = error instanceof Error ? error.message : String(error);
}

console.log(
  JSON.stringify(
    {
      activePage: {
        index: active.index,
        url: page.url(),
        title: await page.title(),
        visibility: active.visibility,
        viewport: page.viewportSize(),
      },
      openPages: pageStates.map(({ index, url, title, visibility }) => ({
        index,
        url,
        title,
        visibility,
      })),
      mode,
      headings,
      controls,
      bodyText: bodyText.slice(0, 12000),
      consoleErrors,
      pageErrors,
      screenshotPath,
      screenshotError,
    },
    null,
    2,
  ),
);

await browser.close();
