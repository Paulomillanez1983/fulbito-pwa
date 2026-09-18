create or replace function app_private.notify_admins_payment_request()
returns trigger
language plpgsql
security definer
set search_path = public, app_private
as $$
declare
  admin_row record;
  plan_label text;
begin
  if new.status <> 'pending_review'::public.payment_request_status then
    return new;
  end if;

  plan_label := case new.plan_code
    when 'team_pro' then 'Equipo Pro'
    when 'tournament_pro' then 'Torneo Pro'
    when 'featured_venue' then 'Cancha Pro'
    when 'sponsor' then 'Sponsor local'
    else 'Beneficio Pro'
  end;

  for admin_row in
    select user_id
    from public.user_roles
    where role = 'admin'::public.app_role
  loop
    if admin_row.user_id <> new.requester_id and not exists (
      select 1
      from public.user_notifications existing
      where existing.user_id = admin_row.user_id
        and existing.notification_type = 'admin_payment_request'
        and existing.target_type = 'payment_request'
        and existing.target_id = new.id
    ) then
      insert into public.user_notifications (
        user_id,
        title,
        body,
        notification_type,
        target_type,
        target_id,
        action_url,
        priority,
        created_by,
        expires_at,
        metadata
      )
      values (
        admin_row.user_id,
        'Nuevo comprobante para revisar',
        plan_label || ' / ' || coalesce(new.title, 'Solicitud premium'),
        'admin_payment_request',
        'payment_request',
        new.id,
        '/admin#pagos',
        'high',
        new.requester_id,
        now() + interval '30 days',
        jsonb_build_object(
          'plan_code', new.plan_code,
          'amount', new.amount,
          'target_type', new.target_type,
          'target_id', new.target_id,
          'requester_id', new.requester_id
        )
      );
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists notify_admins_payment_request_after_insert on public.payment_requests;
create trigger notify_admins_payment_request_after_insert
after insert on public.payment_requests
for each row execute function app_private.notify_admins_payment_request();

revoke all on function app_private.notify_admins_payment_request() from public;
revoke all on function app_private.notify_admins_payment_request() from anon;
revoke all on function app_private.notify_admins_payment_request() from authenticated;
