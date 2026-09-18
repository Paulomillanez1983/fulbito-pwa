import { chromium, devices } from 'playwright';
import fs from 'node:fs/promises';

const URL = 'https://fulbito-pwa.vercel.app';
const actions = ['Amistoso', 'Torneos', 'Canchas', 'Continuar con Google'];
await fs.mkdir('audit/screenshots', { recursive: true });
await fs.mkdir('audit/data', { recursive: true });
await fs.mkdir('audit/logs', { recursive: true });

async function probe(action) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ ...devices['Pixel 5'], locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
  const page = await context.newPage();
  const events = { console: [], pageErrors: [], failedRequests: [] };
  page.on('console', msg => events.console.push({ type: msg.type(), text: msg.text().slice(0, 300) }));
  page.on('pageerror', err => events.pageErrors.push({ message: err.message }));
  page.on('requestfailed', req => events.failedRequests.push({ url: req.url(), failure: req.failure()?.errorText || '' }));
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(1800);
  const before = page.url();
  let clicked = false;
  let error = null;
  try {
    const loc = page.getByText(action, { exact: true }).first();
    await loc.click({ timeout: 3500 });
    clicked = true;
    await page.waitForTimeout(2500);
  } catch (e) { error = e.message; }
  const after = page.url();
  const text = await page.evaluate(() => document.body?.innerText?.trim().slice(0, 7000) || '');
  const name = action.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
  const shot = `audit/screenshots/probe-mobile-${name}.png`;
  await page.screenshot({ path: shot, fullPage: true });
  await browser.close();
  return { action, clicked, error, before, after, text, screenshot: shot, events };
}

const results = [];
for (const a of actions) results.push(await probe(a));
await fs.writeFile('audit/data/blind-task-probes.json', JSON.stringify({ captured_at: new Date().toISOString(), results }, null, 2));
console.log(JSON.stringify(results.map(r => ({ action: r.action, clicked: r.clicked, before: r.before, after: r.after, screenshot: r.screenshot, textStart: r.text.slice(0, 120).replace(/\n/g, ' | ') })), null, 2));
