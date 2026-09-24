-- Infraestructura de notificaciones de Fulbito Arena.
--
-- QUE RESUELVE
-- Hasta hoy nadie avisaba al admin cuando alguien se anotaba, y el usuario se
-- enteraba de que le habian aprobado la cuenta solo si recargaba la app. El
-- problema de fondo no era el mecanismo (push y mail ya existian) sino que cada
-- pantalla tenia que acordarse de avisar: lo que nadie escribe, no avisa, y no
-- falla nada que se pueda ver.
--
-- LA DECISION
-- "Centralizado para entregar, descentralizado para emitir".
--   * Emision: triggers en la base. Si la ficha se crea, el aviso se encola en la
--     MISMA transaccion, sin importar por donde entro el cambio (app, panel,
--     script, importacion). Si la transaccion falla, no queda un aviso de algo
--     que no paso; si hay aviso, la transaccion paso.
--   * Buzon: `public.user_notifications`, la tabla que ya existe. Insertar en ella
--     ya es notificar dentro de la app (Realtime hace el resto), asi que ese canal
--     sale gratis.
--   * Reparto: un despachador lee pendientes y reparte FUERA del request del
--     usuario, con reintentos y registro. Si el reparto fuera dentro del request
--     del alta, un SMTP lento haria fallar el alta.
--
-- LO QUE ESTA MIGRACION TOCA
--   1. El buzon: destinatario por mail (caso "contacto", gente sin cuenta),
--      categoria, via (transaccional vs campanas), idempotencia y estado real de
--      entrega por canal.
--   2. `professors`: el estado `rejected` con su motivo.
--   3. Los triggers que emiten: alta de ficha y cambio de estado.
--   4. El webhook que despierta al despachador, reapuntado al dominio canonico y
--      con el secreto movido a Vault.
--   5. Las preferencias por usuario y categoria (campanas apagadas por defecto).
--
-- POR QUE EL ESTADO VA POR CANAL
-- `pushed_at` marcaba "procesado", no "entregado": cuando el usuario no tenia
-- ningun dispositivo suscripto, la fila se marcaba igual. Con 76 avisos y una sola
-- suscripcion en todo el sistema, el tablero decia que todo habia salido y no
-- habia llegado nada. De ahi en adelante: `processed_at` / `delivered_at` y un
-- `*_status` por canal. Un verde tiene que significar que llego.

begin;

-- ---------------------------------------------------------------------------
-- 1. EL BUZON
-- ---------------------------------------------------------------------------

-- El caso "contacto" viene de un formulario publico: no hay usuario, solo una
-- direccion a la que responder. Si `user_id` fuera obligatorio, ese caso no
-- entraria y habria que rehacer el diseño entero.
alter table public.user_notifications alter column user_id drop not null;

alter table public.user_notifications
  add column if not exists recipient_email text,
  add column if not exists recipient_kind text not null default 'user',
  add column if not exists category text not null default 'account',
  add column if not exists lane text not null default 'transactional',
  add column if not exists dedupe_key text,
  add column if not exists processed_at timestamptz,
  add column if not exists delivered_at timestamptz,
  add column if not exists push_status text,
  add column if not exists push_attempts integer not null default 0,
  add column if not exists push_last_error text,
  add column if not exists email_status text,
  add column if not exists email_attempts integer not null default 0,
  add column if not exists email_last_error text,
  add column if not exists emailed_at timestamptz,
  -- Cuando reintentar. Sin esto, un aviso que falla vuelve a intentarse en cada
  -- corrida y le pega al servicio de push (o a Gmail) en un bucle apretado: el
  -- camino mas rapido a que te bloqueen.
  add column if not exists push_next_attempt_at timestamptz,
  add column if not exists email_next_attempt_at timestamptz;

-- Un aviso sin destinatario no se puede entregar: ni por campanita ni por mail.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_notifications'::regclass and conname = 'user_notifications_destino_check'
  ) then
    alter table public.user_notifications
      add constraint user_notifications_destino_check
      check (user_id is not null or recipient_email is not null);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_notifications'::regclass and conname = 'user_notifications_recipient_kind_check'
  ) then
    alter table public.user_notifications
      add constraint user_notifications_recipient_kind_check
      check (recipient_kind in ('user', 'email'));
  end if;

  -- Cuatro casos, tal como los pidio el dueño. `promo` es la unica via que se
  -- puede apagar y la unica que puede salir sin urgencia.
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_notifications'::regclass and conname = 'user_notifications_category_check'
  ) then
    alter table public.user_notifications
      add constraint user_notifications_category_check
      check (category in ('account', 'support', 'contact', 'promo'));
  end if;

  -- Mezclar campanas con transaccional es lo unico de este sistema que despues no
  -- se arregla facil: un pico de mails masivos quema la reputacion del envio y los
  -- mails de habilitacion de cuenta empiezan a caer en spam. Van por vias
  -- distintas aunque compartan el mismo buzon y los mismos canales.
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_notifications'::regclass and conname = 'user_notifications_lane_check'
  ) then
    alter table public.user_notifications
      add constraint user_notifications_lane_check
      check (lane in ('transactional', 'marketing'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_notifications'::regclass and conname = 'user_notifications_push_status_check'
  ) then
    alter table public.user_notifications
      add constraint user_notifications_push_status_check
      check (push_status is null or push_status in ('pending', 'delivered', 'no_device', 'failed', 'skipped', 'invalid'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_notifications'::regclass and conname = 'user_notifications_email_status_check'
  ) then
    alter table public.user_notifications
      add constraint user_notifications_email_status_check
      check (email_status is null or email_status in ('pending', 'sent', 'failed', 'skipped', 'no_address'));
  end if;
end $$;

-- Idempotencia: un reintento no puede mandar el aviso dos veces. Dos
-- notificaciones iguales en el telefono es lo que hace que la gente desactive los
-- avisos, y es la forma mas comun de romper una campana.
--
-- Indice unico comun y NO parcial, a proposito: en Postgres los NULL son
-- distintos entre si, asi que un aviso sin clave se puede repetir (hace falta)
-- mientras las claves repetidas quedan bloqueadas. Con un indice parcial, el
-- `on conflict (dedupe_key)` que usa el servidor no puede inferir el indice y la
-- insercion falla en vez de ignorarse.
create unique index if not exists user_notifications_dedupe_key_idx
  on public.user_notifications (dedupe_key);

-- Lo que el despachador va a buscar. Parciales: la tabla crece, la lista de
-- pendientes no.
create index if not exists user_notifications_push_pending_idx
  on public.user_notifications (created_at)
  where processed_at is null;

create index if not exists user_notifications_email_pending_idx
  on public.user_notifications (created_at)
  where emailed_at is null and recipient_email is not null;

-- La cola de mail no puede crecer sin techo: las filas sin destinatario no se
-- reintentan nunca y no tienen que ocupar el batch.
create index if not exists user_notifications_email_ready_idx
  on public.user_notifications (email_next_attempt_at)
  where emailed_at is null and recipient_email is not null;

create index if not exists user_notifications_user_recent_idx
  on public.user_notifications (user_id, created_at desc);

-- Las filas viejas ya se marcaron como procesadas: se respeta ese estado para no
-- reenviar historia. Lo que no se puede recuperar es si llegaron, asi que quedan
-- sin `delivered_at` a proposito: no se inventa un dato que no se tiene.
update public.user_notifications
set processed_at = coalesce(processed_at, pushed_at),
    push_status = coalesce(push_status, case when pushed_at is null then null else 'pending' end)
where processed_at is null and pushed_at is not null;

-- ---------------------------------------------------------------------------
-- 2. PROFESSORS: EL ESTADO QUE FALTABA
-- ---------------------------------------------------------------------------
-- El dueño pidio "rechazar CON EL MOTIVO". Hoy el CHECK solo admite
-- pending_pro / verified / suspended / paused, asi que no habia donde guardar ni
-- el estado ni el motivo. `verification_note` ya existia y se reusa.

alter table public.professors
  add column if not exists status_reason text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid;

alter table public.professors drop constraint if exists professors_status_check;

alter table public.professors
  add constraint professors_status_check
  check (status in ('pending_pro', 'verified', 'suspended', 'paused', 'rejected'));

-- ---------------------------------------------------------------------------
-- 3. EMISION: LOS TRIGGERS QUE AVISAN
-- ---------------------------------------------------------------------------
-- Escriben en el buzon dentro de la misma transaccion. `security definer` porque
-- los ejecuta quien hace el cambio (el propio usuario al anotarse) y la politica
-- de fila del buzon solo deja insertar al admin.

/** Los admins que tienen cuenta y por lo tanto campanita. */
create or replace function app_private.fulbito_admin_user_ids()
returns setof uuid
language sql
security definer
-- `search_path` vacio y TODO calificado: en una funcion `security definer` que se
-- ejecuta con permisos elevados, un search_path heredado es la forma clasica de
-- que alguien cree un objeto con el mismo nombre en otro esquema y se ejecute su
-- codigo con permisos de mas.
set search_path = ''
stable
as $$
  select ur.user_id
  from public.user_roles ur
  where ur.role = 'admin';
$$;

/**
 * Avisa al admin que hay una ficha esperando verificacion.
 *
 * Va dirigido a cada admin por `user_id` (para que le suene la campanita y el
 * push) y ademas a la casilla de administracion por `recipient_email`, para que
 * tambien quede el mail aunque el admin no tenga la app abierta.
 */
create or replace function app_private.notify_professor_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid;
  admin_mailbox constant text := 'fulbitoarena@gmail.com';
  etiqueta constant text := case new.kind
    when 'club' then 'un club'
    when 'escuela' then 'una escuela'
    when 'federacion' then 'una federacion'
    else 'un profe'
  end;
begin
  for admin_id in select * from app_private.fulbito_admin_user_ids() loop
    insert into public.user_notifications (
      user_id, recipient_email, recipient_kind, title, body, notification_type,
      category, lane, priority, action_url, metadata, dedupe_key
    )
    values (
      admin_id,
      admin_mailbox,
      'user',
      'Nueva ficha para verificar',
      format('Se anoto %s: %s (%s). Entra a revisarla.', etiqueta, new.name, coalesce(nullif(new.neighborhood, ''), 'sin barrio')),
      'admin_professor_pending',
      'account',
      'transactional',
      'high',
      '/admin/profesores',
      jsonb_build_object('professor_id', new.id, 'kind', new.kind, 'owner_id', new.owner_id),
      'professor-created:' || new.id::text || ':' || admin_id::text
    )
    on conflict (dedupe_key) do nothing;
  end loop;

  -- El caso "contacto" y este comparten la necesidad de un aviso por mail que no
  -- depende de que el destinatario tenga cuenta.
  return new;
end $$;

/**
 * Avisa al dueño de la ficha cuando el admin resuelve: aprobado, rechazado (con
 * el motivo), suspendido o pausado.
 *
 * No lista los estados a mano para decidir SI avisar: compara `old` contra `new`.
 * Si mañana se agrega un estado nuevo, ya avisa sin tocar este archivo.
 */
create or replace function app_private.notify_professor_status_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  titulo text;
  cuerpo text;
  prioridad text := 'normal';
  tipo text;
  destino text := case new.kind
    when 'club' then 'Tu club'
    when 'escuela' then 'Tu escuela'
    when 'federacion' then 'Tu federacion'
    else 'Tu perfil'
  end;
  motivo constant text := nullif(trim(coalesce(new.status_reason, '')), '');
begin
  if new.owner_id is null then
    return new;
  end if;

  case new.status
    when 'verified' then
      titulo := destino || ' ya esta publicado';
      cuerpo := format('%s quedo verificada. Ya aparece en la busqueda y en el mapa de Fulbito.', new.name);
      prioridad := 'high';
      tipo := 'professor_verified';
    when 'rejected' then
      titulo := destino || ' no fue aprobado';
      -- El pedido del dueño: el rechazo llega CON EL MOTIVO, no un texto generico.
      cuerpo := case
        when motivo is null then format('%s no paso la verificacion. Escribinos y lo revisamos de nuevo.', new.name)
        else format('%s no paso la verificacion. Motivo: %s', new.name, motivo)
      end;
      prioridad := 'high';
      tipo := 'professor_rejected';
    when 'suspended' then
      titulo := destino || ' quedo suspendido';
      cuerpo := case
        when motivo is null then format('%s quedo suspendida por el equipo de Fulbito.', new.name)
        else format('%s quedo suspendida. Motivo: %s', new.name, motivo)
      end;
      prioridad := 'high';
      tipo := 'professor_suspended';
    when 'paused' then
      titulo := destino || ' quedo en pausa';
      cuerpo := format('%s quedo en pausa y no se muestra en la busqueda. Podes reactivarla cuando quieras.', new.name);
      tipo := 'professor_paused';
    when 'pending_pro' then
      titulo := destino || ' volvio a revision';
      cuerpo := format('%s quedo otra vez en revision. Te avisamos apenas la resolvamos.', new.name);
      tipo := 'professor_pending';
    else
      -- Estado nuevo que no conociamos: se avisa igual, con el nombre tecnico.
      -- Es preferible un aviso con el nombre crudo a un silencio.
      titulo := destino || ' cambio de estado';
      cuerpo := format('%s paso al estado "%s".', new.name, new.status);
      tipo := 'professor_status_changed';
  end case;

  insert into public.user_notifications (
    user_id, recipient_kind, title, body, notification_type,
    category, lane, priority, action_url, metadata, dedupe_key
  )
  values (
    new.owner_id,
    'user',
    titulo,
    cuerpo,
    tipo,
    'account',
    'transactional',
    prioridad,
    '/app?tab=professors',
    jsonb_build_object('professor_id', new.id, 'status', new.status, 'reason', motivo),
    'professor-status:' || new.id::text || ':' || new.status
  )
  on conflict (dedupe_key) do nothing;

  return new;
end $$;

drop trigger if exists professors_notify_created on public.professors;
create trigger professors_notify_created
  after insert on public.professors
  for each row execute function app_private.notify_professor_created();

drop trigger if exists professors_notify_status_changed on public.professors;
create trigger professors_notify_status_changed
  after update on public.professors
  for each row
  when (old.status is distinct from new.status)
  execute function app_private.notify_professor_status_changed();

-- Los dos triggers que ya existian son BEFORE UPDATE (`professors_touch_updated_at`
-- y `professors_protect_internal_fields`): estos son AFTER y no se pisan con ellos.
-- `protect_professor_internal_fields` no deja que el cliente escriba campos
-- internos, y estos no escriben en `professors`.

-- ---------------------------------------------------------------------------
-- 4. PREFERENCIAS
-- ---------------------------------------------------------------------------
-- Transaccional no se puede apagar: seria no enterarse de que le aprobaron la
-- cuenta. Campanas si, y por defecto apagadas.

create table if not exists public.notification_preferences (
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('account', 'support', 'contact', 'promo')),
  in_app boolean not null default true,
  push boolean not null default true,
  email boolean not null default true,
  quiet_hours_start smallint check (quiet_hours_start between 0 and 23),
  quiet_hours_end smallint check (quiet_hours_end between 0 and 23),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, category)
);

alter table public.notification_preferences enable row level security;

drop policy if exists "users manage own notification preferences" on public.notification_preferences;
create policy "users manage own notification preferences"
  on public.notification_preferences
  for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

/**
 * Valor por defecto cuando la persona nunca eligio nada.
 * Campanas apagadas: el silencio no se pide dos veces, la promocion si.
 */
create or replace function app_private.notification_allowed(
  target_user uuid,
  target_category text,
  target_channel text
)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select case
    when target_category = 'promo' then coalesce(
      (select case target_channel
        when 'in_app' then p.in_app
        when 'push' then p.push
        when 'email' then p.email
        else false
      end
      from public.notification_preferences p
      where p.user_id = target_user and p.category = 'promo'),
      false)
    else coalesce(
      (select case target_channel
        when 'in_app' then p.in_app
        when 'push' then p.push
        when 'email' then p.email
        else true
      end
      from public.notification_preferences p
      where p.user_id = target_user and p.category = target_category),
      true)
  end;
$$;

-- ---------------------------------------------------------------------------
-- 5. REALTIME
-- ---------------------------------------------------------------------------
-- Falla en silencio: si la tabla no esta publicada, `postgres_changes` no emite
-- nada y no da ningun error, asi que la campanita nunca suena y parece un
-- problema de codigo. Idempotente, igual que la migracion de junio.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_notifications'
     ) then
    alter publication supabase_realtime add table public.user_notifications;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 6. EL DISPARADOR DEL REPARTO
-- ---------------------------------------------------------------------------
-- El webhook que despierta al despachador apuntaba a `fulbito-pwa.vercel.app`, el
-- dominio viejo, y tenia el secreto escrito dentro de la definicion del trigger.
-- Eso significa: si algun dia se retira ese alias, el push se rompe en silencio; y
-- el secreto vive en el historial de migraciones.
--
-- Ahora: el secreto se guarda en Vault (no se versiona) y la direccion sale de una
-- variable. El valor del secreto se migra solo, leyendo el trigger viejo, asi que
-- no hay que pegarlo a mano en ningun lado.

do $$
declare
  secreto_viejo text;
  sitio text;
begin
  -- Lee el secreto que ya estaba en uso, para no cortar el envio al cambiar.
  select (regexp_match(pg_get_triggerdef(t.oid), '"x-fulbito-push-secret":\s*"([^"]+)"'))[1]
  into secreto_viejo
  from pg_trigger t
  where t.tgrelid = 'public.user_notifications'::regclass
    and t.tgname = 'fulbito_push_on_notification'
    and not t.tgisinternal;

  if secreto_viejo is not null then
    if exists (select 1 from vault.secrets where name = 'fulbito_push_webhook_secret') then
      perform vault.update_secret(
        (select id from vault.secrets where name = 'fulbito_push_webhook_secret'),
        secreto_viejo
      );
    else
      perform vault.create_secret(secreto_viejo, 'fulbito_push_webhook_secret', 'Secreto que manda el webhook de avisos al despachador.');
    end if;
  end if;

  if not exists (select 1 from vault.secrets where name = 'fulbito_site_url') then
    perform vault.create_secret('https://fulbitoarena.com.ar', 'fulbito_site_url', 'Dominio canonico de Fulbito Arena.');
  end if;

  select decrypted_secret into sitio from vault.decrypted_secrets where name = 'fulbito_site_url' limit 1;
end $$;

/**
 * Despierta al despachador apenas se encola un aviso.
 *
 * Se usa `net.http_post` en vez de `supabase_functions.http_request` para poder
 * leer el secreto de Vault y la direccion del sitio desde una variable: asi el
 * secreto no queda escrito en el esquema y cambiar de dominio no es editar un
 * trigger a mano.
 *
 * El envio por cron queda como red de seguridad: si esto falla, el aviso sale en
 * la proxima corrida igual.
 */
create or replace function app_private.fulbito_dispatch_webhook()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  secreto text;
  sitio text;
begin
  select decrypted_secret into secreto from vault.decrypted_secrets where name = 'fulbito_push_webhook_secret' limit 1;
  select decrypted_secret into sitio from vault.decrypted_secrets where name = 'fulbito_site_url' limit 1;

  perform net.http_post(
    url := coalesce(sitio, 'https://fulbitoarena.com.ar') || '/api/notifications/dispatch',
    headers := jsonb_build_object(
      'Content-type', 'application/json',
      'x-fulbito-push-secret', coalesce(secreto, '')
    ),
    body := jsonb_build_object(
      'type', 'INSERT',
      'table', 'user_notifications',
      'record', to_jsonb(new)
    ),
    timeout_milliseconds := 5000
  );

  return new;
end $$;

drop trigger if exists fulbito_push_on_notification on public.user_notifications;
create trigger fulbito_push_on_notification
  after insert on public.user_notifications
  for each row execute function app_private.fulbito_dispatch_webhook();

commit;
