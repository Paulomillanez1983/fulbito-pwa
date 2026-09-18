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
  expect: {
    timeout: 7_000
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
