alter table public.tournaments
  add column if not exists edition_label text not null default 'Apertura 2026',
  add column if not exists category_label text not null default 'Libre',
  add column if not exists division_label text not null default 'General',
  add column if not exists public_summary text,
  add column if not exists contact_name text,
  add column if not exists contact_phone text,
  add column if not exists public_visibility text not null default 'public'
    check (public_visibility in ('public', 'unlisted', 'private'));

create index if not exists tournaments_public_structure_idx
on public.tournaments(public_visibility, commercial_status, edition_label, category_label, division_label, created_at desc);

create table if not exists public.tournament_posts (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null default auth.uid(),
  title text not null,
  body text not null,
  status text not null default 'published' check (status in ('draft', 'published', 'archived')),
  pinned boolean not null default false,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tournament_posts_public_idx
on public.tournament_posts(tournament_id, status, pinned desc, published_at desc);

create table if not exists public.tournament_documents (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  uploaded_by uuid references public.profiles(id) on delete set null default auth.uid(),
  title text not null,
  document_url text not null,
  document_type text not null default 'reglamento'
    check (document_type in ('reglamento', 'planilla', 'fixture', 'comunicado', 'otro')),
  status text not null default 'published' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tournament_documents_public_idx
on public.tournament_documents(tournament_id, status, document_type, created_at desc);

create table if not exists public.tournament_sponsors (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  ad_campaign_id uuid references public.ad_campaigns(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  sponsor_name text not null,
  package_code text not null default 'tournament'
    check (package_code in ('date', 'tournament', 'premium')),
  status text not null default 'pending'
    check (status in ('pending', 'active', 'paused', 'expired', 'rejected')),
  logo_url text,
  target_url text,
  placement_notes text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  paid_amount integer not null default 0 check (paid_amount >= 0),
  impressions_goal integer not null default 0 check (impressions_goal >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tournament_sponsors_tournament_status_idx
on public.tournament_sponsors(tournament_id, status, package_code, starts_at desc);

create table if not exists public.tournament_staff (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  invited_email text,
  role text not null
    check (role in ('owner', 'admin', 'referee', 'scorekeeper', 'press', 'sponsor_manager', 'treasury')),
  status text not null default 'active' check (status in ('invited', 'active', 'revoked')),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tournament_staff_has_identity check (user_id is not null or invited_email is not null),
  unique (tournament_id, user_id, role)
);

create index if not exists tournament_staff_tournament_status_idx
on public.tournament_staff(tournament_id, status, role);

create table if not exists public.match_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  player_id uuid references public.team_members(id) on delete set null,
  event_kind text not null
    check (event_kind in ('goal', 'assist', 'yellow_card', 'red_card', 'mvp', 'injury', 'note')),
  minute integer check (minute is null or minute between 0 and 180),
  notes text,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists match_events_match_idx
on public.match_events(match_id, event_kind, minute nulls last);

create index if not exists match_events_tournament_player_idx
on public.match_events(tournament_id, player_id, event_kind);

create table if not exists public.player_suspensions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  player_id uuid references public.team_members(id) on delete set null,
  reason text not null,
  status text not null default 'active' check (status in ('pending', 'active', 'served', 'revoked')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  matches_to_serve integer not null default 1 check (matches_to_serve >= 0),
  served_matches integer not null default 0 check (served_matches >= 0),
  source_match_id uuid references public.matches(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists player_suspensions_active_idx
on public.player_suspensions(tournament_id, status, player_id);

drop trigger if exists tournament_posts_touch_updated_at on public.tournament_posts;
create trigger tournament_posts_touch_updated_at
before update on public.tournament_posts
for each row execute function app_private.touch_updated_at();

drop trigger if exists tournament_documents_touch_updated_at on public.tournament_documents;
create trigger tournament_documents_touch_updated_at
before update on public.tournament_documents
for each row execute function app_private.touch_updated_at();

drop trigger if exists tournament_sponsors_touch_updated_at on public.tournament_sponsors;
create trigger tournament_sponsors_touch_updated_at
before update on public.tournament_sponsors
for each row execute function app_private.touch_updated_at();

drop trigger if exists tournament_staff_touch_updated_at on public.tournament_staff;
create trigger tournament_staff_touch_updated_at
before update on public.tournament_staff
for each row execute function app_private.touch_updated_at();

drop trigger if exists player_suspensions_touch_updated_at on public.player_suspensions;
create trigger player_suspensions_touch_updated_at
before update on public.player_suspensions
for each row execute function app_private.touch_updated_at();

create or replace function app_private.can_staff_tournament(target_tournament_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select (select app_private.can_manage_tournament(target_tournament_id))
    or exists (
      select 1
      from public.tournament_staff staff
      where staff.tournament_id = target_tournament_id
        and staff.user_id = (select auth.uid())
        and staff.status = 'active'
        and staff.role in ('owner', 'admin', 'referee', 'scorekeeper', 'press', 'sponsor_manager', 'treasury')
    );
$$;

revoke all on function app_private.can_staff_tournament(uuid) from public;
revoke all on function app_private.can_staff_tournament(uuid) from anon;
grant execute on function app_private.can_staff_tournament(uuid) to authenticated;

alter table public.tournament_posts enable row level security;
alter table public.tournament_documents enable row level security;
alter table public.tournament_sponsors enable row level security;
alter table public.tournament_staff enable row level security;
alter table public.match_events enable row level security;
alter table public.player_suspensions enable row level security;

drop policy if exists "public can read published tournament posts" on public.tournament_posts;
create policy "public can read published tournament posts"
on public.tournament_posts for select
using (
  status = 'published'
  and exists (
    select 1 from public.tournaments t
    where t.id = tournament_id
      and t.public_visibility in ('public', 'unlisted')
      and coalesce(t.commercial_status::text, 'active') = 'active'
  )
);

drop policy if exists "tournament staff can manage posts" on public.tournament_posts;
create policy "tournament staff can manage posts"
on public.tournament_posts for all
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)))
with check ((select app_private.can_staff_tournament(tournament_id)));

drop policy if exists "public can read published tournament documents" on public.tournament_documents;
create policy "public can read published tournament documents"
on public.tournament_documents for select
using (
  status = 'published'
  and exists (
    select 1 from public.tournaments t
    where t.id = tournament_id
      and t.public_visibility in ('public', 'unlisted')
      and coalesce(t.commercial_status::text, 'active') = 'active'
  )
);

drop policy if exists "tournament staff can manage documents" on public.tournament_documents;
create policy "tournament staff can manage documents"
on public.tournament_documents for all
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)))
with check ((select app_private.can_staff_tournament(tournament_id)));

drop policy if exists "public can read active tournament sponsors" on public.tournament_sponsors;
create policy "public can read active tournament sponsors"
on public.tournament_sponsors for select
using (
  status = 'active'
  and starts_at <= now()
  and (ends_at is null or ends_at >= now())
  and exists (
    select 1 from public.tournaments t
    where t.id = tournament_id
      and t.public_visibility in ('public', 'unlisted')
      and coalesce(t.commercial_status::text, 'active') = 'active'
  )
);

drop policy if exists "tournament staff can manage sponsors" on public.tournament_sponsors;
create policy "tournament staff can manage sponsors"
on public.tournament_sponsors for all
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)))
with check ((select app_private.can_staff_tournament(tournament_id)));

drop policy if exists "tournament staff can read staff" on public.tournament_staff;
create policy "tournament staff can read staff"
on public.tournament_staff for select
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)));

drop policy if exists "tournament owners can manage staff" on public.tournament_staff;
create policy "tournament owners can manage staff"
on public.tournament_staff for all
to authenticated
using ((select app_private.can_manage_tournament(tournament_id)))
with check ((select app_private.can_manage_tournament(tournament_id)));

drop policy if exists "public can read match events" on public.match_events;
create policy "public can read match events"
on public.match_events for select
using (
  exists (
    select 1 from public.tournaments t
    where t.id = tournament_id
      and t.public_visibility in ('public', 'unlisted')
      and coalesce(t.commercial_status::text, 'active') = 'active'
  )
);

drop policy if exists "tournament staff can manage match events" on public.match_events;
create policy "tournament staff can manage match events"
on public.match_events for all
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)))
with check ((select app_private.can_staff_tournament(tournament_id)));

drop policy if exists "public can read active player suspensions" on public.player_suspensions;
create policy "public can read active player suspensions"
on public.player_suspensions for select
using (
  status in ('pending', 'active')
  and exists (
    select 1 from public.tournaments t
    where t.id = tournament_id
      and t.public_visibility in ('public', 'unlisted')
      and coalesce(t.commercial_status::text, 'active') = 'active'
  )
);

drop policy if exists "tournament staff can manage player suspensions" on public.player_suspensions;
create policy "tournament staff can manage player suspensions"
on public.player_suspensions for all
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)))
with check ((select app_private.can_staff_tournament(tournament_id)));
