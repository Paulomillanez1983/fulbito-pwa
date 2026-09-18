import { chromium } from "playwright";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
const errors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});

await page.goto("https://fulbito-pwa.vercel.app/", { waitUntil: "networkidle", timeout: 60000 });
await page.screenshot({ path: "qa/prod-upgrade-mobile-home.png", fullPage: false });
await page.getByRole("button", { name: "Equipo" }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: "qa/prod-upgrade-mobile-squad.png", fullPage: false });

const result = await page.evaluate(() => ({
  title: document.title,
  h1: document.querySelector("h1")?.textContent,
  ogImage: document.querySelector("meta[property='og:image']")?.getAttribute("content"),
  tabbar: document.querySelector(".game-tabbar")?.getBoundingClientRect().toJSON(),
  bodyHeight: document.body.scrollHeight,
  viewportHeight: window.innerHeight
}));

await browser.close();
console.log(JSON.stringify({ ...result, errors }, null, 2));
