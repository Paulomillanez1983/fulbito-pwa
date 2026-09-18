create schema if not exists app_private;

create or replace function app_private.cleanup_expired_friendly_matches()
returns integer
language plpgsql
security definer
set search_path = public, app_private
as $$
declare
  open_count integer := 0;
  stale_count integer := 0;
begin
  update public.friendly_matches
  set status = 'cancelled',
      updated_at = now()
  where status = 'open'
    and created_at < now() - interval '48 hours';
  get diagnostics open_count = row_count;

  update public.friendly_matches
  set status = 'cancelled',
      updated_at = now()
  where status in ('accepted', 'scheduled', 'result_pending')
    and scheduled_at is not null
    and scheduled_at < now() - interval '2 days'
    and home_score is null
    and away_score is null;
  get diagnostics stale_count = row_count;

  return open_count + stale_count;
end;
$$;

revoke all on function app_private.cleanup_expired_friendly_matches() from public;
revoke all on function app_private.cleanup_expired_friendly_matches() from anon;
revoke all on function app_private.cleanup_expired_friendly_matches() from authenticated;

drop function if exists public.cleanup_expired_friendly_matches();
create or replace function public.cleanup_expired_friendly_matches()
returns integer
language sql
security invoker
set search_path = ''
as $$
  select app_private.cleanup_expired_friendly_matches();
$$;

revoke all on function public.cleanup_expired_friendly_matches() from public;
revoke all on function public.cleanup_expired_friendly_matches() from anon;
revoke all on function public.cleanup_expired_friendly_matches() from authenticated;
grant execute on function public.cleanup_expired_friendly_matches() to service_role;
