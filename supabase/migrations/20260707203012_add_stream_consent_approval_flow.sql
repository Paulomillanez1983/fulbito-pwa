alter table public.live_stream_events
  add column if not exists safety_review_status text not null default 'draft',
  add column if not exists takedown_requested_at timestamptz,
  add column if not exists takedown_reason text;

do $$
begin
  alter table public.live_stream_events
    add constraint live_stream_events_safety_review_status_check
    check (safety_review_status in ('draft', 'pending_review', 'approved', 'rejected', 'revoked'));
exception
  when duplicate_object then null;
end $$;

update public.live_stream_events
set safety_review_status = case
  when contains_minors = false then 'approved'
  when safety_status = 'minors_blocked' then 'rejected'
  when safety_status = 'minors_authorized' and safety_reviewed_at is not null then 'approved'
  when safety_status = 'minors_authorized' then 'pending_review'
  when safety_status = 'needs_review' then 'pending_review'
  else safety_review_status
end
where safety_review_status = 'draft';

alter table public.friendly_match_stream_safety
  add column if not exists review_status text not null default 'draft',
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_note text,
  add column if not exists takedown_requested_at timestamptz,
  add column if not exists takedown_reason text;

do $$
begin
  alter table public.friendly_match_stream_safety
    add constraint friendly_match_stream_safety_review_status_check
    check (review_status in ('draft', 'pending_review', 'approved', 'rejected', 'revoked'));
exception
  when duplicate_object then null;
end $$;

update public.friendly_match_stream_safety
set review_status = case
  when contains_minors = false then 'approved'
  when safety_status = 'minors_blocked' then 'rejected'
  when safety_status = 'minors_authorized' then 'pending_review'
  when safety_status = 'needs_review' then 'pending_review'
  else review_status
end
where review_status = 'draft';

create table if not exists public.stream_consent_requests (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  target_type text not null check (target_type in ('live_event', 'friendly_match')),
  live_stream_event_id uuid references public.live_stream_events(id) on delete cascade,
  friendly_match_id uuid references public.friendly_matches(id) on delete cascade,
  created_by_user_id uuid references public.profiles(id) on delete set null,
  participant_label text not null check (char_length(trim(participant_label)) between 2 and 140),
  guardian_name text,
  guardian_contact text,
  is_minor boolean not null default true,
  consent_scope text[] not null default array['live', 'replay', 'clips', 'photo'],
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'revoked', 'expired')),
  responder_name text,
  responder_document_last4 text,
  responder_relation text,
  responder_contact text,
  response_note text,
  response_ip text,
  response_user_agent text,
  expires_at timestamptz not null default now() + interval '14 days',
  approved_at timestamptz,
  rejected_at timestamptz,
  revoked_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stream_consent_requests_target_check check (
    (target_type = 'live_event' and live_stream_event_id is not null and friendly_match_id is null)
    or
    (target_type = 'friendly_match' and friendly_match_id is not null and live_stream_event_id is null)
  )
);

create index if not exists stream_consent_requests_target_idx
on public.stream_consent_requests(target_type, live_stream_event_id, friendly_match_id, status);

create index if not exists stream_consent_requests_token_idx
on public.stream_consent_requests(token);

create trigger stream_consent_requests_touch_updated_at
before update on public.stream_consent_requests
for each row execute function app_private.touch_updated_at();

alter table public.stream_consent_requests enable row level security;

drop policy if exists "stream consent managers can read" on public.stream_consent_requests;
create policy "stream consent managers can read"
on public.stream_consent_requests for select
to authenticated
using (
  (select app_private.has_role('admin'))
  or (
    target_type = 'live_event'
    and exists (
      select 1
      from public.live_stream_events lse
      where lse.id = stream_consent_requests.live_stream_event_id
        and (select app_private.can_manage_tournament(lse.tournament_id))
    )
  )
  or (
    target_type = 'friendly_match'
    and exists (
      select 1
      from public.friendly_matches fm
      where fm.id = stream_consent_requests.friendly_match_id
        and (
          fm.created_by = (select auth.uid())
          or (select app_private.owns_team(fm.home_team_id))
          or (fm.away_team_id is not null and (select app_private.owns_team(fm.away_team_id)))
        )
    )
  )
);

drop policy if exists "stream consent managers can create" on public.stream_consent_requests;
create policy "stream consent managers can create"
on public.stream_consent_requests for insert
to authenticated
with check (
  created_by_user_id = (select auth.uid())
  and (
    (select app_private.has_role('admin'))
    or (
      target_type = 'live_event'
      and exists (
        select 1
        from public.live_stream_events lse
        where lse.id = stream_consent_requests.live_stream_event_id
          and (select app_private.can_manage_tournament(lse.tournament_id))
      )
    )
    or (
      target_type = 'friendly_match'
      and exists (
        select 1
        from public.friendly_matches fm
        where fm.id = stream_consent_requests.friendly_match_id
          and (
            fm.created_by = (select auth.uid())
            or (select app_private.owns_team(fm.home_team_id))
            or (fm.away_team_id is not null and (select app_private.owns_team(fm.away_team_id)))
          )
      )
    )
  )
);

drop policy if exists "stream consent managers can update" on public.stream_consent_requests;
create policy "stream consent managers can update"
on public.stream_consent_requests for update
to authenticated
using (
  (select app_private.has_role('admin'))
  or (
    target_type = 'live_event'
    and exists (
      select 1
      from public.live_stream_events lse
      where lse.id = stream_consent_requests.live_stream_event_id
        and (select app_private.can_manage_tournament(lse.tournament_id))
    )
  )
  or (
    target_type = 'friendly_match'
    and exists (
      select 1
      from public.friendly_matches fm
      where fm.id = stream_consent_requests.friendly_match_id
        and (
          fm.created_by = (select auth.uid())
          or (select app_private.owns_team(fm.home_team_id))
          or (fm.away_team_id is not null and (select app_private.owns_team(fm.away_team_id)))
        )
    )
  )
)
with check (
  (select app_private.has_role('admin'))
  or created_by_user_id = (select auth.uid())
);

drop policy if exists "public can read live stream events" on public.live_stream_events;
create policy "public can read live stream events"
on public.live_stream_events for select
using (
  contains_minors = false
  or (
    safety_status = 'minors_authorized'
    and safety_review_status = 'approved'
  )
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
          and lse.safety_review_status = 'approved'
          and lse.replay_policy = 'available'
        )
      )
  )
);
