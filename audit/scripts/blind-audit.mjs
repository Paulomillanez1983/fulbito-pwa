import { chromium, devices } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const URL = 'https://fulbito-pwa.vercel.app';
const out = {
  screenshots: 'audit/screenshots',
  logs: 'audit/logs',
  data: 'audit/data',
  reports: 'audit/reports'
};
for (const dir of Object.values(out)) await fs.mkdir(dir, { recursive: true });

const safeName = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'screen';

async function visibleText(page) {
  return await page.evaluate(() => document.body?.innerText?.replace(/\n{3,}/g, '\n\n').trim().slice(0, 14000) || '');
}

async function listControls(page) {
  return await page.evaluate(() => Array.from(document.querySelectorAll('button,a,[role="button"],input,select,textarea')).map((el, i) => ({
    index: i,
    tag: el.tagName.toLowerCase(),
    role: el.getAttribute('role') || '',
    type: el.getAttribute('type') || '',
    text: (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 120),
    disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
    href: el.getAttribute('href') || ''
  })).filter(x => x.text || x.href));
}

async function closeSponsorIfAny(page) {
  const closeCandidates = [
    page.locator('button:has-text("×")'),
    page.locator('button[aria-label*="cerrar" i]'),
    page.locator('text=Cerrar')
  ];
  for (const c of closeCandidates) {
    try {
      if (await c.first().isVisible({ timeout: 800 })) {
        await c.first().click({ timeout: 1500 });
        await page.waitForTimeout(500);
        return true;
      }
    } catch {}
  }
  return false;
}

async function runViewport(label, contextOptions) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  const consoleMessages = [];
  const pageErrors = [];
  const failedRequests = [];
  page.on('console', msg => consoleMessages.push({ type: msg.type(), text: msg.text().slice(0, 500) }));
  page.on('pageerror', err => pageErrors.push({ message: err.message, stack: err.stack?.slice(0, 1000) || '' }));
  page.on('requestfailed', req => failedRequests.push({ url: req.url(), failure: req.failure()?.errorText || '' }));

  const result = { label, url: URL, screenshots: [], screens: [], controls: [], consoleMessages, pageErrors, failedRequests };
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(2500);
  await closeSponsorIfAny(page);
  await page.screenshot({ path: `${out.screenshots}/blind-${label}-home.png`, fullPage: true });
  result.screens.push({ name: 'home', text: await visibleText(page) });
  result.controls.push({ screen: 'home', controls: await listControls(page) });
  result.screenshots.push(`audit/screenshots/blind-${label}-home.png`);

  const navTargets = ['Inicio', 'Partidos', 'Liga', 'Equipo', 'Canchas'];
  for (const target of navTargets) {
    try {
      const loc = page.getByText(target, { exact: true }).last();
      if (await loc.isVisible({ timeout: 2500 })) {
        await loc.click({ timeout: 3000 });
        await page.waitForTimeout(1300);
        await closeSponsorIfAny(page);
        const name = safeName(target);
        await page.screenshot({ path: `${out.screenshots}/blind-${label}-${name}.png`, fullPage: true });
        result.screens.push({ name: target, text: await visibleText(page) });
        result.controls.push({ screen: target, controls: await listControls(page) });
        result.screenshots.push(`audit/screenshots/blind-${label}-${name}.png`);
      }
    } catch (err) {
      result.screens.push({ name: target, error: err.message });
    }
  }

  await fs.writeFile(`${out.logs}/blind-${label}-console.json`, JSON.stringify({ consoleMessages, pageErrors, failedRequests }, null, 2));
  await browser.close();
  return result;
}

const mobile = await runViewport('mobile-pixel', { ...devices['Pixel 5'], locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
const desktop = await runViewport('desktop', { viewport: { width: 1365, height: 900 }, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
const results = { captured_at: new Date().toISOString(), url: URL, viewports: [mobile, desktop] };
await fs.writeFile(`${out.data}/blind-audit-results.json`, JSON.stringify(results, null, 2));

const screenRows = ['screen_id,name,route,role,entry_point,primary_action,evidence,notes'];
let sid = 1;
for (const vp of results.viewports) {
  for (const s of vp.screens) {
    screenRows.push(`${sid++},"${vp.label} - ${s.name}","${URL}","publico/no-logueado","bottom-nav o home","pendiente","${vp.screenshots.find(x => x.includes(safeName(s.name))) || ''}","captura ciega automatizada"`);
  }
}
await fs.writeFile(`${out.data}/screen-inventory.csv`, screenRows.join('\n'));

const findings = [];
function add(severity, area, screen, role, evidence, issue, recommendation) {
  findings.push({ id: `BA-${String(findings.length + 1).padStart(3, '0')}`, severity, area, screen, role, task: 'auditoria ciega', evidence, issue, recommendation, status: 'open' });
}
for (const vp of results.viewports) {
  const allText = vp.screens.map(s => s.text || '').join('\n---\n');
  if (/Crear torneo[\s\S]*Crear torneo/i.test(allText)) {
    add('alta', 'UX onboarding', 'Inicio', 'publico/no-logueado', `audit/screenshots/blind-${vp.label}-home.png`, 'Hay riesgo de duplicacion o competencia visual del CTA Crear torneo en la primera experiencia.', 'Unificar el camino primario: elegir modo primero y mostrar un solo CTA dominante segun intencion.' );
  }
  if (/Fulbito TV en YouTube[\s\S]*Abrir canal/i.test(allText) && /Crear torneo/i.test(allText)) {
    add('media', 'Jerarquia visual', 'Inicio', 'publico/no-logueado', `audit/screenshots/blind-${vp.label}-home.png`, 'La promocion de YouTube convive con acciones primarias y puede competir con Crear torneo/Crear amistoso.', 'Mantener YouTube como modulo secundario compacto o ubicacion fija posterior al primer objetivo.' );
  }
  if (vp.pageErrors.length || vp.failedRequests.length) {
    add('alta', 'Confiabilidad', 'Global', 'publico/no-logueado', `audit/logs/blind-${vp.label}-console.json`, `Se detectaron ${vp.pageErrors.length} errores JS y ${vp.failedRequests.length} requests fallidas durante navegacion ciega.`, 'Revisar logs capturados y clasificar si afectan funcionalidad o recursos no criticos.' );
  }
  if (/Mercado Pago[\s\S]*Pr\s*oxi\s*ma\s*ment\s*e/i.test(allText)) {
    add('media', 'UI pagos', 'Canchas/Suscripciones', 'publico/no-logueado', `audit/screenshots/blind-${vp.label}-canchas.png`, 'El texto Proximamente puede partirse verticalmente y perder legibilidad en contenedores angostos.', 'Usar badge absoluto superior derecho y logo oficial en una fila estable, sin texto vertical.' );
  }
}

const findingsCsv = ['id,severity,area,screen,role,task,evidence,issue,recommendation,status'];
for (const f of findings) {
  findingsCsv.push([f.id,f.severity,f.area,f.screen,f.role,f.task,f.evidence,f.issue,f.recommendation,f.status].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));
}
await fs.writeFile(`${out.data}/findings.csv`, findingsCsv.join('\n'));

const md = [];
md.push('# 05 - Auditoria Ciega');
md.push('');
md.push(`Fecha: ${new Date().toISOString()}`);
md.push(`URL auditada: ${URL}`);
md.push('');
md.push('## Metodo');
md.push('Revision automatizada no logueada en mobile Pixel 5 y desktop 1365x900. No se inspecciono codigo funcional, no se hicieron pagos, mensajes ni invitaciones reales.');
md.push('');
md.push('## Evidencia');
for (const vp of results.viewports) for (const shot of vp.screenshots) md.push(`- ${shot}`);
md.push('');
md.push('## Hallazgos iniciales');
if (!findings.length) md.push('No se detectaron hallazgos automaticos criticos en esta pasada ciega. Requiere revision humana de capturas.');
else for (const f of findings) md.push(`- ${f.id} [${f.severity}] ${f.area}: ${f.issue} Evidencia: ${f.evidence}`);
md.push('');
md.push('## Siguiente paso');
md.push('Completar walkthrough manual por rol y tareas: crear torneo, crear equipo, fichar jugador, registrar cancha gratis/pro, sponsor, admin y notificaciones, usando usuarios de prueba.');
await fs.writeFile(`${out.reports}/05-blind-audit.md`, md.join('\n'));

console.log(JSON.stringify({ ok: true, screenshots: results.viewports.flatMap(v => v.screenshots).length, findings: findings.length }, null, 2));
