-- =====================================================================================
-- LA TARJETA DEL PARTIDO, QUE SE ACTUALIZA SOLA
-- =====================================================================================
--
-- Lo pedido: cuando se juega un partido, el aviso tiene que ir cambiando solo, gol a gol, y
-- terminar diciendo el resultado final. Y tiene que quedar todo sincronizado sin importar de
-- donde venga el cambio: el panel del organizador, el arbitro o la TRANSMISION EN VIVO.
--
-- POR QUE UN DISPARADOR EN `matches` Y NO EN CADA PANTALLA
--
-- El resultado vive en un solo lugar: `public.matches` (`home_score`, `away_score`, `status`).
-- Todas las pantallas escriben ahi. Si el aviso se emitiera desde cada pantalla, la
-- transmision en vivo seria un camino mas del que hay que acordarse, y el dia que alguien
-- corrija el resultado desde otro lado el aviso no sale. Con el disparador en la tabla, sale
-- desde cualquier camino y no hay forma de olvidarse. Esa es toda la sincronizacion.
--
-- COMO SE ACTUALIZA EN EL LUGAR, EN VEZ DE APILARSE
--
-- Los avisos del mismo partido comparten `group_key`. Con eso se arma la etiqueta de la
-- notificacion, y el sistema operativo REEMPLAZA la anterior en el mismo lugar en vez de
-- sumar una nueva: una sola tarjeta por partido, siempre con el ultimo marcador. Durante el
-- partido van con prioridad normal (se reemplazan calladas); el resultado final va con
-- prioridad alta, que es la que vuelve a avisar y se queda en pantalla.
--
-- A QUIEN LE LLEGA
--
-- A los jugadores anotados en los dos equipos (`team_members`). No es una difusion: es la
-- gente que esta jugando ese partido.

begin;

-- ---------------------------------------------------------------------------------
-- 1. El campo que agrupa: un aviso que reemplaza a otro
-- ---------------------------------------------------------------------------------

alter table public.user_notifications add column if not exists group_key text;

comment on column public.user_notifications.group_key is
  'Agrupa avisos que se reemplazan entre si en la bandeja (un partido que va cambiando de marcador). Vacio = cada aviso es suyo.';

-- ---------------------------------------------------------------------------------
-- 2. El unico escritor del buzon, con el campo nuevo
-- ---------------------------------------------------------------------------------
--
-- Se agrega al final y con valor por defecto: las llamadas que ya existen siguen funcionando
-- sin tocarlas (y son varias).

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
begin
  -- Sin destinatario no hay aviso: no se inventa uno.
  if target_user is null and clean_email is null then
    return;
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
    -- La via sale de la categoria, nunca se elige a mano.
    case when target_category = 'promo' then 'marketing' else 'transactional' end,
    coalesce(target_priority, 'normal'),
    nullif(trim(coalesce(target_action_url, '')), ''),
    coalesce(target_metadata, '{}'::jsonb),
    nullif(lower(trim(coalesce(target_dedupe_key, ''))), ''),
    nullif(trim(coalesce(target_group_key, '')), '')
  )
  on conflict (dedupe_key) do nothing;
end $$;

-- ---------------------------------------------------------------------------------
-- 3. El aviso del partido
-- ---------------------------------------------------------------------------------

create or replace function app_private.notify_match_score_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  nombre_local text;
  nombre_visita text;
  nombre_torneo text;
  titulo text;
  cuerpo text;
  prioridad text;
  destinatario uuid;
  terminado boolean;
begin
  -- Solo importa si cambio lo que la gente mira: el marcador o el estado del partido.
  if new.home_score is not distinct from old.home_score
     and new.away_score is not distinct from old.away_score
     and new.status is not distinct from old.status then
    return new;
  end if;

  -- Sin marcador no hay tarjeta que mostrar.
  if new.home_score is null or new.away_score is null then
    return new;
  end if;

  select coalesce(t.name, 'Torneo') into nombre_torneo
    from public.tournaments t where t.id = new.tournament_id;
  select coalesce(name, 'Local') into nombre_local from public.teams where id = new.home_team_id;
  select coalesce(name, 'Visitante') into nombre_visita from public.teams where id = new.away_team_id;

  -- Terminado = cualquier estado que no sea "programado" ni "en juego". Asi no hay que
  -- enumerar los estados: si mañana se agrega uno nuevo, ya queda del lado del final.
  terminado := new.status::text not in ('scheduled', 'live');

  if terminado then
    titulo := 'Final: ' || nombre_local || ' ' || new.home_score || ' - ' || new.away_score || ' ' || nombre_visita;
    cuerpo := nombre_torneo || '. Toca para ver la tabla.';
    prioridad := 'high';
  else
    titulo := 'En juego: ' || nombre_local || ' ' || new.home_score || ' - ' || new.away_score || ' ' || nombre_visita;
    cuerpo := nombre_torneo || '. Este aviso se actualiza solo.';
    prioridad := 'normal';
  end if;

  for destinatario in
    select tm.profile_id
      from public.team_members tm
     where tm.team_id in (new.home_team_id, new.away_team_id)
       and tm.profile_id is not null
     group by tm.profile_id
  loop
    perform app_private.encolar_aviso(
      destinatario,
      null,
      titulo,
      cuerpo,
      'match_score',
      'account',
      prioridad,
      -- La pestaña `matches` existe en el shell: un destino inventado no rompe, pero deja a
      -- la persona en la pantalla de inicio en vez de donde tenia que ir.
      '/app?tab=matches',
      jsonb_build_object(
        'match_id', new.id,
        'home_score', new.home_score,
        'away_score', new.away_score,
        'status', new.status
      ),
      -- Si el mismo marcador se guarda dos veces, no se avisa dos veces.
      'match-score:' || new.id::text || ':' || new.home_score::text || '-' || new.away_score::text || ':' || new.status::text,
      -- Y esto es lo que hace que la tarjeta se REEMPLACE en vez de apilarse.
      'partido-' || new.id::text
    );
  end loop;

  return new;
end $$;

drop trigger if exists matches_notify_score_changed on public.matches;
create trigger matches_notify_score_changed
  after update on public.matches
  for each row execute function app_private.notify_match_score_changed();

-- ---------------------------------------------------------------------------------
-- 4. Indice para la cola, ahora que la etiqueta viaja al envio
-- ---------------------------------------------------------------------------------

create index if not exists user_notifications_group_key_idx
  on public.user_notifications (group_key)
  where group_key is not null;

commit;
