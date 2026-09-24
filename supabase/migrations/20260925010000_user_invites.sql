-- Invitaciones dirigidas entre personas: la arista que le falta al grafo social.
--
-- QUE YA EXISTIA (y no se toca)
-- `invite_links` + `invite_acceptances` (migracion 20260618201900) resuelven el link
-- ABIERTO y reenviable: un codigo con `max_uses` que cualquiera puede usar. Sirve
-- para llenar un torneo, no para invitar a alguien.
--
-- QUE FALTA Y POR QUE NO ALCANZA CON EL LINK
-- "Un usuario puede invitar a otro y al otro le tiene que llegar el aviso" necesita
-- saber A QUIEN avisarle. Un link reenviable no tiene destinatario: no hay a quien
-- notificar, y `invite_acceptances` recien se entera cuando alguien lo usa (si lo
-- usa). Sin destinatario no hay aviso, y sin aviso la invitacion no existe para la
-- otra persona.
--
-- LA DECISION
-- Se agrega `user_invites`: invitacion DIRIGIDA (una persona → una persona), con
-- estado y respuesta. Convive con `invite_links` en vez de reemplazarlo, porque son
-- dos cosas distintas: el link es un codigo de muchos usos, la invitacion dirigida
-- tiene un destinatario, un estado y una respuesta.
--
-- LAS TRES REGLAS QUE HACEN QUE ESTO NO SEA UN SPAMMER
-- 1. El email se resuelve a una cuenta DENTRO de la base y nunca sale de ahi: la app
--    no puede preguntar "¿este email tiene cuenta?" (seria un oraculo para averiguar
--    quien esta registrado).
-- 2. Hay tope por dia y no se puede repetir una invitacion pendiente a la misma
--    persona: el camino obvio para convertir el sistema en un cañon de mails.
-- 3. La invitacion vence. Nada queda vivo para siempre.

begin;

-- ---------------------------------------------------------------------------
-- 1. LA CATEGORIA SOCIAL
-- ---------------------------------------------------------------------------
-- Una invitacion de un amigo no es una campana (nadie la pidio a un tercero) ni una
-- novedad de producto: es un aviso personal y esperado. Va por la via transaccional,
-- y como categoria propia para que alguien pueda silenciar "invitaciones de equipo"
-- sin silenciar "me aprobaron la cuenta".

alter table public.user_notifications drop constraint if exists user_notifications_category_check;
alter table public.user_notifications
  add constraint user_notifications_category_check
  check (category in ('account', 'support', 'contact', 'promo', 'social'));

alter table public.notification_preferences drop constraint if exists notification_preferences_category_check;
alter table public.notification_preferences
  add constraint notification_preferences_category_check
  check (category in ('account', 'support', 'contact', 'promo', 'social'));

-- ---------------------------------------------------------------------------
-- 2. RESOLVER UN EMAIL A UNA CUENTA (sin exponerlo)
-- ---------------------------------------------------------------------------
-- `profiles` no tiene email (a proposito), y `auth.users` no es consultable desde el
-- cliente. Esta funcion es la unica puerta, vive en un esquema privado y NO se le
-- da permiso a nadie: la usan las funciones de mas abajo, que son las que exponen
-- una accion y no un dato.

create or replace function app_private.resolve_user_by_email(target_email text)
returns uuid
language sql
security definer
set search_path = ''
stable
as $$
  select u.id
  from auth.users u
  where lower(u.email) = lower(trim(target_email))
  limit 1;
$$;

-- Por defecto toda funcion nueva queda ejecutable por `public`. Sin esto, cualquiera
-- con la clave anon podria averiguar si un email esta registrado.
revoke all on function app_private.resolve_user_by_email(text) from public, anon, authenticated;

/** Codigo de invitacion: corto, aleatorio y sin caracteres que se confundan al dictarlo. */
create or replace function app_private.generate_invite_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
$$;

-- ---------------------------------------------------------------------------
-- 3. LA TABLA
-- ---------------------------------------------------------------------------

create table if not exists public.user_invites (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  inviter_id uuid not null references public.profiles(id) on delete cascade,
  /** Cuenta del invitado. Nulo si todavia no tiene cuenta. */
  invitee_id uuid references public.profiles(id) on delete set null,
  /** Casilla del invitado. Es el unico destinatario posible si no tiene cuenta. */
  invitee_email text,
  /** Como la ve el invitador en su lista. No tiene que ser el email. */
  invitee_label text,
  kind text not null,
  team_id uuid references public.teams(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete cascade,
  message text,
  status text not null default 'pending',
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '14 days'),
  constraint user_invites_kind_check check (kind in ('friend', 'team_player', 'team_staff', 'tournament_team')),
  constraint user_invites_status_check check (status in ('pending', 'accepted', 'declined', 'expired', 'revoked')),
  -- Una invitacion sin destinatario no se puede entregar: ni por campanita ni por mail.
  constraint user_invites_target_check check (invitee_id is not null or invitee_email is not null),
  constraint user_invites_not_self_check check (invitee_id is null or invitee_id <> inviter_id)
);

create index if not exists user_invites_inviter_idx
  on public.user_invites (inviter_id, created_at desc);

create index if not exists user_invites_invitee_idx
  on public.user_invites (invitee_id, status, created_at desc)
  where invitee_id is not null;

-- La cola de "invitaciones que esperan a que la persona cree la cuenta". Cuando se
-- registra, esta es la fila que hay que encontrar.
create index if not exists user_invites_email_pending_idx
  on public.user_invites (lower(invitee_email))
  where status = 'pending' and invitee_id is null;

alter table public.user_invites enable row level security;

-- Se lee lo propio: lo que yo invite y lo que me invitaron. No hay politica de
-- insert ni de update a proposito: se crea y se responde por las funciones de mas
-- abajo, que validan topes y no dejan elegir estados a mano.
drop policy if exists "inviters and invitees read their own invites" on public.user_invites;
create policy "inviters and invitees read their own invites"
  on public.user_invites
  for select
  to authenticated
  using (
    inviter_id = auth.uid()
    or invitee_id = auth.uid()
    or app_private.has_role('admin')
  );

-- ---------------------------------------------------------------------------
-- 4. CREAR UNA INVITACION
-- ---------------------------------------------------------------------------
-- Toma el invitador de la sesion, nunca del cuerpo del pedido: si lo tomara del
-- cliente, cualquiera podria invitar en nombre de otro.

create or replace function public.create_user_invite(
  invitee_email text,
  invite_kind text,
  invite_team_id uuid default null,
  invite_tournament_id uuid default null,
  invite_message text default null
)
returns table (invite_id uuid, invite_code text, invite_status text, has_account boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  clean_email text := lower(trim(coalesce(invitee_email, '')));
  destino uuid;
  creadas_hoy integer;
  pendientes integer;
  nueva public.user_invites;
begin
  if actor is null then
    raise exception 'Entra con tu cuenta para invitar.' using errcode = '28000';
  end if;

  if clean_email = '' or clean_email !~ '^[^@[:space:]]+@[^@.[:space:]]+[.][^@.[:space:]]+$' then
    raise exception 'La casilla no tiene forma de email.' using errcode = '22023';
  end if;

  if invite_kind is null or invite_kind not in ('friend', 'team_player', 'team_staff', 'tournament_team') then
    raise exception 'Tipo de invitacion desconocido.' using errcode = '22023';
  end if;

  destino := app_private.resolve_user_by_email(clean_email);

  if destino is not null and destino = actor then
    raise exception 'No te podes invitar a vos mismo.' using errcode = '22023';
  end if;

  -- Tope por dia. Sin esto, el sistema de invitaciones es un cañon de mails y la
  -- casilla de Fulbito termina marcada como spam: se pierden tambien los avisos de
  -- habilitacion de cuenta, que son los que mas importan.
  select count(*) into creadas_hoy
  from public.user_invites
  where inviter_id = actor and created_at > now() - interval '1 day';

  if creadas_hoy >= 50 then
    raise exception 'Mandaste demasiadas invitaciones hoy. Probá de nuevo mañana.' using errcode = '54000';
  end if;

  select count(*) into pendientes
  from public.user_invites
  where inviter_id = actor
    and status = 'pending'
    and expires_at > now()
    and ((destino is not null and invitee_id = destino)
      or (destino is null and lower(invitee_email) = clean_email));

  if pendientes > 0 then
    raise exception 'Ya le mandaste una invitacion a esa persona.' using errcode = '23505';
  end if;

  insert into public.user_invites (
    code, inviter_id, invitee_id, invitee_email, invitee_label, kind, team_id, tournament_id, message
  )
  values (
    app_private.generate_invite_code(),
    actor,
    destino,
    clean_email,
    left(split_part(clean_email, '@', 1), 40),
    invite_kind,
    invite_team_id,
    invite_tournament_id,
    nullif(trim(coalesce(invite_message, '')), '')
  )
  returning * into nueva;

  -- `has_account` es para que quien invita sepa si esperar una respuesta rapida. NO
  -- revela datos de la otra persona mas alla de si tiene cuenta, y esa respuesta se
  -- pide por accion (invitar), no por consulta: no sirve para averiguar quien esta
  -- registrado sin invitar a alguien.
  return query select nueva.id, nueva.code, nueva.status, (nueva.invitee_id is not null);
end $$;

revoke all on function public.create_user_invite(text, text, uuid, uuid, text) from public, anon;
grant execute on function public.create_user_invite(text, text, uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. RESPONDER UNA INVITACION
-- ---------------------------------------------------------------------------
-- El invitado responde. Se busca por codigo Y por email de la sesion: asi funciona
-- tambien el caso en el que la invitacion llego antes de que la persona se registre
-- (lo invitamos por mail, se anoto, y ahora la invitacion es suya).

create or replace function public.respond_user_invite(invite_code text, accept boolean)
returns table (invite_id uuid, invite_status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_email text;
  afectada public.user_invites;
begin
  if actor is null then
    raise exception 'Entra con tu cuenta para responder.' using errcode = '28000';
  end if;

  select lower(u.email) into actor_email from auth.users u where u.id = actor;

  -- QUIEN PUEDE RESPONDER: el dueño del codigo.
  --
  -- Fulbito entra SOLO con Google (no hay alta con email y contraseña). Eso quiere
  -- decir que quien invita escribe una direccion, y la otra persona entra con la
  -- cuenta de Google que tenga — que puede ser otra direccion distinta de la que le
  -- escribieron (la del trabajo, la vieja, la de la familia).
  --
  -- Si el email fuera la cerradura, ese caso —que es normal, no una excepcion— daria
  -- una persona con el link en la mano y sin poder aceptar: la invitacion existe, el
  -- link funciona, y no puede entrar. Por eso el CODIGO es la credencial y el email
  -- es solo la direccion a la que le avisamos.
  --
  -- El codigo tiene 12 caracteres hexadecimales (48 bits), no se adivina, y solo lo
  -- tiene quien recibio el aviso. Ademas se prioriza la coincidencia por identidad:
  -- si la invitacion ya tiene dueño, solo ese dueño la puede responder.
  update public.user_invites i
  set status = case when accept then 'accepted' else 'declined' end,
      responded_at = now(),
      updated_at = now(),
      -- Si la invitacion se creo antes de que existiera la cuenta, se ata ahora: el
      -- invitador tiene que poder ver a quien invito sin depender del email.
      invitee_id = coalesce(i.invitee_id, actor)
  where i.code = trim(invite_code)
    and i.status = 'pending'
    and i.expires_at > now()
    and (
      i.invitee_id = actor
      or i.invitee_id is null
      or lower(i.invitee_email) = actor_email
    )
  returning * into afectada;

  if afectada.id is null then
    raise exception 'La invitacion no existe, ya fue respondida o vencio.' using errcode = 'P0002';
  end if;

  return query select afectada.id, afectada.status;
end $$;

revoke all on function public.respond_user_invite(text, boolean) from public, anon;
grant execute on function public.respond_user_invite(text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. EMISION: LOS AVISOS DE LA INVITACION
-- ---------------------------------------------------------------------------
-- Los dos lados del flujo, y los dos salen de la base: si la invitacion se crea o se
-- responde desde cualquier lado (app, panel, script), el aviso sale igual.
--
-- UNA SOLA FILA POR AVISO, CON LOS DOS DESTINATARIOS
-- `user_id` habilita campanita y push; `recipient_email` habilita el mail. Si la
-- persona todavia no tiene cuenta, la fila viaja sin `user_id` y sale por mail: no
-- se pierde. Es el mismo truco que resuelve el caso "contacto".

create or replace function app_private.notify_invite_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  quien text;
  destino text;
  titulo text;
begin
  select coalesce(nullif(trim(p.display_name), ''), 'Alguien de Fulbito')
  into quien
  from public.profiles p
  where p.id = new.inviter_id;

  destino := case new.kind
    when 'team_player' then 'a sumarte a un equipo'
    when 'team_staff' then 'a sumarte al staff de un torneo'
    when 'tournament_team' then 'a anotar tu equipo en un torneo'
    else 'a Fulbito'
  end;

  titulo := quien || ' te invito ' || destino;

  insert into public.user_notifications (
    user_id, recipient_email, recipient_kind, title, body, notification_type,
    category, lane, priority, action_url, metadata, dedupe_key
  )
  values (
    new.invitee_id,
    lower(trim(new.invitee_email)),
    case when new.invitee_id is null then 'email' else 'user' end,
    titulo,
    coalesce(new.message, 'Entra y respondes en un toque. La invitacion vence el ' || to_char(new.expires_at, 'DD/MM') || '.'),
    'invite_received',
    'social',
    'transactional',
    'high',
    '/i/' || new.code,
    jsonb_build_object('invite_id', new.id, 'kind', new.kind, 'inviter_id', new.inviter_id, 'code', new.code),
    'invite-created:' || new.id::text
  )
  on conflict (dedupe_key) do nothing;

  return new;
end $$;

/**
 * La otra mitad del flujo: quien invito se entera de la respuesta.
 *
 * Sin esto la invitacion es de una sola direccion: se manda y no se sabe nunca mas
 * nada. Es justamente el hueco que este sistema viene a cerrar.
 */
create or replace function app_private.notify_invite_status_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  quien text;
  titulo text;
  cuerpo text;
  prioridad text := 'normal';
  tipo text;
  destino_url text;
begin
  -- Solo interesan las respuestas. `expired` y `revoked` no se anuncian: son
  -- administrativos y avisar de un vencimiento es ruido.
  if new.status not in ('accepted', 'declined') then
    return new;
  end if;

  quien := coalesce(
    (select nullif(trim(p.display_name), '') from public.profiles p where p.id = new.invitee_id),
    nullif(new.invitee_label, ''),
    'La persona que invitaste'
  );

  if new.status = 'accepted' then
    titulo := quien || ' acepto tu invitacion';
    cuerpo := 'Ya esta dentro. Entra a Fulbito para verlo.';
    prioridad := 'high';
    tipo := 'invite_accepted';
  else
    titulo := quien || ' no va a poder';
    cuerpo := 'No hay problema: podes invitar a otra persona cuando quieras.';
    tipo := 'invite_declined';
  end if;

  -- Los nombres de pestaña tienen que ser los REALES del shell (`league`, `squad`):
  -- `isTabId` rechaza cualquier otro valor, asi que un nombre inventado no falla, pero
  -- deja a la persona en la pantalla de inicio en vez de donde tiene que ir.
  destino_url := case new.kind
    when 'team_staff' then '/app?tab=league'
    when 'tournament_team' then '/app?tab=league'
    when 'team_player' then '/app?tab=squad'
    else '/app'
  end;

  insert into public.user_notifications (
    user_id, recipient_kind, title, body, notification_type,
    category, lane, priority, action_url, metadata, dedupe_key
  )
  values (
    new.inviter_id,
    'user',
    titulo,
    cuerpo,
    tipo,
    'social',
    'transactional',
    prioridad,
    destino_url,
    jsonb_build_object('invite_id', new.id, 'kind', new.kind, 'status', new.status, 'invitee_id', new.invitee_id),
    'invite-status:' || new.id::text || ':' || new.status
  )
  on conflict (dedupe_key) do nothing;

  return new;
end $$;

drop trigger if exists user_invites_notify_created on public.user_invites;
create trigger user_invites_notify_created
  after insert on public.user_invites
  for each row execute function app_private.notify_invite_created();

drop trigger if exists user_invites_notify_status_changed on public.user_invites;
create trigger user_invites_notify_status_changed
  after update on public.user_invites
  for each row
  when (old.status is distinct from new.status)
  execute function app_private.notify_invite_status_changed();

drop trigger if exists user_invites_touch_updated_at on public.user_invites;
create trigger user_invites_touch_updated_at
  before update on public.user_invites
  for each row execute function app_private.touch_updated_at();

commit;
