do $$
begin
  create type public.tournament_commercial_origin as enum (
    'legacy',
    'paid_tournament_pro',
    'venue_pro_included',
    'admin_grant'
  );
exception
  when duplicate_object then null;
end
$$;

do $$
begin
  create type public.tournament_commercial_status as enum (
    'unverified',
    'pending_payment',
    'active',
    'expired',
    'revoked'
  );
exception
  when duplicate_object then null;
end
$$;

do $$
begin
  create type public.invite_link_kind as enum (
    'tournament_team',
    'team_player'
  );
exception
  when duplicate_object then null;
end
$$;

alter table public.tournaments
  add column if not exists commercial_origin public.tournament_commercial_origin not null default 'legacy',
  add column if not exists commercial_status public.tournament_commercial_status not null default 'unverified',
  add column if not exists commercial_source_venue_id uuid references public.venues(id) on delete set null,
  add column if not exists commercial_source_payment_request_id uuid references public.payment_requests(id) on delete set null,
  add column if not exists commercial_note text;

create index if not exists tournaments_commercial_origin_idx
on public.tournaments(commercial_origin, commercial_status, created_at desc);

create index if not exists tournaments_commercial_source_venue_idx
on public.tournaments(commercial_source_venue_id, commercial_status, created_at desc);

update public.tournaments t
set
  commercial_origin = 'paid_tournament_pro',
  commercial_status = 'active',
  commercial_source_payment_request_id = pr.id
from public.payment_requests pr
where pr.plan_code = 'tournament_pro'
  and pr.target_type = 'tournament'
  and pr.target_id = t.id
  and pr.status = 'approved'
  and t.commercial_origin = 'legacy';

create or replace function app_private.has_active_venue_pro(target_venue_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.account_entitlements ae
    join public.venues v on v.id = target_venue_id
    where ae.plan_code = 'featured_venue'
      and ae.target_type = 'venue'
      and ae.target_id = target_venue_id
      and ae.owner_id = auth.uid()
      and v.owner_id = auth.uid()
      and (ae.expires_at is null or ae.expires_at > now())
  );
$$;

drop policy if exists "authenticated users can create tournaments" on public.tournaments;
drop policy if exists "organizers can create tournaments" on public.tournaments;

create policy "users can create pending paid tournaments"
on public.tournaments for insert
to authenticated
with check (
  organizer_id = auth.uid()
  and venue_id is null
  and commercial_source_venue_id is null
  and commercial_origin = 'paid_tournament_pro'
  and commercial_status = 'pending_payment'
);

create policy "venue pro owners can create included tournaments"
on public.tournaments for insert
to authenticated
with check (
  organizer_id = auth.uid()
  and venue_id is not null
  and commercial_source_venue_id = venue_id
  and commercial_origin = 'venue_pro_included'
  and commercial_status = 'active'
  and app_private.has_active_venue_pro(venue_id)
);

create policy "admins can create commercial tournaments"
on public.tournaments for insert
to authenticated
with check (app_private.has_role('admin'));

create table if not exists public.invite_links (
  id uuid primary key default gen_random_uuid(),
  kind public.invite_link_kind not null,
  code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_by uuid not null references public.profiles(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  expires_at timestamptz,
  revoked_at timestamptz,
  max_uses integer check (max_uses is null or max_uses > 0),
  use_count integer not null default 0 check (use_count >= 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint invite_links_kind_target check (
    (kind = 'tournament_team' and tournament_id is not null and team_id is null)
    or (kind = 'team_player' and team_id is not null)
  )
);

create table if not exists public.invite_acceptances (
  id uuid primary key default gen_random_uuid(),
  invite_link_id uuid not null references public.invite_links(id) on delete cascade,
  accepted_by uuid references public.profiles(id) on delete set null,
  team_id uuid references public.teams(id) on delete set null,
  tournament_id uuid references public.tournaments(id) on delete set null,
  accepted_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists invite_links_created_by_idx
on public.invite_links(created_by, created_at desc);

create index if not exists invite_links_tournament_idx
on public.invite_links(tournament_id, created_at desc);

create index if not exists invite_links_team_idx
on public.invite_links(team_id, created_at desc);

create index if not exists invite_acceptances_link_idx
on public.invite_acceptances(invite_link_id, accepted_at desc);

drop trigger if exists invite_links_touch_updated_at on public.invite_links;
create trigger invite_links_touch_updated_at
before update on public.invite_links
for each row execute function app_private.touch_updated_at();

alter table public.invite_links enable row level security;
alter table public.invite_acceptances enable row level security;

create or replace function app_private.resolve_invite_link(invite_code text)
returns table (
  id uuid,
  kind public.invite_link_kind,
  tournament_id uuid,
  team_id uuid,
  expires_at timestamptz,
  max_uses integer,
  use_count integer
)
language sql
security definer
set search_path = ''
as $$
  select
    il.id,
    il.kind,
    il.tournament_id,
    il.team_id,
    il.expires_at,
    il.max_uses,
    il.use_count
  from public.invite_links il
  where il.code = invite_code
    and il.revoked_at is null
    and (il.expires_at is null or il.expires_at > now())
    and (il.max_uses is null or il.use_count < il.max_uses)
  limit 1;
$$;

revoke all on function app_private.resolve_invite_link(text) from public;
grant execute on function app_private.resolve_invite_link(text) to anon, authenticated;

create or replace function public.resolve_invite_link(invite_code text)
returns table (
  id uuid,
  kind public.invite_link_kind,
  tournament_id uuid,
  team_id uuid,
  expires_at timestamptz,
  max_uses integer,
  use_count integer
)
language sql
security invoker
set search_path = ''
as $$
  select *
  from app_private.resolve_invite_link(invite_code);
$$;

grant execute on function public.resolve_invite_link(text) to anon, authenticated;

create or replace function app_private.record_invite_acceptance(
  invite_code text,
  accepted_team_id uuid default null,
  accepted_tournament_id uuid default null,
  acceptance_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_invite public.invite_links%rowtype;
  acceptance_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Tenes que iniciar sesion para aceptar una invitacion.';
  end if;

  select *
  into selected_invite
  from public.invite_links il
  where il.code = invite_code
    and il.revoked_at is null
    and (il.expires_at is null or il.expires_at > now())
    and (il.max_uses is null or il.use_count < il.max_uses)
  for update;

  if selected_invite.id is null then
    raise exception 'La invitacion no existe, vencio o fue revocada.';
  end if;

  if selected_invite.kind = 'tournament_team'
    and accepted_tournament_id is not null
    and accepted_tournament_id <> selected_invite.tournament_id then
    raise exception 'La invitacion no corresponde a este torneo.';
  end if;

  if selected_invite.kind = 'team_player'
    and accepted_team_id is not null
    and accepted_team_id <> selected_invite.team_id then
    raise exception 'La invitacion no corresponde a este equipo.';
  end if;

  if selected_invite.kind = 'team_player'
    and selected_invite.tournament_id is not null
    and accepted_tournament_id is not null
    and accepted_tournament_id <> selected_invite.tournament_id then
    raise exception 'La invitacion no corresponde a este torneo.';
  end if;

  insert into public.invite_acceptances (
    invite_link_id,
    accepted_by,
    team_id,
    tournament_id,
    metadata
  )
  values (
    selected_invite.id,
    auth.uid(),
    coalesce(accepted_team_id, selected_invite.team_id),
    coalesce(accepted_tournament_id, selected_invite.tournament_id),
    coalesce(acceptance_metadata, '{}'::jsonb)
  )
  returning id into acceptance_id;

  update public.invite_links
  set use_count = use_count + 1
  where id = selected_invite.id;

  return acceptance_id;
end;
$$;

revoke all on function app_private.record_invite_acceptance(text, uuid, uuid, jsonb) from public;
grant execute on function app_private.record_invite_acceptance(text, uuid, uuid, jsonb) to authenticated;

create or replace function public.record_invite_acceptance(
  invite_code text,
  accepted_team_id uuid default null,
  accepted_tournament_id uuid default null,
  acceptance_metadata jsonb default '{}'::jsonb
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select app_private.record_invite_acceptance(
    invite_code,
    accepted_team_id,
    accepted_tournament_id,
    acceptance_metadata
  );
$$;

grant execute on function public.record_invite_acceptance(text, uuid, uuid, jsonb) to authenticated;

create or replace function app_private.accept_tournament_team_invite(
  invite_code text,
  accepted_team_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_invite public.invite_links%rowtype;
  selected_team public.teams%rowtype;
  acceptance_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Tenes que iniciar sesion para aceptar una invitacion.';
  end if;

  select *
  into selected_invite
  from public.invite_links il
  where il.code = invite_code
    and il.kind = 'tournament_team'
    and il.revoked_at is null
    and (il.expires_at is null or il.expires_at > now())
    and (il.max_uses is null or il.use_count < il.max_uses)
  for update;

  if selected_invite.id is null then
    raise exception 'La invitacion no existe, vencio o fue revocada.';
  end if;

  select *
  into selected_team
  from public.teams t
  where t.id = accepted_team_id;

  if selected_team.id is null then
    raise exception 'No se encontro el equipo.';
  end if;

  if selected_team.owner_id <> auth.uid() then
    raise exception 'Solo el dueno del equipo puede aceptar esta invitacion.';
  end if;

  insert into public.tournament_teams (tournament_id, team_id, status)
  values (selected_invite.tournament_id, selected_team.id, 'approved')
  on conflict (tournament_id, team_id)
  do update set status = excluded.status;

  insert into public.invite_acceptances (
    invite_link_id,
    accepted_by,
    team_id,
    tournament_id,
    metadata
  )
  values (
    selected_invite.id,
    auth.uid(),
    selected_team.id,
    selected_invite.tournament_id,
    jsonb_build_object('action', 'team_enrolled')
  )
  returning id into acceptance_id;

  update public.invite_links
  set use_count = use_count + 1
  where id = selected_invite.id;

  return selected_invite.tournament_id;
end;
$$;

revoke all on function app_private.accept_tournament_team_invite(text, uuid) from public;
grant execute on function app_private.accept_tournament_team_invite(text, uuid) to authenticated;

create or replace function public.accept_tournament_team_invite(
  invite_code text,
  accepted_team_id uuid
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select app_private.accept_tournament_team_invite(invite_code, accepted_team_id);
$$;

grant execute on function public.accept_tournament_team_invite(text, uuid) to authenticated;

drop policy if exists "public can read active invite links" on public.invite_links;

drop policy if exists "creators and admins can manage invite links" on public.invite_links;
create policy "creators and admins can manage invite links"
on public.invite_links for all
to authenticated
using (
  created_by = auth.uid()
  or app_private.has_role('admin')
  or (tournament_id is not null and app_private.can_manage_tournament(tournament_id))
  or (team_id is not null and app_private.owns_team(team_id))
)
with check (
  app_private.has_role('admin')
  or (
    created_by = auth.uid()
    and (
      (tournament_id is not null and app_private.can_manage_tournament(tournament_id))
      or (team_id is not null and app_private.owns_team(team_id))
    )
  )
);

drop policy if exists "admins can read invite acceptances" on public.invite_acceptances;
create policy "admins can read invite acceptances"
on public.invite_acceptances for select
to authenticated
using (
  app_private.has_role('admin')
  or accepted_by = auth.uid()
  or exists (
    select 1
    from public.invite_links il
    where il.id = invite_link_id
      and (
        il.created_by = auth.uid()
        or (il.tournament_id is not null and app_private.can_manage_tournament(il.tournament_id))
        or (il.team_id is not null and app_private.owns_team(il.team_id))
      )
  )
);

drop policy if exists "authenticated can record invite acceptances" on public.invite_acceptances;
