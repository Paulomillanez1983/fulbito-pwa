-- =====================================================================
-- FASE 1 · LAS DOS TABLAS DE RESPALDO TIENEN RLS DESACTIVADO (2 ERRORES DE ADVISORS)
--
-- `respaldo_entitlements_20261026` (6 filas) y `respaldo_tournament_pro_20261026` (1 fila) quedaron
-- como copias de seguridad del 26/10 sin RLS: con la clave publicable cualquiera puede leerlas.
-- Se activa RLS (sin politicas: solo service_role las lee) y se les quitan los permisos de tabla.
-- No se borran: son respaldos.
-- =====================================================================

alter table if exists public.respaldo_entitlements_20261026 enable row level security;
alter table if exists public.respaldo_tournament_pro_20261026 enable row level security;

do $$
declare
  tabla text;
begin
  foreach tabla in array array['respaldo_entitlements_20261026', 'respaldo_tournament_pro_20261026']
  loop
    if exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = tabla
    ) then
      execute format('revoke all on table public.%I from anon, authenticated', tabla);
    end if;
  end loop;
end
$$;
