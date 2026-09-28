-- Avisos de consentimiento de vivo y de revision de seguridad.
--
-- LOS DOS HUECOS QUE ESTA MIGRACION CIERRA
--
--   1. Consentimiento (stream_consent_requests)
--      Alguien manda el pedido de consentimiento al tutor de un menor, espera, y cuando el
--      tutor responde NADIE le avisa. El que transmitio se entera recien si entra a mirar.
--      Es el peor caso posible: la respuesta habilita o bloquea una transmision, y el que
--      la espera no tiene forma de saber que ya llego.
--
--   2. Revision de seguridad (friendly_match_stream_safety, live_stream_events)
--      Es de ida y vuelta y NINGUNA de las dos direcciones avisa:
--        - el que declara que hay menores -> el admin no se entera de que tiene que revisar
--        - el admin resuelve -> el que transmitio no se entera del resultado
--      Es un flujo con menores involucrados: el silencio aca no es solo un problema de
--      producto, es un problema de responsabilidad.
--
-- POR QUE VA EN LA BASE Y NO EN LA PANTALLA
-- Mismo motivo que en 20260925030000: cada uno de estos cambios de estado se puede hacer
-- desde mas de un lugar (panel de admin, accion del cliente, ruta del API, script). Si el
-- aviso vive en la pantalla, la proxima pantalla se olvida. El trigger sale sin importar
-- por donde entro el cambio.
--
-- UN TIPO POR FAMILIA DE AVISO, NO UN TIPO POR ESTADO
--
-- El TIPO dice QUE CLASE de aviso es (`stream_consent_answered`); el ESTADO (aprobado,
-- rechazado, revocado) va en el titulo, en el cuerpo y en los datos. Se gana dos veces:
--   - el registro de contratos (`lib/notifications/registry.ts`) declara un renglon por
--     familia en vez de nueve, y la prueba de destinos lo puede verificar porque el tipo y
--     la ruta son literales en la llamada;
--   - si manana aparece un estado nuevo, el aviso sale igual, con el estado en el texto,
--     sin tener que declarar nada.
-- Con el tipo armado a mano (`'stream_consent_' || new.status`) la prueba de destinos NO
-- podria verificar la llamada -solo mira literales- y una ruta mal puesta pasaria sin que
-- nadie se entere. Una condicion de exito floja es peor que ninguna.
--
-- UN ESTADO DESCONOCIDO TAMBIEN AVISA: los textos y las prioridades usan `case` con rama
-- final generica. Si manana se agrega un estado, el aviso sale igual con el nombre tecnico
-- en vez de no salir.

begin;

-- ---------------------------------------------------------------------------
-- 1. CONSENTIMIENTO DE VIVO: la respuesta del tutor
-- ---------------------------------------------------------------------------
-- Destinatario: quien creo el pedido (`created_by_user_id`), que es el organizador o el
-- responsable del partido. Es el unico que puede hacer algo con la respuesta.
--
-- Solo avisa con una RESPUESTA real. 'pending' y 'expired' no son respuestas de nadie:
-- uno es el estado inicial y el otro es el paso del tiempo, y avisar de cualquiera de los
-- dos seria ruido.

create or replace function app_private.notify_consent_answered()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  destinatario uuid;
  etiqueta text;
  verbo text;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  -- Sin respuesta no hay aviso.
  if new.status not in ('approved', 'rejected', 'revoked') then
    return new;
  end if;

  destinatario := new.created_by_user_id;

  -- Nadie esperando del otro lado: no se inventa un destinatario.
  if destinatario is null then
    return new;
  end if;

  -- Quien responde no necesita que le avisen de su propia accion.
  if destinatario = new.reviewed_by then
    return new;
  end if;

  etiqueta := coalesce(nullif(trim(new.participant_label), ''), 'un participante');

  verbo := case new.status
    when 'approved' then 'aprobo'
    when 'rejected' then 'rehuso'
    when 'revoked'  then 'revoco'
    else new.status
  end;

  perform app_private.encolar_aviso(
    destinatario,
    null,
    case new.status
      when 'approved' then 'Consentimiento aprobado'
      when 'rejected' then 'El tutor no autorizo'
      when 'revoked'  then 'Consentimiento revocado'
      else 'Cambio en el consentimiento'
    end,
    format('El tutor de %s %s el consentimiento para transmitir.', etiqueta, verbo),
    'stream_consent_answered',
    'account',
    -- Un rechazo o una revocacion son urgentes: cambian lo que se puede hacer en el aire.
    case new.status when 'approved' then 'normal' else 'high' end,
    '/app?tab=matches',
    jsonb_build_object(
      'stream_consent_request_id', new.id,
      'target_type', new.target_type,
      'live_stream_event_id', new.live_stream_event_id,
      'friendly_match_id', new.friendly_match_id,
      'status', new.status
    ),
    -- La clave lleva el estado: aprobar y despues revocar son DOS avisos distintos,
    -- no el mismo repetido.
    'consent-answered:' || new.id::text || ':' || new.status
  );

  return new;
end $$;

drop trigger if exists stream_consent_requests_notify_answered on public.stream_consent_requests;
create trigger stream_consent_requests_notify_answered
  after update on public.stream_consent_requests
  for each row
  when (old.status is distinct from new.status)
  execute function app_private.notify_consent_answered();

-- ---------------------------------------------------------------------------
-- 2. REVISION DE SEGURIDAD DE UN AMISTOSO (friendly_match_stream_safety)
-- ---------------------------------------------------------------------------
-- Las dos direcciones, en una sola funcion:
--   pasa a 'pending_review' -> avisa a los admins (hay algo para revisar)
--   pasa a 'approved'/'rejected'/'revoked' -> avisa a quien declaro
-- Cualquier otro estado (draft) no avisa a nadie.

create or replace function app_private.notify_friendly_safety_reviewed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid;
  destinatario uuid;
  veredicto text;
begin
  if new.review_status is not distinct from old.review_status then
    return new;
  end if;

  -- Direccion 1: hay que revisar. Se avisa a los admins.
  if new.review_status = 'pending_review' then
    for admin_id in select * from app_private.fulbito_admin_user_ids() loop
      -- El admin que se autoasigno la revision no necesita que le avisen de su accion.
      if admin_id <> new.reviewed_by then
        perform app_private.encolar_aviso(
          admin_id,
          'fulbitoarena@gmail.com',
          'Transmision de un amistoso para revisar',
          case
            when new.contains_minors then 'Un amistoso con menores declaro su seguridad y espera revision.'
            else 'Un amistoso declaro su seguridad y espera revision.'
          end,
          'stream_safety_pending',
          'account',
          'high',
          '/admin',
          jsonb_build_object(
            'friendly_match_stream_safety_id', new.id,
            'friendly_match_id', new.friendly_match_id,
            'contains_minors', new.contains_minors
          ),
          'friendly-safety-pending:' || new.id::text || ':' || new.review_status
        );
      end if;
    end loop;
    return new;
  end if;

  -- Direccion 2: se resolvio. Se avisa a quien lo declaro.
  if new.review_status not in ('approved', 'rejected', 'revoked') then
    return new;
  end if;

  destinatario := new.declared_by_user_id;
  if destinatario is null then
    return new;
  end if;

  veredicto := case new.review_status
    when 'approved' then 'fue aprobada'
    when 'rejected' then 'fue rechazada'
    when 'revoked'  then 'fue revocada'
    else 'cambio de estado'
  end;

  perform app_private.encolar_aviso(
    destinatario,
    null,
    case new.review_status
      when 'approved' then 'Revision de seguridad aprobada'
      when 'rejected' then 'Revision de seguridad rechazada'
      when 'revoked'  then 'Revision de seguridad revocada'
      else 'Revision de seguridad'
    end,
    format(
      'La revision de seguridad de tu transmision %s.%s',
      veredicto,
      case
        when new.review_note is null or trim(new.review_note) = '' then ''
        else ' Motivo: ' || new.review_note
      end
    ),
    'stream_safety_reviewed',
    'account',
    case new.review_status when 'approved' then 'normal' else 'high' end,
    '/app?tab=matches',
    jsonb_build_object(
      'friendly_match_stream_safety_id', new.id,
      'friendly_match_id', new.friendly_match_id,
      'review_status', new.review_status
    ),
    'friendly-safety-reviewed:' || new.id::text || ':' || new.review_status
  );

  return new;
end $$;

drop trigger if exists friendly_match_stream_safety_notify_reviewed on public.friendly_match_stream_safety;
create trigger friendly_match_stream_safety_notify_reviewed
  after update on public.friendly_match_stream_safety
  for each row
  when (old.review_status is distinct from new.review_status)
  execute function app_private.notify_friendly_safety_reviewed();

-- ---------------------------------------------------------------------------
-- 3. REVISION DE SEGURIDAD DE UN VIVO DE TORNEO (live_stream_events)
-- ---------------------------------------------------------------------------
-- Misma forma que el amistoso. El destinatario de la resolucion es quien declaro la
-- seguridad y, si no quedo registrado, quien creo el vivo.

create or replace function app_private.notify_live_safety_reviewed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid;
  destinatario uuid;
  veredicto text;
begin
  if new.safety_review_status is not distinct from old.safety_review_status then
    return new;
  end if;

  if new.safety_review_status = 'pending_review' then
    for admin_id in select * from app_private.fulbito_admin_user_ids() loop
      if admin_id <> new.safety_reviewed_by then
        perform app_private.encolar_aviso(
          admin_id,
          'fulbitoarena@gmail.com',
          'Transmision en vivo para revisar',
          format('%s espera revision de seguridad%s.',
            coalesce(nullif(trim(new.title), ''), 'Un vivo'),
            case when new.contains_minors then ' y declara menores' else '' end
          ),
          'stream_safety_pending',
          'account',
          'high',
          '/admin',
          jsonb_build_object(
            'live_stream_event_id', new.id,
            'tournament_id', new.tournament_id,
            'contains_minors', new.contains_minors
          ),
          'live-safety-pending:' || new.id::text || ':' || new.safety_review_status
        );
      end if;
    end loop;
    return new;
  end if;

  if new.safety_review_status not in ('approved', 'rejected', 'revoked') then
    return new;
  end if;

  -- Quien declaro la seguridad es el que espera la respuesta; si no hay, el creador.
  destinatario := coalesce(new.safety_declared_by_user_id, new.created_by_user_id);
  if destinatario is null then
    return new;
  end if;

  veredicto := case new.safety_review_status
    when 'approved' then 'fue aprobada'
    when 'rejected' then 'fue rechazada'
    when 'revoked'  then 'fue revocada'
    else 'cambio de estado'
  end;

  perform app_private.encolar_aviso(
    destinatario,
    null,
    case new.safety_review_status
      when 'approved' then 'Revision de seguridad aprobada'
      when 'rejected' then 'Revision de seguridad rechazada'
      when 'revoked'  then 'Revision de seguridad revocada'
      else 'Revision de seguridad'
    end,
    format(
      'La revision de seguridad de %s %s.%s',
      coalesce(nullif(trim(new.title), ''), 'tu transmision'),
      veredicto,
      case
        when new.safety_notes is null or trim(new.safety_notes) = '' then ''
        else ' Motivo: ' || new.safety_notes
      end
    ),
    'stream_safety_reviewed',
    'account',
    case new.safety_review_status when 'approved' then 'normal' else 'high' end,
    '/app?tab=matches',
    jsonb_build_object(
      'live_stream_event_id', new.id,
      'tournament_id', new.tournament_id,
      'safety_review_status', new.safety_review_status
    ),
    'live-safety-reviewed:' || new.id::text || ':' || new.safety_review_status
  );

  return new;
end $$;

drop trigger if exists live_stream_events_notify_safety_reviewed on public.live_stream_events;
create trigger live_stream_events_notify_safety_reviewed
  after update on public.live_stream_events
  for each row
  when (old.safety_review_status is distinct from new.safety_review_status)
  execute function app_private.notify_live_safety_reviewed();

commit;
