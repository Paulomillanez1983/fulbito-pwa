alter table public.friendly_matches
  drop constraint if exists friendly_matches_open_requires_schedule;

alter table public.friendly_matches
  add constraint friendly_matches_open_requires_schedule
  check (status <> 'open' or scheduled_at is not null);
