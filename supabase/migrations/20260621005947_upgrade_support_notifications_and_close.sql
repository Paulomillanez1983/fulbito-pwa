drop policy if exists "support participants can update tickets" on public.support_tickets;
create policy "support participants can update tickets"
on public.support_tickets for update
to authenticated
using (
  (select app_private.has_role('admin'))
  or requester_id = (select auth.uid())
)
with check (
  (select app_private.has_role('admin'))
  or (
    requester_id = (select auth.uid())
    and status = 'closed'::public.support_ticket_status
  )
);

create or replace function app_private.notify_support_message()
returns trigger
language plpgsql
security definer
set search_path = public, app_private
as $$
declare
  ticket record;
  sender_is_admin boolean;
  admin_row record;
begin
  select id, requester_id, subject, status
  into ticket
  from public.support_tickets
  where id = new.ticket_id;

  if ticket.id is null then
    return new;
  end if;

  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = new.sender_id
      and ur.role = 'admin'::public.app_role
  ) into sender_is_admin;

  if sender_is_admin then
    if ticket.requester_id <> new.sender_id then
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
        ticket.requester_id,
        'Soporte respondio tu consulta',
        ticket.subject,
        'support_reply',
        'support_ticket',
        ticket.id,
        '/',
        'high',
        new.sender_id,
        now() + interval '30 days',
        jsonb_build_object('ticket_id', ticket.id, 'message_id', new.id)
      );
    end if;
  else
    for admin_row in
      select user_id
      from public.user_roles
      where role = 'admin'::public.app_role
    loop
      if admin_row.user_id <> new.sender_id then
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
          'Nuevo mensaje de soporte',
          ticket.subject,
          'support_request',
          'support_ticket',
          ticket.id,
          '/admin#soporte',
          'high',
          new.sender_id,
          now() + interval '30 days',
          jsonb_build_object('ticket_id', ticket.id, 'message_id', new.id)
        );
      end if;
    end loop;
  end if;

  return new;
end;
$$;

drop trigger if exists notify_support_message_after_insert on public.support_messages;
create trigger notify_support_message_after_insert
after insert on public.support_messages
for each row execute function app_private.notify_support_message();
