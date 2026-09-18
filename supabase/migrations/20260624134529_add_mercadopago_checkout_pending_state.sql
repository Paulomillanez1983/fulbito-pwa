alter type public.payment_request_status add value if not exists 'checkout_pending';

alter policy "users can create own payment requests"
on public.payment_requests
with check (
  requester_id = (select auth.uid())
  and (
    status::text = 'pending_review'
    or (
      status::text = 'checkout_pending'
      and payment_provider = 'mercadopago'
      and proof_path is null
    )
  )
  and not exists (
    select 1
    from public.user_blocks ub
    where ub.blocked_user_id = (select auth.uid())
  )
);

alter policy "admins or owners can update payment requests"
on public.payment_requests
using (
  (select app_private.has_role('admin'))
  or (
    requester_id = (select auth.uid())
    and status::text = any (array['checkout_pending', 'pending_review', 'rejected'])
  )
)
with check (
  (select app_private.has_role('admin'))
  or (
    requester_id = (select auth.uid())
    and status::text = any (array['checkout_pending', 'pending_review', 'cancelled'])
  )
);

create or replace function app_private.expire_mercadopago_checkout_requests()
returns integer
language plpgsql
security definer
set search_path = public, app_private
as $$
declare
  expired_count integer := 0;
begin
  update public.payment_requests
  set status = 'cancelled',
      provider_status = 'checkout_expired',
      admin_note = coalesce(admin_note, 'Checkout Mercado Pago expirado sin aprobacion.'),
      updated_at = now()
  where payment_provider = 'mercadopago'
    and status::text = 'checkout_pending'
    and created_at < now() - interval '45 minutes'
    and coalesce(provider_status, '') not in ('approved', 'authorized');

  get diagnostics expired_count = row_count;
  return expired_count;
end;
$$;

revoke all on function app_private.expire_mercadopago_checkout_requests() from public;
revoke all on function app_private.expire_mercadopago_checkout_requests() from anon;
revoke all on function app_private.expire_mercadopago_checkout_requests() from authenticated;

drop function if exists public.expire_mercadopago_checkout_requests();
create or replace function public.expire_mercadopago_checkout_requests()
returns integer
language sql
security invoker
set search_path = ''
as $$
  select app_private.expire_mercadopago_checkout_requests();
$$;

revoke all on function public.expire_mercadopago_checkout_requests() from public;
revoke all on function public.expire_mercadopago_checkout_requests() from anon;
revoke all on function public.expire_mercadopago_checkout_requests() from authenticated;
grant execute on function public.expire_mercadopago_checkout_requests() to service_role;

create extension if not exists pg_cron with schema extensions;

do $$
begin
  if not exists (
    select 1
    from cron.job
    where jobname = 'expire-mercadopago-checkouts'
  ) then
    perform cron.schedule(
      'expire-mercadopago-checkouts',
      '*/10 * * * *',
      'select app_private.expire_mercadopago_checkout_requests();'
    );
  end if;
end;
$$;
