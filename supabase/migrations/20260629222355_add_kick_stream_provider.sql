alter table public.live_stream_events
  add column if not exists stream_provider text not null default 'youtube',
  add column if not exists watch_url text,
  add column if not exists embed_url text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'live_stream_events_stream_provider_check'
  ) then
    alter table public.live_stream_events
      add constraint live_stream_events_stream_provider_check
      check (stream_provider in ('youtube', 'kick', 'tiktok', 'facebook', 'instagram', 'external'));
  end if;
end $$;

update public.live_stream_events
set
  stream_provider = case
    when coalesce(youtube_watch_url, youtube_embed_url, '') ilike '%kick.com%' then 'kick'
    when coalesce(youtube_watch_url, youtube_embed_url, '') ilike '%tiktok.com%' then 'tiktok'
    when coalesce(youtube_watch_url, youtube_embed_url, '') ilike '%facebook.com%' then 'facebook'
    when coalesce(youtube_watch_url, youtube_embed_url, '') ilike '%instagram.com%' then 'instagram'
    when coalesce(youtube_watch_url, youtube_embed_url, '') = '' then stream_provider
    else 'youtube'
  end,
  watch_url = coalesce(watch_url, youtube_watch_url, youtube_embed_url),
  embed_url = coalesce(embed_url, youtube_embed_url);

create index if not exists live_stream_events_provider_status_idx
on public.live_stream_events (stream_provider, lifecycle_status, created_at desc);

insert into public.live_stream_channels (name, handle, provider, channel_url, is_official, supports_auto_mock, status)
values ('FulbitoLatam Kick', 'fulbitolatam', 'kick', 'https://kick.com/fulbitolatam', true, false, 'active')
on conflict do nothing;
