-- =====================================================================
-- FASE 4c · EVENTOS DEL EMBUDO
--
-- Hasta hoy no habia forma de saber donde se cae la gente: no hay analitica de ningun tipo.
-- `app_events` guarda los pocos pasos que importan (alta, equipo creado, paywall visto, invitacion
-- compartida, pago aprobado). La escribe solo `registrar_evento()`, que pone `auth.uid()` de quien
-- llama; nadie lee la tabla salvo el service_role (RLS activo, sin politicas).
-- =====================================================================

create table if not exists public.app_events (
  id uuid primary key default gen_random_uuid(),
  evento text not null,
  user_id uuid,
  props jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists app_events_created_at_idx on public.app_events (created_at desc);
create index if not exists app_events_evento_created_at_idx on public.app_events (evento, created_at desc);

alter table public.app_events enable row level security;

create or replace function public.registrar_evento(p_evento text, p_props jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_evento text := left(trim(coalesce(p_evento, '')), 60);
begin
  if v_evento = '' then
    return;
  end if;
  /* Sin sesion solo se admite el fallo de login (para medir cuantos intentos se caen). */
  if auth.uid() is null and v_evento <> 'login_error' then
    return;
  end if;
  insert into public.app_events (evento, user_id, props)
  values (v_evento, auth.uid(), coalesce(p_props, '{}'::jsonb));
end;
$$;

revoke all on function public.registrar_evento(text, jsonb) from public;
grant execute on function public.registrar_evento(text, jsonb) to anon, authenticated;
