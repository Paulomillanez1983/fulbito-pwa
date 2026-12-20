-- =====================================================================
-- FASE 3 · VER QUIEN ENTRA
--
-- El panel no tenia forma de saber cuantas cuentas hay, quien volvio ni cuando. Supabase ya guarda
-- `auth.users.last_sign_in_at`, pero la app nunca lo leia y no habia un "ultimo visto" propio.
--
-- Se agrega:
--   1. `profiles.last_seen_at`: la ultima vez que la persona uso la app con sesion.
--   2. `registrar_mi_actividad()`: la funcion que cada persona llama para marcarse. Se auto-limita a
--      una escritura por dia (si ya se marco hoy, no hace nada) y solo puede tocar la fila propia
--      (`auth.uid()`), aunque sea security definer.
--   3. Nadie mas que `authenticated` puede ejecutarla: `anon` no.
-- =====================================================================

alter table public.profiles add column if not exists last_seen_at timestamptz;

create or replace function public.registrar_mi_actividad()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.profiles
  set last_seen_at = now()
  where id = auth.uid()
    and (last_seen_at is null or last_seen_at < now() - interval '1 day');
$$;

revoke all on function public.registrar_mi_actividad() from public;
revoke all on function public.registrar_mi_actividad() from anon;
grant execute on function public.registrar_mi_actividad() to authenticated;

create index if not exists profiles_last_seen_at_idx on public.profiles (last_seen_at desc nulls last);
