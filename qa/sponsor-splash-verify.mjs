import { chromium } from "playwright";

const scenes = [
  ["official_ball", "C:/tmp/fulbito-sponsor-ball.png", { width: 390, height: 844 }, true],
  ["official_cup", "C:/tmp/fulbito-sponsor-cup.png", { width: 390, height: 844 }, true],
  ["official_cup_silver", "C:/tmp/fulbito-sponsor-cup-silver.png", { width: 390, height: 844 }, true],
  ["official_medal", "C:/tmp/fulbito-sponsor-medal.png", { width: 390, height: 844 }, true],
  ["yellow_card_premium", "C:/tmp/fulbito-sponsor-yellow.png", { width: 390, height: 844 }, true],
  ["yellow_card_premium", "C:/tmp/fulbito-sponsor-yellow-scale.png", { width: 390, height: 844 }, true, "sponsorScale=1.45"],
  ["yellow_match", "C:/tmp/fulbito-sponsor-yellow-desktop.png", { width: 1365, height: 768 }, false]
];

const browser = await chromium.launch({ headless: true });

for (const [scene, output, viewport, isMobile, extraQuery] of scenes) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    isMobile
  });
  const page = await context.newPage();
  const url = new URL("https://fulbito-pwa.vercel.app/");
  url.searchParams.set("sponsorPreview", "1");
  url.searchParams.set("sponsorScene", scene);
  if (extraQuery) {
    const extraParams = new URLSearchParams(extraQuery);
    for (const [key, value] of extraParams) url.searchParams.set(key, value);
  }
  await page.goto(url.toString(), { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3300);

  const overlay = page.locator(".sponsor-splash");
  await overlay.waitFor({ state: "visible", timeout: 8000 });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: output, fullPage: false });

  const metrics = await page.evaluate(() => {
    const card = document.querySelector(".sponsor-splash__card")?.getBoundingClientRect();
    const tabbar = document.querySelector(".game-tabbar")?.getBoundingClientRect();
    const showpiece = document.querySelector(".sponsor-splash__showpiece3d, .sponsor-splash__yellow-photo")?.getBoundingClientRect();
    const decal = document.querySelector(".sponsor-splash__yellow-photo-decal")?.getBoundingClientRect();
    const sticker = document.querySelector(".sponsor-splash__fubia-sticker")?.getBoundingClientRect();
    const yellowScene = document.querySelector(".sponsor-splash__stage--yellow_card .sponsor-splash__scene, .sponsor-splash__stage--yellow_match .sponsor-splash__scene, .sponsor-splash__stage--yellow_card_premium .sponsor-splash__scene");
    const yellowSceneStyle = yellowScene ? getComputedStyle(yellowScene) : null;
    const text = document.body.innerText;
    return {
      card: card ? { top: card.top, bottom: card.bottom, height: card.height } : null,
      tabbar: tabbar ? { top: tabbar.top, bottom: tabbar.bottom, height: tabbar.height } : null,
      showpiece: showpiece ? { top: showpiece.top, bottom: showpiece.bottom, width: showpiece.width, height: showpiece.height } : null,
      decal: decal ? { top: decal.top, left: decal.left, width: decal.width, height: decal.height } : null,
      sticker: sticker ? { top: sticker.top, right: sticker.right, width: sticker.width, height: sticker.height } : null,
      stickerClearOfShowpiece: sticker && showpiece ? sticker.left >= showpiece.right - 8 || sticker.bottom <= showpiece.top + 12 : null,
      hasSponsor: Boolean(document.querySelector(".sponsor-splash")),
      hasFubiaTextInOverlay: /FUBIA 2026/i.test(text),
      yellowFrameRemoved: yellowSceneStyle ? yellowSceneStyle.borderTopWidth === "0px" && yellowSceneStyle.boxShadow === "none" : null
    };
  });
  console.log(JSON.stringify({ scene, output, metrics }, null, 2));
  await context.close();
}

await browser.close();
