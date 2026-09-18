import { chromium } from "playwright";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
const errors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});

await page.goto("http://localhost:3000", { waitUntil: "networkidle", timeout: 60000 });
await page.screenshot({ path: "qa/upgrade-mobile-home.png", fullPage: false });

await page.getByRole("button", { name: "Partidos" }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: "qa/upgrade-mobile-matches.png", fullPage: false });

await page.getByRole("button", { name: "Equipo" }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: "qa/upgrade-mobile-squad.png", fullPage: false });

const data = await page.evaluate(() => {
  const tabbar = document.querySelector(".game-tabbar")?.getBoundingClientRect();
  const screen = document.querySelector(".game-screen")?.getBoundingClientRect();
  const topbar = document.querySelector(".game-topbar")?.getBoundingClientRect();
  return {
    title: document.title,
    h1: document.querySelector("h1")?.textContent,
    topbar,
    screen,
    tabbar,
    bodyHeight: document.body.scrollHeight,
    viewportHeight: window.innerHeight
  };
});

await browser.close();
console.log(JSON.stringify({ ...data, errors }, null, 2));
