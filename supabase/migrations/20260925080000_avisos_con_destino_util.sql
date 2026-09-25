-- =====================================================================================
-- UN AVISO NO PUEDE LLEVAR A NINGUN LADO
-- =====================================================================================
--
-- MEDIDO EN PRODUCCION, en la campanita del telefono:
--
--   Novedad · Bienvenido a Fulbito Arena, Paulo Mill...   ->  action_url = '/app'
--   Novedad · Paulo Millanez, que te parecio Fulbito      ->  action_url = '/app'
--
-- `/app` es la pantalla donde la persona YA ESTA cuando toca el aviso (la campanita vive
-- adentro de `/app`). Resultado: toca "Abrir" y no pasa nada. Un boton que no lleva a ningun
-- lado es peor que no tener boton, porque enseña a desconfiar de todos los avisos.
--
-- Y hay un segundo caso, mas silencioso: una pestaña que no existe. El shell rechaza en
-- SILENCIO cualquier `?tab=` que no este en su lista, y la persona aterriza en la pantalla de
-- inicio creyendo que el aviso funciono.
--
-- TRES CAPAS, PORQUE ESTO NO PUEDE VOLVER A PASAR
--
--   1. La base (aca): el unico escritor del buzon normaliza el destino. Si no sirve, se
--      guarda sin destino en vez de guardar un boton roto.
--   2. La interfaz (`lib/notifications/destination.ts`): aunque la fila vieja tenga un destino
--      inutil, no se muestra el boton.
--   3. Los datos que ya estan mal: se corrigen aca abajo, con un destino que si sirve.

begin;

-- ---------------------------------------------------------------------------------
-- 1. Los datos que ya estan mal
-- ---------------------------------------------------------------------------------
--
-- La bienvenida invita a sumarse con un equipo: la lleva a "Mi plantel", que es donde eso se
-- hace. Y el pedido de opinion apunta al formulario de contacto, que existe y sirve: en una
-- app instalada no hay tienda de aplicaciones donde calificar, asi que el lugar donde la
-- persona puede decir algo es el formulario. Un boton con destino real, no un callejon.

update public.user_notifications
   set action_url = '/app?tab=squad'
 where title ilike 'Bienvenido a Fulbito%'
   and (action_url is null or action_url = '/app');

update public.user_notifications
   set action_url = '/contacto'
 where title ilike '%que te parecio Fulbito%'
   and (action_url is null or action_url = '/app');

-- Cualquier otro aviso que apunte exactamente a la pantalla donde vive la campanita: se le
-- quita el destino en vez de dejar un boton que no hace nada.
update public.user_notifications
   set action_url = null
 where action_url = '/app';

-- Y los que apuntan a una pestaña que el shell no conoce.
update public.user_notifications
   set action_url = null
 where action_url ~ '[?&]tab='
   and split_part(split_part(action_url, 'tab=', 2), '&', 1)
       not in ('home', 'matches', 'league', 'squad', 'venues', 'professors', 'stores');

-- ---------------------------------------------------------------------------------
-- 2. El guardian, en el unico escritor del buzon
-- ---------------------------------------------------------------------------------
--
-- Se normaliza el destino AL ENTRAR: si no sirve, se guarda sin destino. Es el mismo criterio
-- que aplica la interfaz, pero del lado de la base, para que ninguna emision futura pueda
-- crear un boton roto ni desde la base ni desde el servidor.

create or replace function app_private.encolar_aviso(
  target_user uuid,
  target_email text,
  target_title text,
  target_body text,
  target_type text,
  target_category text,
  target_priority text,
  target_action_url text,
  target_metadata jsonb,
  target_dedupe_key text,
  target_group_key text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_email text := nullif(lower(trim(coalesce(target_email, ''))), '');
  destino text;
begin
  if target_user is null and clean_email is null then
    return;
  end if;

  destino := nullif(trim(coalesce(target_action_url, '')), '');

  -- Un destino que no sirve no se guarda: se guarda el aviso SIN boton.
  if destino is not null then
    if destino !~ '^/' then
      destino := null;                                   -- no es de esta app
    elsif destino = '/app' then
      destino := null;                                   -- es la pantalla donde ya esta
    elsif destino ~ '[?&]tab=' and
          split_part(split_part(destino, 'tab=', 2), '&', 1)
          not in ('home', 'matches', 'league', 'squad', 'venues', 'professors', 'stores') then
      destino := null;                                   -- la pestaña no existe
    end if;
  end if;

  insert into public.user_notifications (
    user_id, recipient_email, recipient_kind, title, body, notification_type,
    category, lane, priority, action_url, metadata, dedupe_key, group_key
  )
  values (
    target_user,
    clean_email,
    case when target_user is null then 'email' else 'user' end,
    target_title,
    target_body,
    target_type,
    target_category,
    case when target_category = 'promo' then 'marketing' else 'transactional' end,
    coalesce(target_priority, 'normal'),
    destino,
    coalesce(target_metadata, '{}'::jsonb),
    nullif(lower(trim(coalesce(target_dedupe_key, ''))), ''),
    nullif(trim(coalesce(target_group_key, '')), '')
  )
  on conflict (dedupe_key) do nothing;
end $$;

commit;
