#!/usr/bin/env node
/**
 * contratos.mjs — el candado entre la base, el código y la documentación.
 *
 *   node scripts/contratos.mjs --verificar     falla (exit 1) si el código pide algo que la base no tiene
 *   node scripts/contratos.mjs --mapa          reescribe docs/CONTRATOS.md
 *   node scripts/contratos.mjs --impacto=ruta  dice qué se rompe si tocás ese archivo
 *
 * La fuente de verdad del esquema es `supabase/catalogo.json`, que se baja de la base viva con
 * `scripts/catalogo-vivo.mjs`. Si ese archivo no existe, se cae a lo que dicen las migraciones
 * (y se avisa: sin catálogo no se puede detectar drift).
 */
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative, sep, dirname } from 'node:path';

const RAIZ = process.cwd();
const CATALOGO = join(RAIZ, 'supabase', 'catalogo.json');
const ZONAS = ['app', 'lib', 'components'];
const EXT = new Set(['.ts', '.tsx', '.mjs', '.js']);

async function* caminar(dir) {
  let entradas = [];
  try { entradas = await readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entradas) {
    if (['node_modules', '.next', '.git'].includes(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* caminar(p);
    else if (EXT.has(e.name.slice(e.name.lastIndexOf('.')))) yield p;
  }
}

const leerTexto = async (p) => readFile(p, 'utf8').catch(() => '');
const norm = (p) => relative(RAIZ, p).split(sep).join('/');

// ---------- 1. Modelo que el código espera ----------
async function leerCodigo() {
  const archivos = [];
  for (const zona of ZONAS) {
    for await (const p of caminar(join(RAIZ, zona))) {
      const txt = await leerTexto(p);
      const ruta = norm(p);
      const tablas = new Map(); // tabla -> Set(columnas citadas en select)
      const rpc = new Set();
      const rutasApi = new Set();
      const env = new Set();

      // Tabla sola (cualquier consulta) y, si hay select inmediato, sus columnas.
      for (const m of txt.matchAll(/\.from\(\s*['"]([a-z0-9_]+)['"]\s*\)/g)) {
        if (!tablas.has(m[1])) tablas.set(m[1], new Set());
      }
      for (const m of txt.matchAll(/\.from\(\s*['"]([a-z0-9_]+)['"]\s*\)\s*\.select\(\s*['"]([^'"]{0,500})['"]/g)) {
        const tabla = m[1];
        const cols = new Set(tablas.get(tabla) ?? []);
        if (!m[2].includes('*')) {
          // Las relaciones anidadas (`teams(name,badge_url)`) son de OTRA tabla: se descartan enteras.
          const relaciones = new Set([...m[2].matchAll(/([a-z_][a-z0-9_]*)\s*\(/g)].map((x) => x[1]));
          let plano = m[2];
          while (/\([^()]*\)/.test(plano)) plano = plano.replace(/\([^()]*\)/g, '');
          for (const bruto of plano.split(',')) {
            if (relaciones.has(bruto.trim())) continue;
            const col = bruto.trim().split(':')[0].trim();
            // Solo columnas simples: se descartan relaciones, alias, casts y operadores.
            if (/^[a-z][a-z0-9_]*$/.test(col)) cols.add(col);
          }
        }
        tablas.set(tabla, cols);
      }
      for (const m of txt.matchAll(/\.rpc\(\s*['"]([a-z0-9_]+)['"]/g)) rpc.add(m[1]);
      for (const m of txt.matchAll(/['"`](\/api\/[A-Za-z0-9_\-/\[\]\.]+)/g)) rutasApi.add(m[1]);
      for (const m of txt.matchAll(/process\.env\.([A-Z0-9_]+)/g)) env.add(m[1]);
      for (const m of txt.matchAll(/process\.env\[['"]([A-Z0-9_]+)['"]\]/g)) env.add(m[1]);

      archivos.push({ ruta, txt, tablas, rpc, rutasApi, env, lineas: txt.split('\n').length });
    }
  }
  /* ORDEN ESTABLE (27/10/2026). `readdir` no promete el mismo orden en Windows que en Linux, y el mapa
     listaba a los consumidores en el orden en que los encontraba: el mismo repo generaba dos
     `docs/CONTRATOS.md` distintos según la máquina, y el candado del CI se peleaba consigo mismo
     ("el mapa quedó viejo") sin que nadie hubiera tocado nada. */
  /* Órden por código de carácter, NO `localeCompare`: la comparación por configuración regional cambia
     entre Windows y Linux (y con el ICU de cada Node), así que el mismo repo generaba dos mapas
     distintos y el candado se peleaba consigo mismo. */
  return archivos.sort((a, b) => (a.ruta < b.ruta ? -1 : a.ruta > b.ruta ? 1 : 0));
}

// ---------- 2. Modelo de la base ----------
async function leerBase() {
  if (existsSync(CATALOGO)) {
    const c = JSON.parse(await readFile(CATALOGO, 'utf8'));
    return { origen: 'catalogo.json', medido: c.medido, tablas: c.tablas, funciones: c.funciones, politicas: c.politicas, migraciones: c.migraciones_aplicadas, resumen: c.resumen };
  }
  // Sin catálogo: se deduce de las migraciones (peor, pero sirve para no quedar ciego).
  const dir = join(RAIZ, 'supabase', 'migrations');
  const tablas = {};
  const funciones = [];
  let archivos = [];
  try { archivos = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort(); } catch { /* sin migraciones */ }
  for (const f of archivos) {
    const sql = await leerTexto(join(dir, f));
    for (const m of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z0-9_]+)\s*\(([\s\S]*?)\n\);/gi)) {
      tablas[m[1]] ||= { columnas: {}, columnas_conocidas: false };
    }
    for (const m of sql.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?public\.([a-z0-9_]+)\s+add\s+column\s+(?:if\s+not\s+exists\s+)?([a-z0-9_]+)/gi)) {
      if (tablas[m[1]]) tablas[m[1]].columnas[m[2]] = { tipo: 'desconocido', nullable: true, default: null };
    }
    for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public|app_private)\.([a-z0-9_]+)/gi)) funciones.push({ nombre: m[1] });
  }
  return { origen: 'migraciones', medido: null, tablas, funciones, politicas: [], migraciones: archivos.map((f) => ({ version: f.slice(0, 14), nombre: f })), resumen: { tablas: Object.keys(tablas).length } };
}

// ---------- 3. Verificación ----------
async function verificar(codigo, base) {
  const problemas = [];
  const tablasBase = new Set(Object.keys(base.tablas));
  const rpcBase = new Set((base.funciones ?? []).filter((f) => f.esquema === 'public' || !f.esquema).map((f) => f.nombre));
  const rutasReales = new Set();

  for (const f of codigo) {
    const m = f.ruta.match(/^app(\/api\/.*)\/route\.(ts|tsx)$/);
    if (m) {
      const r = m[1].replace(/\[[^\]]+\]/g, (x) => x);
      rutasReales.add(r);
    }
  }

  for (const f of codigo) {
    for (const [tabla, cols] of f.tablas) {
      if (!tablasBase.has(tabla)) {
        problemas.push({ tipo: 'tabla-inexistente', archivo: f.ruta, objeto: tabla, detalle: 'la tabla no existe en la base' });
        continue;
      }
      const vivas = base.tablas[tabla]?.columnas ?? {};
      const conocidas = Object.keys(vivas);
      if (!conocidas.length) continue;
      for (const col of cols) {
        if (!conocidas.includes(col)) problemas.push({ tipo: 'columna-inexistente', archivo: f.ruta, objeto: `${tabla}.${col}`, detalle: 'la columna no existe en la base' });
      }
    }
    for (const r of f.rpc) if (!rpcBase.has(r)) problemas.push({ tipo: 'rpc-inexistente', archivo: f.ruta, objeto: r, detalle: 'la función no existe en la base' });
  }

  // Rutas /api citadas por el código que no existen como route.ts
  const prefijos = [...rutasReales];
  for (const f of codigo) {
    for (const r of f.rutasApi) {
      const limpia = r.replace(/\$\{[^}]*\}/g, '').replace(/\?.*$/, '').replace(/\/$/, '');
      if (!limpia || limpia.split('/').length < 3) continue;
      const existe = prefijos.some((p) => p === limpia || p.startsWith(limpia + '/') || limpia.startsWith(p + '/'));
      const dinamica = r.includes('${');
      if (!existe && !dinamica) problemas.push({ tipo: 'ruta-inexistente', archivo: f.ruta, objeto: limpia, detalle: 'no hay app/api/**/route.ts para esa ruta' });
    }
  }

  // Variables de entorno: usadas y no declaradas
  const declaradas = new Set();
  if (existsSync(join(RAIZ, '.env.example'))) {
    const t = await leerTexto(join(RAIZ, '.env.example'));
    for (const m of t.matchAll(/^([A-Z0-9_]+)=/gm)) declaradas.add(m[1]);
  }
  const usadas = new Map();
  for (const f of codigo) for (const e of f.env) (usadas.get(e) ?? usadas.set(e, new Set()).get(e)).add(f.ruta);
  for (const [e, fs] of usadas) {
    if (!declaradas.has(e) && !/^(NODE_ENV|VERCEL|NEXT_RUNTIME|CI|PATH|HOME)/.test(e)) {
      problemas.push({ tipo: 'env-no-declarada', archivo: [...fs][0], objeto: e, detalle: `usada en ${fs.size} archivo(s) y no está en .env.example` });
    }
  }
  return problemas;
}

// ---------- 4. Mapa de contratos ----------
async function mapa(codigo, base) {
  const lineas = [];
  const nombres = Object.keys(base.tablas).sort();
  const consumidores = (t) => codigo.filter((f) => f.tablas.has(t)).map((f) => f.ruta);
  const politicasPorTabla = new Map();
  for (const p of base.politicas ?? []) {
    if (!politicasPorTabla.has(p.tabla)) politicasPorTabla.set(p.tabla, []);
    politicasPorTabla.get(p.tabla).push(p);
  }

  lineas.push('# Contratos: quién manda y quién consume', '');
  lineas.push('Generado por `npm run contratos`. **No editar a mano.**');
  lineas.push('');
  lineas.push(`- Base medida: ${base.medido ?? 'sin catálogo (deducido de las migraciones)'} · origen: \`${base.origen}\``);
  lineas.push(`- Tablas: ${nombres.length} · columnas: ${base.resumen?.columnas ?? 's/d'} · funciones: ${(base.funciones ?? []).length} · políticas: ${(base.politicas ?? []).length}`);
  lineas.push('');
  lineas.push('## Tablas', '');
  lineas.push('| Tabla | Cols | Filas | RLS | Políticas | Archivos que la tocan |', '|---|---:|---:|---|---:|---|');
  for (const t of nombres) {
    const info = base.tablas[t];
    const pol = politicasPorTabla.get(t) ?? [];
    const csv = consumidores(t);
    lineas.push(`| \`${t}\` | ${Object.keys(info.columnas ?? {}).length} | ${info.filas ?? '—'} | ${info.rls ?? 's/d'} | ${pol.length} | ${csv.length ? csv.slice(0, 3).map((x) => '`' + x + '`').join('<br>') + (csv.length > 3 ? `<br>+${csv.length - 3}` : '') : '**nadie**'} |`);
  }
  lineas.push('');
  lineas.push('## Funciones / RPC', '');
  lineas.push('| Función | Seguridad | Llamadores en el código |', '|---|---|---|');
  for (const f of (base.funciones ?? []).filter((x) => x.esquema === 'public').sort((a, b) => a.nombre.localeCompare(b.nombre))) {
    const llamadores = codigo.filter((c) => c.rpc.has(f.nombre)).map((c) => c.ruta);
    lineas.push(`| \`${f.nombre}\` | ${f.security_definer ? 'DEFINER' : 'invoker'} | ${llamadores.length ? llamadores.slice(0, 3).map((x) => '`' + x + '`').join('<br>') : '—'} |`);
  }
  lineas.push('');
  lineas.push('## Rutas de API y sus consumidores', '');
  const rutas = codigo.map((f) => [f.ruta.match(/^app(\/api\/.*)\/route\.(ts|tsx)$/)?.[1], f]).filter(([r]) => r);
  lineas.push('| Ruta | Archivo | Consumidores |', '|---|---|---|');
  for (const [r, f] of rutas.sort((a, b) => a[0].localeCompare(b[0]))) {
    const usos = codigo.filter((c) => [...c.rutasApi].some((u) => u.startsWith(r))).map((c) => c.ruta);
    lineas.push(`| \`${r}\` | \`${f.ruta}\` | ${usos.length ? usos.slice(0, 3).map((x) => '`' + x + '`').join('<br>') + (usos.length > 3 ? `<br>+${usos.length - 3}` : '') : '**nadie**'} |`);
  }
  await mkdir(join(RAIZ, 'docs'), { recursive: true });
  await writeFile(join(RAIZ, 'docs', 'CONTRATOS.md'), lineas.join('\n'));
  return `docs/CONTRATOS.md (${nombres.length} tablas, ${rutas.length} rutas)`;
}

// ---------- 5. Impacto ----------
async function impacto(objetivo, codigo, base) {
  const salida = [];
  const tocadas = new Set();
  const propio = codigo.find((f) => f.ruta === objetivo || f.ruta.endsWith('/' + objetivo));
  if (!propio) {
    salida.push(`No encontré \`${objetivo}\` en app/, lib/ ni components/.`);
  } else {
    for (const t of propio.tablas.keys()) tocadas.add(t);
    for (const r of propio.rpc) tocadas.add('rpc:' + r);
    salida.push(`## ${propio.ruta}`, '');
    salida.push(`Toca ${tocadas.size} objeto(s) de base y ${propio.rutasApi.size} ruta(s) de API.`);
    salida.push('');
    for (const t of tocadas) {
      const limpio = t.replace(/^rpc:/, '');
      const otros = codigo.filter((f) => f.ruta !== propio.ruta && (t.startsWith('rpc:') ? f.rpc.has(limpio) : f.tablas.has(limpio))).map((f) => f.ruta);
      if (otros.length) {
        salida.push(`- **${t}** también lo usa: ${otros.map((x) => '`' + x + '`').join(', ')}`);
      }
    }
    // Dependencias por import
    const nombreBase = propio.ruta.replace(/\.(ts|tsx|mjs|js)$/, '');
    const importan = codigo.filter((f) => f.ruta !== propio.ruta && new RegExp(`from\\s+['"][^'"]*${nombreBase.split('/').pop()}['"]`).test(f.txt)).map((f) => f.ruta);
    if (importan.length) salida.push('', `Importan este archivo: ${importan.map((x) => '`' + x + '`').join(', ')}`);
    const politicas = (base.politicas ?? []).filter((p) => tocadas.has(p.tabla));
    if (politicas.length) salida.push('', `Políticas RLS que gobiernan esas tablas: ${politicas.length}`);
  }
  return salida.join('\n');
}

// ---------- main ----------
const arg = process.argv.slice(2);
const codigo = await leerCodigo();
const base = await leerBase();

if (arg.includes('--verificar')) {
  const problemas = await verificar(codigo, base);
  const porTipo = problemas.reduce((a, p) => ((a[p.tipo] ??= []), a[p.tipo].push(p), a), {});
  console.log(`Fuente del esquema: ${base.origen}${base.medido ? ` (medido ${base.medido})` : ''}`);
  console.log(`Archivos analizados: ${codigo.length}`);
  if (!problemas.length) {
    console.log('\nSin desincronizaciones: todo lo que el código pide existe en la base.');
  } else {
    for (const [tipo, lista] of Object.entries(porTipo)) {
      console.log(`\n${tipo.toUpperCase()} (${lista.length})`);
      for (const p of lista.slice(0, 40)) console.log(`  ${p.objeto}  ←  ${p.archivo}`);
      if (lista.length > 40) console.log(`  … y ${lista.length - 40} más`);
    }
    process.exitCode = 1;
  }
} else if (arg.includes('--mapa')) {
  console.log(await mapa(codigo, base));
} else if (arg.some((a) => a.startsWith('--impacto='))) {
  const objetivo = arg.find((a) => a.startsWith('--impacto=')).split('=')[1];
  console.log(await impacto(objetivo, codigo, base));
} else {
  console.log('Uso: node scripts/contratos.mjs --verificar | --mapa | --impacto=ruta/al/archivo.tsx');
}

