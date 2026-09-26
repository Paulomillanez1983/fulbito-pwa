-- SOPORTE EN VIVO, Y CON UN DESTINO AL QUE LLEGAR
--
-- DOS COSAS QUE FALTABAN, Y LAS DOS SE NOTAN EN LA MISMA CONVERSACION
--
-- 1. EL HILO NO SE ACTUALIZABA SOLO
--
-- Solo `user_notifications` estaba en la publicacion de Realtime
-- (20260622110829_enable_user_notifications_realtime.sql). `support_messages` no: la respuesta del
-- equipo quedaba escrita en la base y la persona la veia recien cuando cerraba y volvia a abrir el
-- panel. La campanita avisaba que habia respuesta, pero el texto no estaba, y en una conversacion
-- eso es la mitad de la respuesta.
--
-- Se agregan las dos tablas: `support_messages` trae el texto y `support_tickets` trae el estado
-- (tomado, resuelto, cerrado), que es lo otro que cambia sin que la persona haga nada. Sin la
-- segunda, el hilo se actualiza pero el estado sigue diciendo "abierto" hasta recargar.
--
-- RLS: Realtime evalua las politicas de fila por cada cambio antes de entregarlo. La lectura de
-- `support_messages` ya permite solo al solicitante del ticket o a un administrador
-- (20260621004140). Agregar la tabla aca habilita la ENTREGA, no la lectura: la lectura la sigue
-- decidiendo la politica, y nadie recibe un hilo ajeno.
--
-- 2. EL AVISO NO LLEVABA A LA CONVERSACION
--
-- El aviso de "soporte respondio tu consulta" se guardaba con `action_url = '/'`, que no es un
-- destino: la campanita mostraba un boton que no llevaba a ningun lado, o directamente ningun
-- boton. El contrato de destinos (`lib/notifications/registry.ts`) declaraba `support_reply` sin
-- ruta porque no habia una pantalla del hilo que se pudiera enlazar.
--
-- Ahora la hay: `/app#soporte` abre el panel de soporte sobre la app. Se cambia el emisor -el
-- trigger- y se arreglan los avisos ya guardados, que si no quedan con el destino viejo para
-- siempre.

do $$
begin
  if exists (
    select 1
    from pg_publication
    where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'support_messages'
  ) then
    alter publication supabase_realtime add table public.support_messages;
  end if;
end;
$$;

do $$
begin
  if exists (
    select 1
    from pg_publication
    where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'support_tickets'
  ) then
    alter publication supabase_realtime add table public.support_tickets;
  end if;
end;
$$;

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
        -- A la conversacion. `/app#soporte` abre el panel de soporte, que es donde esta el hilo.
        '/app#soporte',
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

-- Los avisos ya guardados: el destino viejo no lleva a ningun lado y no se arregla solo.
update public.user_notifications
set action_url = '/app#soporte'
where notification_type = 'support_reply'
  and (action_url is null or action_url = '/');
