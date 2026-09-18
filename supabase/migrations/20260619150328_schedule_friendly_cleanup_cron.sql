create extension if not exists pg_cron with schema extensions;

do $$
begin
  if not exists (
    select 1
    from cron.job
    where jobname = 'cleanup-expired-friendly-matches'
  ) then
    perform cron.schedule(
      'cleanup-expired-friendly-matches',
      '17 5 * * *',
      'select app_private.cleanup_expired_friendly_matches();'
    );
  end if;
end;
$$;
