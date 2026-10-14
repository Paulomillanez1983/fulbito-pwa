-- CERRAR EL SOBRE-PERMISO DE `anon` Y ARREGLAR LAS LECTURAS PUBLICAS QUE HOY DAN ERROR
--
-- MEDIDO EN PRODUCCION EL 14/10/2026 (proyecto tlggovsdkeptwsyytbsz, solo consultas de lectura).
-- Nada de esto es teorico: los tres puntos se midieron contra la base real.
--
-- 1) `anon` tiene INSERT, UPDATE, DELETE, REFERENCES, TRIGGER y **TRUNCATE** sobre `teams`,
--    `team_members`, `friendly_matches` y `tournament_teams`. El TRUNCATE es lo mas grave de la
--    lista porque **RLS no cubre TRUNCATE**: ninguna politica lo frena. No es alcanzable desde la API
--    (PostgREST no expone TRUNCATE y el rol `anon` de Postgres no se puede usar sin la clave de la
--    base), pero el permiso esta de mas y se saca. Se conserva SELECT a proposito: hay politicas de
--    lectura publica que SI deben funcionar para `anon`.
--
-- 2) Las cuatro politicas de DELETE de esas tablas declaran `roles = public`, o sea que alcanzan a
--    `anon`. Su condicion llama a funciones de `app_private` que `anon` NO PUEDE EJECUTAR, asi que en
--    vez de negar con un conjunto vacio dan **ERROR 42501**. Se acotan a `authenticated`, que es para
--    quienes fueron escritas. No se afloja nada: siguen exigiendo ser dueno, dirigir o ser admin.
--
-- 3) `ad_campaigns` y `billing_promotions` tienen una politica de lectura `public` que llama a
--    `app_private.has_role('admin')`, y `anon` no tiene EXECUTE sobre esa funcion. Resultado: la
--    lectura publica no devuelve vacio, **falla**. Ya estaba anotado en el propio codigo
--    (`components/stores-screen.tsx:428`: "la lectura contesta 401 (medido con la clave publica)"), y
--    `lib/arena-data.ts:133-134` lee las dos tablas para el panel publico. O sea: las campanas y las
--    promociones no se ven sin sesion. Se le da EXECUTE a `anon` para que la politica pueda evaluarse.
--
--    POR QUE ESTO NO ABRE UNA PUERTA: `has_role` es SECURITY DEFINER y decide con `auth.uid()`, que
--    para `anon` es NULL. La rama de admin da falso y queda el filtro publico de siempre (activa +
--    vigente). Se le da EXECUTE a las cinco funciones de `app_private` por el mismo motivo: todas son
--    verificaciones de identidad y para `anon` dan falso, y hoy cualquiera de ellas convierte una
--    negacion limpia en un error 42501.

-- ---------------------------------------------------------------------------
-- 1) Sacar los permisos de ESCRITURA de `anon` (sin tocar SELECT)
-- ---------------------------------------------------------------------------
-- Se recorre el catalogo en vez de escribir las tablas a mano, para que no quede ninguna afuera y
-- para que la migracion siga sirviendo si manana aparece otra tabla con el mismo sobre-permiso.
do $$
declare
  objetivo record;
begin
  for objetivo in
    select c.relname as tabla
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and has_table_privilege('anon', c.oid, 'INSERT')
    group by c.relname
  loop
    execute format(
      'revoke insert, update, delete, truncate, references, trigger on table public.%I from anon',
      objetivo.tabla
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2) Sacar el DELETE de las cuatro politicas que no eran para `anon`
-- ---------------------------------------------------------------------------
alter policy "quien manda en el equipo puede borrarlo" on public.teams to authenticated;
alter policy "quien maneja el equipo puede quitar a un jugador" on public.team_members to authenticated;
alter policy "quien lo organiza puede borrar su amistoso" on public.friendly_matches to authenticated;
alter policy "quien inscribe puede desinscribir su equipo" on public.tournament_teams to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Que `anon` pueda evaluar las politicas publicas en vez de chocar con un error
-- ---------------------------------------------------------------------------
grant usage on schema app_private to anon;

do $$
declare
  funcion record;
begin
  for funcion in
    select p.oid::regprocedure as firma
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app_private'
      and p.proname in ('has_role', 'owns_team', 'can_manage_tournament', 'puede_dirigir', 'es_mi_club')
  loop
    execute format('grant execute on function %s to anon', funcion.firma);
  end loop;
end $$;
