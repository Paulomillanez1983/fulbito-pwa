-- El bucle social: desde que alguien recibe una invitacion hasta que empiezan a
-- fluir los avisos entre las dos personas.
--
-- EL FLUJO REAL, Y POR QUE CAMBIA EL DISEÑO DE LA INVITACION
-- Quien invita tiene la app. Quien recibe la invitacion, casi siempre NO: no tiene la
-- app, no tiene cuenta y no tiene suscripcion de push. Entonces la invitacion NO
-- puede depender del push — no hay telefono al que mandarla. Lo unico que llega a
-- alguien que no tiene la app es el mail, con el link adentro.
--
-- Y desde que esa persona abre el link, se registra y se suma al equipo, los dos
-- lados tienen cuenta y app. Ahi si el push funciona, y los avisos empiezan a fluir
-- en las dos direcciones.
--
-- Esta migracion cierra las dos puntas de ese bucle:
--   1. Que el invitado VEA la invitacion cuando se registra (antes no la veia).
--   2. Que sumarse a un equipo avise al dueño y le de la bienvenida al que entro.

begin;

-- ---------------------------------------------------------------------------
-- 1. LA INVITACION QUE ESPERABA A QUE LA PERSONA EXISTIERA
-- ---------------------------------------------------------------------------
-- Cuando se invita por mail a alguien sin cuenta, `invitee_id` queda nulo: lo unico
-- que ata la invitacion a la persona es su email. Con la politica anterior, esa
-- persona se registraba, entraba a la app... y NO veia la invitacion que le habian
-- mandado. El unico aviso que recibia en toda la vida de la invitacion era el mail,
-- y si lo perdia, la invitacion existia pero era invisible.
--
-- `auth.jwt() ->> 'email'` es el email de la sesion: la comparacion es contra el
-- propio, asi que nadie ve invitaciones dirigidas a otra casilla.

drop policy if exists "inviters and invitees read their own invites" on public.user_invites;
create policy "inviters and invitees read their own invites"
  on public.user_invites
  for select
  to authenticated
  using (
    inviter_id = auth.uid()
    or invitee_id = auth.uid()
    or (invitee_id is null and lower(invitee_email) = lower(auth.jwt() ->> 'email'))
    or app_private.has_role('admin')
  );

-- ---------------------------------------------------------------------------
-- 2. SUMARSE A UN EQUIPO: EL PRIMER AVISO QUE FLUYE ENTRE DOS
-- ---------------------------------------------------------------------------
-- Este es el momento en el que el sistema deja de ser de una sola direccion. A partir
-- de aca las dos personas tienen cuenta y app, y el push funciona.
--
-- DOS AVISOS, NO TRES
-- Al dueño (para que sepa quien entro) y al que entro (para que tenga la confirmacion
-- de que quedo dentro). NO se avisa a todo el plantel: en un equipo de 20, cada alta
-- seria 19 avisos que nadie pidio, y asi es como la gente apaga las notificaciones.

create or replace function app_private.notify_team_member_joined()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  equipo record;
  quien text;
begin
  -- Un jugador sin cuenta (`profile_id` nulo) es una fila del plantel, no una
  -- persona: no hay a quien avisarle y no se inventa un destinatario.
  if new.profile_id is null then
    return new;
  end if;

  select t.id, t.name, t.owner_id into equipo
  from public.teams t
  where t.id = new.team_id;

  if equipo.id is null then
    return new;
  end if;

  select coalesce(nullif(trim(p.display_name), ''), 'Alguien') into quien
  from public.profiles p
  where p.id = new.profile_id;

  -- Al dueño. No se auto-avisa: si el dueño se agrega a si mismo al plantel, no hay
  -- ninguna novedad que contarle.
  if equipo.owner_id is not null and equipo.owner_id <> new.profile_id then
    insert into public.user_notifications (
      user_id, recipient_kind, title, body, notification_type,
      category, lane, priority, action_url, metadata, dedupe_key
    )
    values (
      equipo.owner_id,
      'user',
      quien || ' se sumo a ' || equipo.name,
      'Ya lo tenes en el plantel. Entra a ver la formacion.',
      'team_member_joined',
      'social',
      'transactional',
      'normal',
      '/app?tab=squad',
      jsonb_build_object('team_id', equipo.id, 'profile_id', new.profile_id),
      'team-member-joined:' || equipo.id::text || ':' || new.profile_id::text
    )
    on conflict (dedupe_key) do nothing;
  end if;

  -- Al que entro: es su primera confirmacion de que quedo dentro del equipo.
  insert into public.user_notifications (
    user_id, recipient_kind, title, body, notification_type,
    category, lane, priority, action_url, metadata, dedupe_key
  )
  values (
    new.profile_id,
    'user',
    'Ya estas en ' || equipo.name,
    'Te sumaron al plantel. Carga tu foto y tu numero cuando entres.',
    'team_joined',
    'social',
    'transactional',
    'normal',
    '/app?tab=squad',
    jsonb_build_object('team_id', equipo.id),
    'team-joined:' || equipo.id::text || ':' || new.profile_id::text
  )
  on conflict (dedupe_key) do nothing;

  return new;
end $$;

drop trigger if exists team_members_notify_joined on public.team_members;
create trigger team_members_notify_joined
  after insert on public.team_members
  for each row execute function app_private.notify_team_member_joined();

-- ---------------------------------------------------------------------------
-- 3. CUANDO LA INVITACION ES DE PLANTEL, SUMAR ES EL SIGUIENTE PASO
-- ---------------------------------------------------------------------------
-- Aceptar una invitacion de tipo `team_player` hoy registra la aceptacion
-- (`invite_acceptances`) pero NO mete a la persona en el plantel: eso lo hace la
-- pantalla. Se deja como esta a proposito — el alta del jugador tiene datos propios
-- (posicion, numero, alias) que la invitacion no trae — pero queda anotado aca porque
-- es el unico punto donde el bucle puede quedar cortado: si la pantalla no inserta en
-- `team_members`, no hay aviso al dueño, y el dueño cree que invito al pedo.

commit;
