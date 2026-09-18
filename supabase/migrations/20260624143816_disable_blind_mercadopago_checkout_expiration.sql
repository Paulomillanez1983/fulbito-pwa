do $$
begin
  if exists (
    select 1
    from cron.job
    where jobname = 'expire-mercadopago-checkouts'
  ) then
    perform cron.unschedule('expire-mercadopago-checkouts');
  end if;
end;
$$;

create or replace function app_private.expire_mercadopago_checkout_requests()
returns integer
language sql
security definer
set search_path = public, app_private
as $$
  select 0;
$$;

revoke all on function app_private.expire_mercadopago_checkout_requests() from public;
revoke all on function app_private.expire_mercadopago_checkout_requests() from anon;
revoke all on function app_private.expire_mercadopago_checkout_requests() from authenticated;
