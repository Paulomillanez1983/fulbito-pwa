-- Bloque 1: los seis lugares donde el estado de un dato cambia y su dueño no se entera.
--
-- EL PATRON QUE ESTA MIGRACION CIERRA
-- Cuando alguien cambia el estado de un dato cuyo dueño es OTRA persona, nadie avisa.
-- Ya se cerro para las fichas de profes/clubes/escuelas (20260925000000). Falta lo
-- mismo en los otros seis casos, que son siempre la misma forma:
--
--   cancha:     el admin la aprueba  -> el dueño no se entera
--   tienda:     el admin la activa   -> el vendedor no se entera
--   torneo:     alguien inscribe un equipo -> el organizador no se entera
--   resultado:  alguien carga el resultado -> el organizador no se entera
--   resultado:  se resuelve -> el que lo cargo no se entera
--   sancion:    le ponen una fecha al jugador -> el jugador no se entera
--   amistoso:   le aceptan el partido -> el local no se entera
--
-- No es un bug: es una funcionalidad que nunca se escribio. Y el olvido no se detecta,
-- porque no falla nada: la persona simplemente nunca se entera.
--
-- POR QUE EN LA BASE Y NO EN EL CODIGO
-- Cada uno de estos cambios se puede hacer desde mas de un lugar (panel, accion,
-- script, importacion). Si el aviso vive en la pantalla, la proxima pantalla se olvida.
-- El trigger sale sin importar por donde entro el cambio.
--
-- UN ESTADO DESCONOCIDO TAMBIEN AVISA
-- Cada aviso de estado usa `case` sobre el valor nuevo con una rama final generica. Si
-- mañana se agrega un estado, el aviso sale igual (con el nombre tecnico) en vez de no
-- salir. Es preferible un aviso con el nombre crudo a un silencio.

begin;

-- ---------------------------------------------------------------------------
-- EL ESCRITOR UNICO DEL BUZON
-- ---------------------------------------------------------------------------
-- Un aviso es UNA fila con dos destinatarios posibles: `user_id` habilita campanita y
-- push, `recipient_email` habilita el mail. Tenerlo en un solo lugar evita el error
-- clasico de escribir dos filas ("una para la app, una para el mail"), que manda dos
-- avisos y duplica el dedupe.
--
-- Las migraciones de fichas e invitaciones escriben el insert a mano: son anteriores a
-- esta funcion. De aca en adelante, todo lo nuevo pasa por aca.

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
  target_dedupe_key text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_email text := nullif(lower(trim(coalesce(target_email, ''))), '');
begin
  -- Sin destinatario no hay aviso: no se inventa uno.
  if target_user is null and clean_email is null then
    return;
  end if;

  insert into public.user_notifications (
    user_id, recipient_email, recipient_kind, title, body, notification_type,
    category, lane, priority, action_url, metadata, dedupe_key
  )
  values (
    target_user,
    clean_email,
    case when target_user is null then 'email' else 'user' end,
    target_title,
    target_body,
    target_type,
    target_category,
    -- La via sale de la categoria, nunca se elige a mano.
    case when target_category = 'promo' then 'marketing' else 'transactional' end,
    coalesce(target_priority, 'normal'),
    nullif(trim(coalesce(target_action_url, '')), ''),
    coalesce(target_metadata, '{}'::jsonb),
    nullif(lower(trim(coalesce(target_dedupe_key, ''))), '')
  )
  on conflict (dedupe_key) do nothing;
end $$;

-- ---------------------------------------------------------------------------
-- 1. CANCHAS
-- ---------------------------------------------------------------------------
-- El dueño de una cancha carga los datos, espera, y hasta hoy no se enteraba de nada:
-- ni que quedo publicada, ni que le faltaba algo, ni que la pausaron. Es el hueco mas
-- caro despues de las fichas, porque el que espera es alguien que ya invirtio.

create or replace function app_private.notify_venue_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid;
begin
  -- Solo importa si hay alguien esperando del otro lado. Una cancha del seed, sin
  -- dueño, no tiene a quien avisarle.
  if new.owner_id is null then
    return new;
  end if;

  for admin_id in select * from app_private.fulbito_admin_user_ids() loop
    -- El admin que carga una cancha no necesita que le avisen de su propia carga.
    if admin_id <> new.owner_id then
      perform app_private.encolar_aviso(
        admin_id,
        'fulbitoarena@gmail.com',
        'Cancha nueva para verificar',
        format('%s (%s) espera verificacion para aparecer en el mapa.', new.name, coalesce(nullif(new.neighborhood, ''), 'sin barrio')),
        'admin_venue_pending',
        'account',
        'high',
        '/admin/canchas',
        jsonb_build_object('venue_id', new.id, 'owner_id', new.owner_id),
        'venue-created:' || new.id::text || ':' || admin_id::text
      );
    end if;
  end loop;

  return new;
end $$;

create or replace function app_private.notify_venue_status_changed()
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
  motivo constant text := nullif(trim(coalesce(new.verification_note, '')), '');
begin
  if new.owner_id is null then
    return new;
  end if;

  case new.status
    when 'verified' then
      titulo := 'Tu cancha quedo verificada';
      cuerpo := format('%s ya figura como cancha verificada en Fulbito.', new.name);
      prioridad := 'high';
      tipo := 'venue_verified';
    when 'listed' then
      titulo := 'Tu cancha ya aparece en el mapa';
      cuerpo := format('%s esta publicada. Los equipos del barrio ya la pueden encontrar.', new.name);
      prioridad := 'high';
      tipo := 'venue_listed';
    when 'pending_pro' then
      titulo := 'Tu cancha quedo en revision';
      cuerpo := case
        when motivo is null then format('Estamos revisando %s. Te avisamos apenas quede lista.', new.name)
        else format('Estamos revisando %s. %s', new.name, motivo)
      end;
      tipo := 'venue_pending';
    when 'paused' then
      titulo := 'Tu cancha quedo pausada';
      cuerpo := case
        when motivo is null then format('%s no se muestra en el mapa mientras este pausada.', new.name)
        else format('%s no se muestra en el mapa. Motivo: %s', new.name, motivo)
      end;
      prioridad := 'high';
      tipo := 'venue_paused';
    when 'rejected' then
      titulo := 'Tu cancha no fue aprobada';
      cuerpo := case
        when motivo is null then format('%s no paso la verificacion. Escribinos y lo revisamos de nuevo.', new.name)
        else format('%s no paso la verificacion. Motivo: %s', new.name, motivo)
      end;
      prioridad := 'high';
      tipo := 'venue_rejected';
    else
      titulo := 'Tu cancha cambio de estado';
      cuerpo := format('%s paso al estado "%s".', new.name, new.status);
      tipo := 'venue_status_changed';
  end case;

  perform app_private.encolar_aviso(
    new.owner_id, null, titulo, cuerpo, tipo, 'account', prioridad,     '/app?tab=venues',
    jsonb_build_object('venue_id', new.id, 'status', new.status, 'reason', motivo),
    'venue-status:' || new.id::text || ':' || new.status
  );

  return new;
end $$;

drop trigger if exists venues_notify_created on public.venues;
create trigger venues_notify_created
  after insert on public.venues
  for each row execute function app_private.notify_venue_created();

drop trigger if exists venues_notify_status_changed on public.venues;
create trigger venues_notify_status_changed
  after update on public.venues
  for each row
  when (old.status is distinct from new.status)
  execute function app_private.notify_venue_status_changed();

-- ---------------------------------------------------------------------------
-- 2. TIENDAS
-- ---------------------------------------------------------------------------
-- Misma forma que las canchas. El vendedor publica una oferta y el estado de la tienda
-- decide si la oferta se ve: sin aviso, el vendedor cree que su oferta esta al aire y
-- no lo esta.

create or replace function app_private.notify_store_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid;
begin
  if new.owner_id is null then
    return new;
  end if;

  for admin_id in select * from app_private.fulbito_admin_user_ids() loop
    if admin_id <> new.owner_id then
      perform app_private.encolar_aviso(
        admin_id,
        'fulbitoarena@gmail.com',
        'Tienda nueva para revisar',
        format('%s (%s) quiere publicar ofertas en Fulbito.', new.name, coalesce(nullif(new.neighborhood, ''), 'sin barrio')),
        'admin_store_pending',
        'account',
        'high',
        '/admin/tiendas',
        jsonb_build_object('store_id', new.id, 'owner_id', new.owner_id),
        'store-created:' || new.id::text || ':' || admin_id::text
      );
    end if;
  end loop;

  return new;
end $$;

create or replace function app_private.notify_store_status_changed()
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
  motivo constant text := nullif(trim(coalesce(new.verification_note, '')), '');
begin
  if new.owner_id is null then
    return new;
  end if;

  case new.status
    when 'active' then
      titulo := 'Tu tienda ya esta activa';
      cuerpo := case
        -- Sin esto, quien publica una oferta no sabe que tiene que aceptar las
        -- condiciones: y una oferta publicada OBLIGA a quien la emite (Ley 24.240).
        when new.terms_accepted_at is null then format('%s quedo activa. Falta que aceptes las condiciones para publicar ofertas.', new.name)
        else format('%s esta activa y tus ofertas se pueden ver.', new.name)
      end;
      prioridad := 'high';
      tipo := 'store_active';
    when 'suspended' then
      titulo := 'Tu tienda quedo suspendida';
      cuerpo := case
        when motivo is null then format('%s no muestra sus ofertas mientras este suspendida.', new.name)
        else format('%s no muestra sus ofertas. Motivo: %s', new.name, motivo)
      end;
      prioridad := 'high';
      tipo := 'store_suspended';
    when 'pending' then
      titulo := 'Tu tienda quedo en revision';
      cuerpo := format('Estamos revisando %s. Te avisamos apenas este lista.', new.name);
      tipo := 'store_pending';
    else
      titulo := 'Tu tienda cambio de estado';
      cuerpo := format('%s paso al estado "%s".', new.name, new.status);
      tipo := 'store_status_changed';
  end case;

  perform app_private.encolar_aviso(
    new.owner_id, null, titulo, cuerpo, tipo, 'account', prioridad,     '/app?tab=stores',
    jsonb_build_object('store_id', new.id, 'status', new.status, 'reason', motivo),
    'store-status:' || new.id::text || ':' || new.status
  );

  return new;
end $$;

drop trigger if exists stores_notify_created on public.stores;
create trigger stores_notify_created
  after insert on public.stores
  for each row execute function app_private.notify_store_created();

drop trigger if exists stores_notify_status_changed on public.stores;
create trigger stores_notify_status_changed
  after update on public.stores
  for each row
  when (old.status is distinct from new.status)
  execute function app_private.notify_store_status_changed();

-- ---------------------------------------------------------------------------
-- 3. TORNEO: SE INSCRIBE UN EQUIPO
-- ---------------------------------------------------------------------------
-- El organizador abre la inscripcion y espera. Hasta hoy se enteraba solo si entraba a
-- mirar la lista.

create or replace function app_private.notify_tournament_team_registered()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  torneo record;
  equipo text;
begin
  select t.name, t.organizer_id, t.slug into torneo
  from public.tournaments t
  where t.id = new.tournament_id;

  if torneo.organizer_id is null then
    return new;
  end if;

  select t.name into equipo from public.teams t where t.id = new.team_id;

  -- El organizador que inscribe su propio equipo no necesita el aviso.
  if torneo.organizer_id = (select tm.owner_id from public.teams tm where tm.id = new.team_id) then
    return new;
  end if;

  perform app_private.encolar_aviso(
    torneo.organizer_id,
    null,
    'Se inscribio un equipo',
    format('%s se anoto en %s.', coalesce(equipo, 'Un equipo'), torneo.name),
    'tournament_team_registered',
    'account',
    'high',
    '/app?tab=league',
    jsonb_build_object('tournament_id', new.tournament_id, 'team_id', new.team_id, 'status', new.status),
    'tournament-team:' || new.tournament_id::text || ':' || new.team_id::text
  );

  return new;
end $$;

drop trigger if exists tournament_teams_notify_registered on public.tournament_teams;
create trigger tournament_teams_notify_registered
  after insert on public.tournament_teams
  for each row execute function app_private.notify_tournament_team_registered();

-- ---------------------------------------------------------------------------
-- 4. TORNEO: EL RESULTADO Y SU RESOLUCION
-- ---------------------------------------------------------------------------
-- Dos lados del mismo tramite. El resultado cargado frena la tabla de posiciones
-- hasta que alguien lo revise: es urgente y va con prioridad alta, porque mientras
-- tanto el torneo queda a medias para todos.

create or replace function app_private.notify_result_submitted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  partido record;
  quien text;
begin
  select m.tournament_id, t.organizer_id, t.name as tournament_name,
         ht.name as home_name, at.name as away_name
  into partido
  from public.matches m
  join public.tournaments t on t.id = m.tournament_id
  left join public.teams ht on ht.id = m.home_team_id
  left join public.teams at on at.id = m.away_team_id
  where m.id = new.match_id;

  if partido.organizer_id is null then
    return new;
  end if;

  -- El organizador que carga el resultado no necesita que le avisen de su propia carga.
  if partido.organizer_id = new.submitted_by then
    return new;
  end if;

  select coalesce(nullif(trim(p.display_name), ''), 'Alguien') into quien
  from public.profiles p
  where p.id = new.submitted_by;

  perform app_private.encolar_aviso(
    partido.organizer_id,
    null,
    'Resultado para revisar',
    format('%s cargo %s %s-%s %s en %s.', quien, coalesce(partido.home_name, 'Local'), new.home_score, new.away_score, coalesce(partido.away_name, 'Visitante'), partido.tournament_name),
    'result_submitted',
    'account',
    'high',
    '/app?tab=league',
    jsonb_build_object('match_id', new.match_id, 'submission_id', new.id, 'tournament_id', partido.tournament_id),
    'result-submitted:' || new.id::text
  );

  return new;
end $$;

create or replace function app_private.notify_result_reviewed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  partido record;
  titulo text;
  cuerpo text;
  motivo constant text := nullif(trim(coalesce(new.note, '')), '');
begin
  -- Solo se avisa de una resolucion. `pending` es el estado inicial y no es novedad.
  if new.status = 'pending' or new.submitted_by is null then
    return new;
  end if;

  select m.tournament_id, t.name as tournament_name,
         ht.name as home_name, at.name as away_name
  into partido
  from public.matches m
  join public.tournaments t on t.id = m.tournament_id
  left join public.teams ht on ht.id = m.home_team_id
  left join public.teams at on at.id = m.away_team_id
  where m.id = new.match_id;

  if new.status = 'accepted' then
    titulo := 'Cargaste bien el resultado';
    cuerpo := format('%s %s-%s %s ya esta en la tabla de %s.', coalesce(partido.home_name, 'Local'), new.home_score, new.away_score, coalesce(partido.away_name, 'Visitante'), coalesce(partido.tournament_name, 'el torneo'));
  else
    titulo := 'Tu resultado no quedo';
    -- Con el motivo, no un texto generico: quien lo cargo tiene que poder corregirlo.
    cuerpo := case
      when motivo is null then format('El resultado de %s no paso la revision. Volve a cargarlo.', coalesce(partido.tournament_name, 'el torneo'))
      else format('El resultado de %s no paso la revision. Motivo: %s', coalesce(partido.tournament_name, 'el torneo'), motivo)
    end;
  end if;

  perform app_private.encolar_aviso(
    new.submitted_by,
    null,
    titulo,
    cuerpo,
    case when new.status = 'accepted' then 'result_accepted' else 'result_rejected' end,
    'account',
    'high',
    '/app?tab=league',
    jsonb_build_object('match_id', new.match_id, 'submission_id', new.id, 'status', new.status, 'reason', motivo),
    'result-review:' || new.id::text || ':' || new.status
  );

  return new;
end $$;

drop trigger if exists match_result_submissions_notify_created on public.match_result_submissions;
create trigger match_result_submissions_notify_created
  after insert on public.match_result_submissions
  for each row execute function app_private.notify_result_submitted();

drop trigger if exists match_result_submissions_notify_reviewed on public.match_result_submissions;
create trigger match_result_submissions_notify_reviewed
  after update on public.match_result_submissions
  for each row
  when (old.status is distinct from new.status)
  execute function app_private.notify_result_reviewed();

-- ---------------------------------------------------------------------------
-- 5. SANCION A UN JUGADOR
-- ---------------------------------------------------------------------------
-- Una fecha de suspension es una regla, no una novedad: le impide jugar. Es el aviso
-- mas importante de esta migracion y el que mas incomoda si no llega.
--
-- OJO CON EL DESTINATARIO: `player_suspensions.player_id` NO apunta a una persona,
-- apunta a una fila del plantel (`team_members`). Hay que pasar por `profile_id` para
-- llegar a la cuenta. Un jugador sin cuenta (`profile_id` nulo) es un nombre en una
-- planilla: no hay a quien avisarle.

create or replace function app_private.notify_player_suspended()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  jugador uuid;
  sancionado text;
  torneo text;
  etiqueta constant text := case
    when new.matches_to_serve = 1 then '1 fecha'
    else new.matches_to_serve::text || ' fechas'
  end;
begin
  select tm.profile_id, tm.display_name into jugador, sancionado
  from public.team_members tm
  where tm.id = new.player_id;

  if jugador is null then
    return new;
  end if;

  select t.name into torneo from public.tournaments t where t.id = new.tournament_id;

  perform app_private.encolar_aviso(
    jugador,
    null,
    'Tenes ' || etiqueta || ' de suspension',
    format('%s: %s. Te quedan %s por cumplir.', coalesce(torneo, 'Torneo'), new.reason, etiqueta),
    'player_suspended',
    'account',
    'high',
    '/app?tab=league',
    jsonb_build_object('suspension_id', new.id, 'tournament_id', new.tournament_id, 'matches_to_serve', new.matches_to_serve),
    'suspension-created:' || new.id::text
  );

  return new;
end $$;

create or replace function app_private.notify_player_suspension_revoked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  jugador uuid;
  torneo text;
begin
  if new.status <> 'revoked' then
    return new;
  end if;

  select tm.profile_id into jugador from public.team_members tm where tm.id = new.player_id;
  if jugador is null then
    return new;
  end if;

  select t.name into torneo from public.tournaments t where t.id = new.tournament_id;

  perform app_private.encolar_aviso(
    jugador,
    null,
    'Te sacaron la suspension',
    format('Ya podes volver a jugar en %s.', coalesce(torneo, 'el torneo')),
    'player_suspension_revoked',
    'account',
    'high',
    '/app?tab=league',
    jsonb_build_object('suspension_id', new.id),
    'suspension-revoked:' || new.id::text
  );

  return new;
end $$;

drop trigger if exists player_suspensions_notify_created on public.player_suspensions;
create trigger player_suspensions_notify_created
  after insert on public.player_suspensions
  for each row execute function app_private.notify_player_suspended();

drop trigger if exists player_suspensions_notify_revoked on public.player_suspensions;
create trigger player_suspensions_notify_revoked
  after update on public.player_suspensions
  for each row
  when (old.status is distinct from new.status)
  execute function app_private.notify_player_suspension_revoked();

-- ---------------------------------------------------------------------------
-- 6. AMISTOSO ACEPTADO
-- ---------------------------------------------------------------------------
-- El local publica "buscamos rival" y espera. Que alguien acepte es el unico evento
-- que le importa de esa pantalla, y hasta hoy no sonaba nada.

create or replace function app_private.notify_friendly_accepted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  equipo text;
  quien text;
begin
  if new.status <> 'accepted' or new.created_by is null then
    return new;
  end if;

  select coalesce(t.name, 'Un equipo') into equipo from public.teams t where t.id = new.away_team_id;

  select coalesce(nullif(trim(p.display_name), ''), 'Alguien') into quien
  from public.profiles p
  where p.id = new.accepted_by;

  -- No se avisa a quien acepto: es su propia accion.
  if new.accepted_by = new.created_by then
    return new;
  end if;

  perform app_private.encolar_aviso(
    new.created_by,
    null,
    'Te aceptaron el amistoso',
    format('%s quiere jugar%s.', equipo, case when new.scheduled_at is null then '' else ' el ' || to_char(new.scheduled_at, 'DD/MM a las HH24:MI') end),
    'friendly_accepted',
    'social',
    'high',
    '/app?tab=matches',
    jsonb_build_object('friendly_match_id', new.id, 'away_team_id', new.away_team_id, 'accepted_by', new.accepted_by),
    'friendly-accepted:' || new.id::text
  );

  return new;
end $$;

drop trigger if exists friendly_matches_notify_accepted on public.friendly_matches;
create trigger friendly_matches_notify_accepted
  after update on public.friendly_matches
  for each row
  when (old.status is distinct from new.status)
  execute function app_private.notify_friendly_accepted();

commit;
