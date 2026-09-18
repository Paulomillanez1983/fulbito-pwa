import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const baseDir = path.resolve('audit/phone-adb-2026-07-28');
const screenshotDir = path.join(baseDir, 'screenshots');
const dataDir = path.join(baseDir, 'data');
const baseUrl = 'https://fulbito-pwa.vercel.app';
const preferredAccount = 'cleanygoprueba@gmail.com';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function firstVisible(page, specs) {
  for (const spec of specs) {
    const locator = typeof spec === 'string' ? page.getByText(spec, { exact: false }) : spec;
    try {
      if ((await locator.count()) > 0) {
        const first = locator.first();
        if (await first.isVisible({ timeout: 1200 }).catch(() => false)) return first;
      }
    } catch {
      // Continue with next candidate.
    }
  }
  return null;
}

async function clickFirst(page, specs, label) {
  const locator = await firstVisible(page, specs);
  if (!locator) return false;
  await locator.click({ timeout: 5000 });
  await wait(1500);
  return true;
}

async function closeSponsorIfVisible(page) {
  const candidates = [
    page.getByRole('button', { name: /^×$|cerrar/i }),
    page.locator('button').filter({ hasText: '×' }),
    page.locator('[aria-label*="cerrar" i]'),
  ];
  for (const candidate of candidates) {
    try {
      if ((await candidate.count()) > 0 && (await candidate.first().isVisible({ timeout: 800 }).catch(() => false))) {
        await candidate.first().click({ timeout: 2000 });
        await wait(700);
        return true;
      }
    } catch {
      // Ignore.
    }
  }
  return false;
}

async function snapshot(page, label) {
  await closeSponsorIfVisible(page);
  await wait(900);
  const text = await page.locator('body').innerText({ timeout: 8000 }).catch((error) => `[[TEXT_ERROR ${error.message}]]`);
  const url = page.url();
  await fs.writeFile(path.join(dataDir, `${label}.txt`), `${url}\n\n${text}`, 'utf8');
  await page.screenshot({ path: path.join(screenshotDir, `${label}.png`), fullPage: false });
  return { label, url, text };
}

async function loginIfNeeded(page) {
  const body = await page.locator('body').innerText().catch(() => '');
  const needsLogin =
    body.includes('Continuar con Google') ||
    body.includes('Entrar con Google') ||
    page.url().includes('accounts.google.com');

  if (!needsLogin) return { attempted: false, status: 'already-authenticated' };

  if (!page.url().includes('accounts.google.com')) {
    const clicked = await clickFirst(
      page,
      [
        page.getByRole('button', { name: /continuar con google/i }),
        page.getByRole('button', { name: /entrar con google/i }),
        page.getByText('Continuar con Google', { exact: false }),
        page.getByText('Entrar con Google', { exact: false }),
      ],
      'google-login',
    );
    if (!clicked) return { attempted: true, status: 'login-button-not-found' };
  }

  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await wait(2500);

  if (page.url().includes('accounts.google.com')) {
    const accountClicked = await clickFirst(
      page,
      [
        page.getByText(preferredAccount, { exact: false }),
        page.getByText('paulomillanezapps@gmail.com', { exact: false }),
        page.getByText('nullum.app@gmail.com', { exact: false }),
        page.getByText('Voltex', { exact: false }),
      ],
      'google-account',
    );
    if (!accountClicked) return { attempted: true, status: 'account-not-found', url: page.url() };
  }

  await wait(3500);

  for (let i = 0; i < 4; i += 1) {
    if (!page.url().includes('accounts.google.com')) break;
    const consentClicked = await clickFirst(
      page,
      [
        page.getByRole('button', { name: /^continuar$/i }),
        page.getByRole('button', { name: /^continue$/i }),
        page.getByText('Continuar', { exact: true }),
        page.getByText('Continue', { exact: true }),
      ],
      'google-consent',
    );
    if (!consentClicked) break;
    await wait(3500);
  }

  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await wait(2500);
  return { attempted: true, status: page.url().includes('accounts.google.com') ? 'still-on-google' : 'authenticated', url: page.url() };
}

async function run() {
  await fs.mkdir(screenshotDir, { recursive: true });
  await fs.mkdir(dataDir, { recursive: true });

  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const context = browser.contexts()[0] ?? (await browser.newContext());
  let page = context.pages().find((p) => p.url().includes('fulbito-pwa') || p.url().includes('accounts.google.com'));
  page ??= await context.newPage();

  const consoleEvents = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (['error', 'warning'].includes(msg.type())) consoleEvents.push({ type: msg.type(), text: msg.text(), url: page.url() });
  });
  page.on('pageerror', (error) => pageErrors.push({ message: error.message, stack: error.stack, url: page.url() }));

  const results = [];
  await page.goto(`${baseUrl}/app?start=tournament`, { waitUntil: 'domcontentloaded' });
  results.push(await snapshot(page, '21-login-entry-tournament'));

  const login = await loginIfNeeded(page);
  results.push({ label: 'login-status', ...login });
  results.push(await snapshot(page, '22-after-login'));

  const routes = [
    ['23-home-auth', `${baseUrl}/app`],
    ['24-tournament-auth', `${baseUrl}/app?start=tournament`],
    ['25-friendly-auth', `${baseUrl}/app?start=friendly`],
    ['26-team-auth', `${baseUrl}/app?tab=squad`],
    ['27-venues-auth', `${baseUrl}/app?tab=venues`],
    ['28-matches-auth', `${baseUrl}/app?tab=matches`],
    ['29-league-auth', `${baseUrl}/app?tab=league`],
    ['30-admin-auth', `${baseUrl}/admin`],
  ];

  for (const [label, url] of routes) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    results.push(await snapshot(page, label));
  }

  await fs.writeFile(
    path.join(dataDir, 'mobile-real-flow-results.json'),
    JSON.stringify({ results, consoleEvents, pageErrors, createdAt: new Date().toISOString() }, null, 2),
    'utf8',
  );

  await browser.close();
  console.log(JSON.stringify({
    login,
    screenshots: results.filter((item) => item.label && !item.status).map((item) => item.label),
    consoleEvents: consoleEvents.length,
    pageErrors: pageErrors.length,
  }, null, 2));
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
