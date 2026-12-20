-- =====================================================================
-- FASE 1 · CERRAR EL SOBREPERMISO DE anon EN app_private
--
-- Medido el 20/12/2026 en la base viva (foto ANTES): de 77 funciones en app_private, anon podia
-- ejecutar 40 y authenticated 56. Las nuevas heredaban EXECUTE de PUBLIC (default de Postgres) y
-- el barrido de 20260618213030 no las alcanzo.
--
-- Que hace, sin romper nada:
--   1. A cada funcion de app_private le revoca EXECUTE de PUBLIC (que es lo que le abre la puerta a anon).
--   2. Si ANTES authenticated podia ejecutarla (56), se lo vuelve a conceder explicito.
--   3. No toca los GRANT explicitos a anon que ya existian (has_role, owns_team, es_mi_club,
--      puede_dirigir, can_manage_tournament, resolve_invite_link): son los que necesitan las
--      politicas publicas y los dejo como estaban.
--   4. Deja a futuro: las funciones nuevas en app_private ya no nacen ejecutables por PUBLIC.
-- =====================================================================

do $$
declare
  fn record;
begin
  for fn in
    select p.proname,
           pg_get_function_identity_arguments(p.oid) as argumentos,
           has_function_privilege('authenticated', p.oid, 'execute') as authenticated_puede
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app_private'
  loop
    execute format('revoke execute on function app_private.%I(%s) from public', fn.proname, fn.argumentos);
    if fn.authenticated_puede then
      execute format('grant execute on function app_private.%I(%s) to authenticated', fn.proname, fn.argumentos);
    end if;
  end loop;
end
$$;

alter default privileges in schema app_private revoke execute on functions from public;
