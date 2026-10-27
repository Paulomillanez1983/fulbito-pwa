#!/usr/bin/env node
/**
 * catalogo-vivo.mjs — mide la base viva y escribe `supabase/catalogo.json`.
 *
 *   SUPABASE_PAT=sbp_xxx node scripts/catalogo-vivo.mjs
 *
 * Usa la Management API de Supabase (`/v1/projects/<ref>/database/query`), que es el mismo
 * camino que usa el dashboard. SOLO LEE: todas las consultas son `select` sobre el catálogo.
 *
 * El token no se escribe en ningún archivo. En GitHub Actions va como secreto `SUPABASE_PAT`.
 * Un PAT se crea en https://supabase.com/dashboard/account/tokens (se puede revocar).
 */
import { writeFile } from 'node:fs/promises';

const REF = process.env.SUPABASE_PROJECT_REF || 'tlggovsdkeptwsyytbsz';
const PAT = process.env.SUPABASE_PAT;
if (!PAT) {
  console.error('Falta SUPABASE_PAT (o SUPABASE_ACCESS_TOKEN). Sin token no se puede medir la base viva.');
  process.exit(2);
}

const q = async (sql) => {
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${PAT}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 300)}`);
  return JSON.parse(t);
};

const columnas = await q(`select c.table_name, c.column_name, c.data_type, c.udt_name, c.is_nullable, c.column_default, c.ordinal_position
  from information_schema.columns c join information_schema.tables t on t.table_schema=c.table_schema and t.table_name=c.table_name and t.table_type='BASE TABLE'
  where c.table_schema='public' order by c.table_name, c.ordinal_position`);
const funciones = await q(`select n.nspname as esquema, p.proname as nombre, pg_get_function_identity_arguments(p.oid) as argumentos,
    pg_get_function_result(p.oid) as devuelve, p.prosecdef as security_definer, p.provolatile as volatilidad,
    coalesce(array_to_string(p.proconfig,','),'') as config, pg_get_functiondef(p.oid) as definicion
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','app_private')
  order by n.nspname, p.proname`);
const triggers = await q(`select c.relname as tabla, t.tgname as nombre, pg_get_triggerdef(t.oid) as definicion, t.tgenabled as estado
  from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
  where not t.tgisinternal and n.nspname='public' order by c.relname, t.tgname`);
const constraints = await q(`select c.relname as tabla, con.conname as nombre, con.contype as tipo, pg_get_constraintdef(con.oid) as definicion, con.convalidated as validada
  from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' order by c.relname, con.conname`);
const indices = await q(`select schemaname as esquema, tablename as tabla, indexname as nombre, indexdef as definicion
  from pg_indexes where schemaname='public' order by tablename, indexname`);
const politicas = await q(`select schemaname as esquema, tablename as tabla, policyname as nombre, permissive as permisiva, roles, cmd as comando, qual as usando, with_check as chequeo
  from pg_policies where schemaname in ('public','storage') order by schemaname, tablename, policyname`);
const rls = await q(`select c.relname as tabla, case when c.relrowsecurity then 'on' else 'off' end as rls,
    case when c.relforcerowsecurity then 'force' else 'no-force' end as forzada
  from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'`);
const filas = await q(`select relname as tabla, n_live_tup as filas from pg_stat_user_tables where schemaname='public'`);
const enums = await q(`select t.typname as nombre, string_agg(e.enumlabel, ',' order by e.enumsortorder) as valores
  from pg_type t join pg_enum e on e.enumtypid=t.oid join pg_namespace n on n.oid=t.typnamespace
  where n.nspname='public' group by t.typname order by t.typname`);
const migraciones = await q(`select version, name from supabase_migrations.schema_migrations order by version`);
const infra = await q(`select 'bucket' as clase, id as objeto, case when public then 'publico' else 'privado' end as detalle from storage.buckets
  union all select 'realtime', tablename, 'supabase_realtime' from pg_publication_tables where pubname='supabase_realtime'
  union all select 'extension', extname, extversion from pg_extension`);

const tablas = {};
for (const c of columnas) {
  tablas[c.table_name] ||= { columnas: {}, rls: null, filas: null };
  tablas[c.table_name].columnas[c.column_name] = { tipo: c.data_type, udt: c.udt_name, nullable: c.is_nullable === 'YES', default: c.column_default };
}
for (const r of rls) if (tablas[r.tabla]) tablas[r.tabla].rls = `${r.rls}/${r.forzada}`;
for (const f of filas) if (tablas[f.tabla]) tablas[f.tabla].filas = Number(f.filas);

const catalogo = {
  medido: new Date().toISOString().slice(0, 10),
  proyecto: REF,
  resumen: {
    tablas: Object.keys(tablas).length,
    columnas: columnas.length,
    funciones: funciones.length,
    triggers: triggers.length,
    constraints: constraints.length,
    indices: indices.length,
    politicas: politicas.length,
    migraciones_aplicadas: migraciones.length,
  },
  tablas,
  funciones,
  triggers,
  constraints,
  indices,
  politicas,
  enums: enums.map((e) => ({ nombre: e.nombre, valores: e.valores.split(',') })),
  migraciones_aplicadas: migraciones.map((m) => ({ version: String(m.version), nombre: m.name })),
  infraestructura: infra,
};

await writeFile('supabase/catalogo.json', JSON.stringify(catalogo, null, 1));
console.log(JSON.stringify(catalogo.resumen, null, 1));
