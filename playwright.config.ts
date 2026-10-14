import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3210";

// El proyecto vive dentro de OneDrive, que marca las carpetas como puntos de
// reanalisis. Playwright limpia su carpeta de salida al arrancar y sobre un punto
// de reanalisis falla con EPERM, abortando toda la corrida de E2E antes del primer
// test. Por eso los artefactos salen de la carpeta sincronizada por defecto, con
// una variable de entorno para redirigirlos si hace falta.
const outputDir = process.env.PLAYWRIGHT_OUTPUT_DIR || path.join(os.tmpdir(), "fulbito-playwright-results");
const reportFolder = process.env.PLAYWRIGHT_REPORT_DIR || "qa/playwright-report";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  // 7000 no alcanzaba para `next dev`. MEDIDO el 14/10/2026: la PRIMERA visita a una ruta en el
  // servidor de desarrollo tarda ~28 s en compilar (28.212 ms hasta domcontentloaded, y la barra
  // recien visible a los 28.711 ms); la SEGUNDA tarda 1.424 ms. La asercion de `expect` moria a los
  // 7 s antes de que la app terminara de arrancar, y por eso fallaba solo la primera corrida de cada
  // ruta (y pasaba al reintentar, como el "flaky" de owner-venues).
  //
  // OJO: `--timeout` por linea de comandos NO sirve para esto, cambia el timeout del TEST, no el de
  // `expect`. Hay que tocar este archivo. Se iguala al timeout del test.
  expect: {
    timeout: 30_000
  },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  outputDir,
  reporter: [["list"], ["html", { open: "never", outputFolder: reportFolder }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure"
  },
  projects: [
    {
      name: "mobile-chrome",
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 412, height: 915 }
      }
    },
    {
      name: "desktop-chrome",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1366, height: 768 }
      }
    }
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: "next dev --webpack -p 3210",
        url: baseURL,
        reuseExistingServer: true,
        timeout: 120_000
      }
});
