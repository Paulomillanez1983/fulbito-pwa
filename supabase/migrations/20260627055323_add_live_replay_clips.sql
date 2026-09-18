create table if not exists public.live_replay_clips (
  id uuid primary key default gen_random_uuid(),
  live_stream_event_id uuid not null references public.live_stream_events(id) on delete cascade,
  label text not null check (char_length(trim(label)) between 2 and 80),
  description text,
  starts_at_seconds integer not null default 0 check (starts_at_seconds >= 0 and starts_at_seconds <= 86400),
  sort_order integer not null default 0,
  created_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists live_replay_clips_event_order_idx
on public.live_replay_clips(live_stream_event_id, sort_order, starts_at_seconds);

create trigger live_replay_clips_touch_updated_at
before update on public.live_replay_clips
for each row execute function app_private.touch_updated_at();

alter table public.live_replay_clips enable row level security;

create policy "public can read live replay clips"
on public.live_replay_clips for select
using (
  exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_stream_event_id
      and lse.visibility in ('public', 'unlisted')
      and lse.lifecycle_status in ('scheduled', 'ready', 'testing', 'live', 'complete')
  )
);

create policy "tournament managers can create live replay clips"
on public.live_replay_clips for insert
to authenticated
with check (
  created_by_user_id = auth.uid()
  and exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_stream_event_id
      and (
        app_private.has_role('admin')
        or app_private.can_manage_tournament(lse.tournament_id)
      )
  )
);

create policy "tournament managers can update live replay clips"
on public.live_replay_clips for update
to authenticated
using (
  exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_stream_event_id
      and (
        app_private.has_role('admin')
        or app_private.can_manage_tournament(lse.tournament_id)
      )
  )
)
with check (
  exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_stream_event_id
      and (
        app_private.has_role('admin')
        or app_private.can_manage_tournament(lse.tournament_id)
      )
  )
);

create policy "tournament managers can delete live replay clips"
on public.live_replay_clips for delete
to authenticated
using (
  exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_stream_event_id
      and (
        app_private.has_role('admin')
        or app_private.can_manage_tournament(lse.tournament_id)
      )
  )
);
