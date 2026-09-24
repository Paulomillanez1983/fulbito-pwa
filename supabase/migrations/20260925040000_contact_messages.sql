-- Contacto: el unico canal que le falta a alguien que no tiene cuenta.
--
-- POR QUE UNA TABLA Y NO SOLO UN AVISO
-- Los otros tres casos de negocio (habilitacion, soporte, campanas) tienen destinatario
-- con cuenta o con casilla conocida. El contacto viene de un desconocido: alguien que
-- entro a la web, no se registro y quiere preguntar algo.
--
-- Ese mensaje necesita tres cosas que un aviso suelto no da:
--   1. Quedar guardado aunque el mail falle. Es la unica copia del mensaje.
--   2. Poder marcarse como respondido: "¿le contestamos a esta persona?" es una
--      pregunta que se hace con una tabla, no con una notificacion que se puede
--      descartar de la campanita.
--   3. Sostener el tope anti-abuso. Un formulario publico sin tope es un cañon de
--      mails apuntado a la casilla de Fulbito.
--
-- El aviso al admin se encola igual (campanita + mail), pero la tabla es la fuente.

begin;

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  topic text,
  message text not null,
  status text not null default 'new',
  /**
   * Huella del remitente (ip + navegador), con sal.
   * NO se guarda la IP: alcanza con poder contar cuantos mensajes mando el mismo
   * origen sin quedarse con el dato crudo de quien escribio.
   */
  sender_fingerprint text,
  responded_at timestamptz,
  responded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint contact_messages_status_check check (status in ('new', 'answered', 'archived')),
  -- Un mensaje sin forma de responder no sirve: el mail de vuelta es todo el canal.
  constraint contact_messages_email_check check (position('@' in email) > 1)
);

create index if not exists contact_messages_created_idx
  on public.contact_messages (created_at desc);

-- Para el tope por casilla y para buscar si alguien escribio antes.
create index if not exists contact_messages_email_idx
  on public.contact_messages (lower(email), created_at desc);

-- Para el tope por origen.
create index if not exists contact_messages_fingerprint_idx
  on public.contact_messages (sender_fingerprint, created_at desc);

-- Lo que falta responder, que es lo unico que se mira a diario.
create index if not exists contact_messages_pending_idx
  on public.contact_messages (created_at)
  where status = 'new';

alter table public.contact_messages enable row level security;

-- Solo el admin. No hay politica de insert a proposito: escribe el servidor con la
-- clave de servicio, despues de validar y de aplicar el tope. Si el cliente pudiera
-- insertar, el tope anti-abuso se saltea con un pedido directo a la API.
drop policy if exists "admins read contact messages" on public.contact_messages;
create policy "admins read contact messages"
  on public.contact_messages
  for select
  to authenticated
  using (app_private.has_role('admin'));

drop policy if exists "admins update contact messages" on public.contact_messages;
create policy "admins update contact messages"
  on public.contact_messages
  for update
  to authenticated
  using (app_private.has_role('admin'))
  with check (app_private.has_role('admin'));

-- ---------------------------------------------------------------------------
-- EL TOPE
-- ---------------------------------------------------------------------------
-- Un formulario publico sin tope es un cañon de mails apuntado a la casilla de
-- Fulbito, y de ahi al spam hay un paso. Ademas de la casilla, se protege otra cosa:
-- el acuse de recibo le sale a la direccion que escriba CUALQUIERA, asi que sin tope
-- Fulbito es un relay para mandar correo a direcciones ajenas.
--
-- La funcion devuelve el motivo del rechazo, o nulo si puede pasar. Devuelve el motivo
-- y no un booleano para poder decirle a la persona que paso (y para poder mirarlo en
-- los registros cuando alguien reclame).

create or replace function app_private.contact_rate_limit(
  target_email text,
  target_fingerprint text,
  max_per_hour_global integer default 30,
  max_per_email_per_day integer default 2,
  max_per_fingerprint_per_hour integer default 3
)
returns text
language sql
security definer
set search_path = ''
stable
as $$
  select case
    when (select count(*) from public.contact_messages
          where created_at > now() - interval '1 hour') >= max_per_hour_global
      then 'Fulbito recibio muchas consultas en la ultima hora. Probá de nuevo mas tarde.'
    when (select count(*) from public.contact_messages
          where lower(email) = lower(trim(target_email))
            and created_at > now() - interval '1 day') >= max_per_email_per_day
      then 'Ya nos escribiste con esta casilla. Te contestamos por mail.'
    when target_fingerprint is not null
      and (select count(*) from public.contact_messages
           where sender_fingerprint = target_fingerprint
             and created_at > now() - interval '1 hour') >= max_per_fingerprint_per_hour
      then 'Ya mandaste varios mensajes seguidos. Esperá un rato antes de mandar otro.'
    else null
  end;
$$;

revoke all on function app_private.contact_rate_limit(text, text, integer, integer, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- EL ENVOLTORIO, SOLO PARA EL SERVIDOR
-- ---------------------------------------------------------------------------
-- PostgREST solo expone el esquema `public`, asi que el servidor no puede llamar a la
-- funcion de `app_private`: necesita una puerta en `public`.
--
-- Esa puerta NO se le da a `anon` ni a `authenticated`. Si un visitante pudiera
-- llamarla, tendria un oraculo: escribir una direccion y ver si responde "ya nos
-- escribiste con esta casilla" es averiguar si alguien uso el formulario, y repetido
-- es averiguar quien existe. La llama el servidor con la clave de servicio, despues de
-- validar el mensaje.

create or replace function public.contact_rate_limit_check(target_email text, target_fingerprint text)
returns text
language sql
security definer
set search_path = ''
stable
as $$
  select app_private.contact_rate_limit(target_email, target_fingerprint);
$$;

revoke all on function public.contact_rate_limit_check(text, text) from public, anon, authenticated;
grant execute on function public.contact_rate_limit_check(text, text) to service_role;

commit;
