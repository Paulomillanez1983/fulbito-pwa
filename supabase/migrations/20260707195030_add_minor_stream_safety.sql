alter table public.live_stream_events
  add column if not exists contains_minors boolean not null default false,
  add column if not exists safety_status text not null default 'not_declared',
  add column if not exists responsible_adult_name text,
  add column if not exists responsible_adult_contact text,
  add column if not exists guardian_consent_required boolean not null default false,
  add column if not exists guardian_consent_confirmed boolean not null default false,
  add column if not exists organization_authorized boolean not null default false,
  add column if not exists privacy_notice_accepted boolean not null default false,
  add column if not exists participant_count integer not null default 0,
  add column if not exists guardian_consent_count integer not null default 0,
  add column if not exists chat_policy text not null default 'platform_default',
  add column if not exists replay_policy text not null default 'available',
  add column if not exists safety_declared_by_user_id uuid references public.profiles(id) on delete set null,
  add column if not exists safety_declared_at timestamptz,
  add column if not exists safety_reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists safety_reviewed_at timestamptz,
  add column if not exists safety_notes text;

do $$
begin
  alter table public.live_stream_events
    add constraint live_stream_events_safety_status_check
    check (safety_status in ('not_declared', 'no_minors', 'minors_authorized', 'needs_review', 'minors_blocked'));
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter table public.live_stream_events
    add constraint live_stream_events_chat_policy_check
    check (chat_policy in ('platform_default', 'moderated', 'off'));
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter table public.live_stream_events
    add constraint live_stream_events_replay_policy_check
    check (replay_policy in ('available', 'pending_review', 'blocked'));
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter table public.live_stream_events
    add constraint live_stream_events_participant_counts_check
    check (participant_count >= 0 and guardian_consent_count >= 0 and guardian_consent_count <= participant_count);
exception
  when duplicate_object then null;
end $$;

create table if not exists public.live_event_media_consents (
  id uuid primary key default gen_random_uuid(),
  live_stream_event_id uuid not null references public.live_stream_events(id) on delete cascade,
  participant_label text not null check (char_length(trim(participant_label)) between 2 and 120),
  participant_kind text not null default 'player' check (participant_kind in ('player', 'staff', 'spectator', 'other')),
  is_minor boolean not null default false,
  guardian_name text,
  guardian_relation text,
  consent_scope text[] not null default array['photo', 'live', 'replay', 'clips'],
  consent_status text not null default 'declared' check (consent_status in ('declared', 'verified', 'revoked')),
  evidence_reference text,
  declared_by_user_id uuid references public.profiles(id) on delete set null,
  declared_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists live_event_media_consents_event_idx
on public.live_event_media_consents(live_stream_event_id, consent_status, is_minor);

create trigger live_event_media_consents_touch_updated_at
before update on public.live_event_media_consents
for each row execute function app_private.touch_updated_at();

alter table public.live_event_media_consents enable row level security;

create table if not exists public.friendly_match_stream_safety (
  id uuid primary key default gen_random_uuid(),
  friendly_match_id uuid not null references public.friendly_matches(id) on delete cascade unique,
  declared_by_user_id uuid references public.profiles(id) on delete set null,
  contains_minors boolean not null default false,
  safety_status text not null default 'not_declared' check (safety_status in ('not_declared', 'no_minors', 'minors_authorized', 'needs_review', 'minors_blocked')),
  responsible_adult_name text,
  responsible_adult_contact text,
  guardian_consent_confirmed boolean not null default false,
  organization_authorized boolean not null default false,
  privacy_notice_accepted boolean not null default false,
  participant_count integer not null default 0 check (participant_count >= 0),
  guardian_consent_count integer not null default 0 check (guardian_consent_count >= 0),
  chat_policy text not null default 'platform_default' check (chat_policy in ('platform_default', 'moderated', 'off')),
  replay_policy text not null default 'available' check (replay_policy in ('available', 'pending_review', 'blocked')),
  declared_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  alter table public.friendly_match_stream_safety
    add constraint friendly_match_stream_safety_counts_check
    check (guardian_consent_count <= participant_count);
exception
  when duplicate_object then null;
end $$;

create index if not exists friendly_match_stream_safety_match_idx
on public.friendly_match_stream_safety(friendly_match_id, safety_status);

create trigger friendly_match_stream_safety_touch_updated_at
before update on public.friendly_match_stream_safety
for each row execute function app_private.touch_updated_at();

alter table public.friendly_match_stream_safety enable row level security;

drop policy if exists "public can read live stream events" on public.live_stream_events;
create policy "public can read live stream events"
on public.live_stream_events for select
using (
  contains_minors = false
  or safety_status = 'minors_authorized'
);

drop policy if exists "public can read live replay clips" on public.live_replay_clips;
create policy "public can read live replay clips"
on public.live_replay_clips for select
using (
  exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_replay_clips.live_stream_event_id
      and lse.visibility in ('public', 'unlisted')
      and lse.lifecycle_status in ('scheduled', 'ready', 'testing', 'live', 'complete')
      and (
        lse.contains_minors = false
        or (
          lse.safety_status = 'minors_authorized'
          and lse.replay_policy = 'available'
        )
      )
  )
);

create policy "event managers can read live media consents"
on public.live_event_media_consents for select
to authenticated
using (
  exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_event_media_consents.live_stream_event_id
      and (
        (select app_private.has_role('admin'))
        or (select app_private.can_manage_tournament(lse.tournament_id))
      )
  )
);

create policy "event managers can create live media consents"
on public.live_event_media_consents for insert
to authenticated
with check (
  declared_by_user_id = (select auth.uid())
  and exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_event_media_consents.live_stream_event_id
      and (
        (select app_private.has_role('admin'))
        or (select app_private.can_manage_tournament(lse.tournament_id))
      )
  )
);

create policy "event managers can update live media consents"
on public.live_event_media_consents for update
to authenticated
using (
  exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_event_media_consents.live_stream_event_id
      and (
        (select app_private.has_role('admin'))
        or (select app_private.can_manage_tournament(lse.tournament_id))
      )
  )
)
with check (
  exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_event_media_consents.live_stream_event_id
      and (
        (select app_private.has_role('admin'))
        or (select app_private.can_manage_tournament(lse.tournament_id))
      )
  )
);

create policy "friendly managers can read stream safety"
on public.friendly_match_stream_safety for select
to authenticated
using (
  exists (
    select 1
    from public.friendly_matches fm
    where fm.id = friendly_match_stream_safety.friendly_match_id
      and (
        (select app_private.has_role('admin'))
        or fm.created_by = (select auth.uid())
        or (select app_private.owns_team(fm.home_team_id))
        or (fm.away_team_id is not null and (select app_private.owns_team(fm.away_team_id)))
      )
  )
);

create policy "friendly managers can create stream safety"
on public.friendly_match_stream_safety for insert
to authenticated
with check (
  declared_by_user_id = (select auth.uid())
  and exists (
    select 1
    from public.friendly_matches fm
    where fm.id = friendly_match_stream_safety.friendly_match_id
      and (
        (select app_private.has_role('admin'))
        or fm.created_by = (select auth.uid())
        or (select app_private.owns_team(fm.home_team_id))
        or (fm.away_team_id is not null and (select app_private.owns_team(fm.away_team_id)))
      )
  )
);

create policy "friendly managers can update stream safety"
on public.friendly_match_stream_safety for update
to authenticated
using (
  exists (
    select 1
    from public.friendly_matches fm
    where fm.id = friendly_match_stream_safety.friendly_match_id
      and (
        (select app_private.has_role('admin'))
        or fm.created_by = (select auth.uid())
        or (select app_private.owns_team(fm.home_team_id))
        or (fm.away_team_id is not null and (select app_private.owns_team(fm.away_team_id)))
      )
  )
)
with check (
  exists (
    select 1
    from public.friendly_matches fm
    where fm.id = friendly_match_stream_safety.friendly_match_id
      and (
        (select app_private.has_role('admin'))
        or fm.created_by = (select auth.uid())
        or (select app_private.owns_team(fm.home_team_id))
        or (fm.away_team_id is not null and (select app_private.owns_team(fm.away_team_id)))
      )
  )
);
