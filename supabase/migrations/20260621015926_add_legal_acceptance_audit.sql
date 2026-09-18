create table if not exists public.legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  email text,
  terms_version text not null,
  privacy_version text not null,
  liability_version text not null,
  accepted_at timestamptz not null default now(),
  source text not null default 'app',
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);

create unique index if not exists legal_acceptances_user_versions_key
on public.legal_acceptances(user_id, terms_version, privacy_version, liability_version);

create index if not exists legal_acceptances_user_accepted_idx
on public.legal_acceptances(user_id, accepted_at desc);

create index if not exists legal_acceptances_versions_idx
on public.legal_acceptances(terms_version, privacy_version, liability_version, accepted_at desc);

alter table public.legal_acceptances enable row level security;

drop policy if exists "users can read own legal acceptances" on public.legal_acceptances;
create policy "users can read own legal acceptances"
on public.legal_acceptances
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "users can create own legal acceptances" on public.legal_acceptances;
create policy "users can create own legal acceptances"
on public.legal_acceptances
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "admins can read legal acceptances" on public.legal_acceptances;
create policy "admins can read legal acceptances"
on public.legal_acceptances
for select
to authenticated
using ((select app_private.has_role('admin')));

create or replace function app_private.record_legal_acceptance(
  accepted_user_id uuid,
  accepted_email text,
  accepted_terms_version text,
  accepted_privacy_version text,
  accepted_liability_version text,
  accepted_source text default 'app',
  accepted_ip_address inet default null,
  accepted_user_agent text default null
)
returns public.legal_acceptances
language plpgsql
security definer
set search_path = public, app_private
as $$
declare
  inserted_acceptance public.legal_acceptances;
begin
  if accepted_user_id is null then
    raise exception 'Usuario requerido para aceptar terminos.';
  end if;

  if accepted_user_id <> (select auth.uid()) and not app_private.has_role('admin') then
    raise exception 'No podes registrar aceptaciones legales de otro usuario.';
  end if;

  insert into public.legal_acceptances (
    user_id,
    email,
    terms_version,
    privacy_version,
    liability_version,
    source,
    ip_address,
    user_agent
  )
  values (
    accepted_user_id,
    nullif(trim(accepted_email), ''),
    accepted_terms_version,
    accepted_privacy_version,
    accepted_liability_version,
    coalesce(nullif(trim(accepted_source), ''), 'app'),
    accepted_ip_address,
    nullif(trim(accepted_user_agent), '')
  )
  on conflict (user_id, terms_version, privacy_version, liability_version)
  do update set
    email = coalesce(excluded.email, public.legal_acceptances.email),
    source = excluded.source,
    ip_address = coalesce(excluded.ip_address, public.legal_acceptances.ip_address),
    user_agent = coalesce(excluded.user_agent, public.legal_acceptances.user_agent)
  returning * into inserted_acceptance;

  return inserted_acceptance;
end;
$$;

revoke all on function app_private.record_legal_acceptance(uuid, text, text, text, text, text, inet, text) from public;
grant execute on function app_private.record_legal_acceptance(uuid, text, text, text, text, text, inet, text) to authenticated;
