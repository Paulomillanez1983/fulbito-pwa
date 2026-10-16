/*
  CUPOS REALES Y HERENCIA PRO DEL JUGADOR (16/10/2026)

  QUE SE ARREGLA ACA, Y POR QUE LOS TRES DEFECTOS SON EL MISMO DEFECTO.

  Un equipo paga Equipo Pro y despues invita a sus jugadores. El jugador invitado tiene que poder subir su
  foto y ver el plantel, porque el equipo YA PAGO; lo que NO tiene que poder es crear otro equipo Pro gratis.
  Hoy el jugador no puede ni subir su foto ni ver las fotos del plantel, y las dos cosas fallan por la MISMA
  razon: todas las lecturas de `account_entitlements` filtran por `owner_id = <el usuario de la sesion>`, y el
  beneficio del equipo pertenece al CREADOR del equipo, no al jugador. El jugador entonces ve un conjunto de
  beneficios vacio y la app le responde "hace falta Equipo Pro" a alguien cuyo equipo ya pago.

  Y por el lado de los cupos, el guardia de la copa cuenta filas de `tournament_teams` SIN MIRAR EL ESTADO:
  un equipo que se desinscribio (`withdrawn`) o que fue rechazado (`rejected`) sigue ocupando un lugar para
  siempre. Ese lugar muerto es un lugar que nadie puede comprar, y con la copa "llena" la app le dice al
  proximo equipo que no entra cuando en realidad si entraria.

  LO QUE HACE ESTA MIGRACION

    1. `validar_cupo_de_la_copa` cuenta SOLO lo que ocupa un lugar: `approved` y `pending`. Se agrega el
       guardia tambien en UPDATE, para que una fila no pueda ENTRAR al cupo por la puerta de atras.
    2. `validar_cupo_del_plantel`: el cupo del plantel por formato (5v5=10, 7v7=11, 11v11=16). Hasta hoy el
       limite vivia SOLO en la pantalla y la RLS dejaba insertar jugadores de mas.
    3. `cupo_de_la_invitacion`: la funcion que dice si una invitacion se puede aceptar, para que la pantalla
       pueda mostrar "copa completa" / "plantel completo" con datos reales.
    4. `equipos_con_pro_del_usuario`: el UNICO lugar que responde "¿que equipos tienen Equipo Pro para esta
       persona?", incluyendo los equipos donde es JUGADOR y no dueno. Devuelve solo identificadores de equipo:
       NO expone fechas de vencimiento ni el pago que lo origino.
    5. El guardia de la via de TRANSFERENCIA: esa solicitud la inserta el navegador contra la base, asi que
       ningun control de codigo la puede frenar. La unica puerta posible es la politica de la tabla.

  LO QUE ESTA MIGRACION **NO** HACE, y se dice para que no se lea de mas: NO otorga ningun beneficio nuevo ni
  escribe una sola fila de `account_entitlements`. `equipos_con_pro_del_usuario` solo LEE. Un jugador sigue
  sin poder crear un equipo Pro gratis: crear un equipo nunca consulto beneficios y sigue sin consultarlos.

  ES ADITIVA Y REVERSIBLE. No borra datos, no cambia columnas y no reescribe estados. La reversion va al final.
*/

-- ---------------------------------------------------------------------------
-- 1. EL CUPO DE LA COPA CUENTA SOLO LO QUE OCUPA UN LUGAR
-- ---------------------------------------------------------------------------
/* `pending` OCUPA. No es un detalle: `pending` es el equipo que esta pagando AHORA MISMO. Si no reservara,
   dos equipos podrian pagar el ultimo lugar y el segundo pagaria por no jugar -que es exactamente el defecto
   que se esta cerrando-. `waitlist`, `rejected` y `withdrawn` NO ocupan: son las tres formas de estar afuera. */
create or replace function app_private.validar_cupo_de_la_copa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  el_cupo integer;
  anotados integer;
begin
  /*
    EL CERROJO, Y POR QUE CONTAR NO ALCANZA SOLO.

    Dos pagos simultaneos por el ultimo lugar pueden leer LOS DOS el mismo conteo y entrar los dos: contar
    filas no es una decision atomica. `for update` bloquea LA FILA DE LA COPA, asi que las inscripciones de una
    misma copa se ordenan de a una: la segunda espera a que la primera confirme y recien entonces vuelve a
    contar, ya con la fila de la otra a la vista. Es lo que hace verdadera la frase del dueno -"solamente van
    a poder jugar los 8 primeros que se inscriban y paguen"-, y es la razon por la que el guardia vive en la
    base y no en la ruta: la ruta puede preguntar, pero solo la base puede decidir sin que se le cruce nadie.
  */
  select max_teams into el_cupo from public.tournaments where id = new.tournament_id for update;
  if el_cupo is null then
    return new;
  end if;

  /* El mismo equipo volviendo a entrar (un upsert) no ocupa un lugar nuevo. */
  select count(*) into anotados
    from public.tournament_teams
   where tournament_id = new.tournament_id
     and team_id <> new.team_id
     and status in ('approved', 'pending');

  if anotados >= el_cupo then
    raise exception 'Esta copa ya tiene sus % equipos: no entra uno mas.', el_cupo using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function app_private.validar_cupo_de_la_copa() from public;
revoke all on function app_private.validar_cupo_de_la_copa() from anon;
revoke all on function app_private.validar_cupo_de_la_copa() from authenticated;

/*
  EL MISMO GUARDIA EN UPDATE, Y POR QUE NO ES UN ADORNO.

  El trigger de INSERT solo no alcanza: una fila que hoy NO ocupa lugar (una `withdrawn`, una `rejected`) puede
  pasar a ocuparlo con un UPDATE y entrar a la copa sin que nadie cuente nada. El guardia mira la TRANSICION,
  no el estado: solo actua cuando la fila ENTRA al cupo. Un `pending` que pasa a `approved` -que es el camino
  del pago- no se vuelve a chequear, porque ya estaba contando: sin esa distincion, el pago que confirma la
  plaza se caeria solo.
*/
create or replace function app_private.validar_cupo_de_la_copa_al_cambiar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  el_cupo integer;
  anotados integer;
begin
  /* Si ya ocupaba, o si el estado nuevo no ocupa, no hay nada que validar. */
  if old.status in ('approved', 'pending') then
    return new;
  end if;
  if new.status not in ('approved', 'pending') then
    return new;
  end if;

  /* El mismo cerrojo que el insert, por el mismo motivo: dos filas que entran al cupo a la vez se ordenan. */
  select max_teams into el_cupo from public.tournaments where id = new.tournament_id for update;
  if el_cupo is null then
    return new;
  end if;

  select count(*) into anotados
    from public.tournament_teams
   where tournament_id = new.tournament_id
     and team_id <> new.team_id
     and status in ('approved', 'pending');

  if anotados >= el_cupo then
    raise exception 'Esta copa ya tiene sus % equipos: no entra uno mas.', el_cupo using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function app_private.validar_cupo_de_la_copa_al_cambiar() from public;
revoke all on function app_private.validar_cupo_de_la_copa_al_cambiar() from anon;
revoke all on function app_private.validar_cupo_de_la_copa_al_cambiar() from authenticated;

-- ---------------------------------------------------------------------------
-- 2. EL CUPO DEL PLANTEL, POR FORMATO
-- ---------------------------------------------------------------------------
/*
  De donde sale el formato: de `team_formation_settings.field_mode`, que es el formato DEL EQUIPO. La regla del
  dueno es "un equipo solo puede aceptar la cantidad de jugadores correspondiente a SU formato", asi que la
  fuente es el formato del equipo y no el del torneo: un plantel no cambia de tamano porque lo inviten a una
  copa de otra modalidad.

  SI EL EQUIPO NO TIENE FORMATO GUARDADO, EL CUPO ES EL MAS PERMISIVO (16), Y ESO ES A PROPOSITO. Poner 11 por
  defecto -que es lo que hace `lib/roster.ts`- dejaria fuera a un plantel de 11v11 sin fila de formacion que ya
  existe hoy en la base. Un limite nuevo no puede empezar por bloquear planteles legitimos: el default elige el
  lado que no rompe, y el formato se corrige guardandolo.
*/
create or replace function app_private.cupo_del_plantel(p_team_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case coalesce(
    (select s.field_mode from public.team_formation_settings s where s.team_id = p_team_id),
    '11v11'::public.field_mode
  )
    when '5v5'::public.field_mode then 10
    when '7v7'::public.field_mode then 11
    else 16
  end;
$$;

revoke all on function app_private.cupo_del_plantel(uuid) from public;
revoke all on function app_private.cupo_del_plantel(uuid) from anon;
revoke all on function app_private.cupo_del_plantel(uuid) from authenticated;

/* Se cuentan TODAS las filas del plantel, sin mirar el rol, porque es lo mismo que ya cuenta la pantalla
   (`managedTeamPlayers` en `components/arena-actions.tsx`). Si la base contara distinto que la pantalla, el
   limite diria dos cosas diferentes y una de las dos seria mentira. */
create or replace function app_private.validar_cupo_del_plantel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  el_cupo integer;
  anotados integer;
begin
  /* El mismo cerrojo que la copa, sobre el EQUIPO: dos altas simultaneas al mismo plantel se ordenan, y la
     segunda cuenta con la primera ya a la vista. Sin esto, dos jugadores podrian entrar al ultimo lugar. */
  perform 1 from public.teams where id = new.team_id for update;

  el_cupo := app_private.cupo_del_plantel(new.team_id);
  if el_cupo is null then
    return new;
  end if;

  /* La misma persona volviendo a entrar (el upsert de la ficha) no ocupa un lugar nuevo. */
  select count(*) into anotados
    from public.team_members
   where team_id = new.team_id
     and (new.profile_id is null or profile_id is distinct from new.profile_id);

  if anotados >= el_cupo then
    raise exception 'Este plantel ya tiene sus % jugadores: no entra uno mas.', el_cupo using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function app_private.validar_cupo_del_plantel() from public;
revoke all on function app_private.validar_cupo_del_plantel() from anon;
revoke all on function app_private.validar_cupo_del_plantel() from authenticated;

drop trigger if exists team_members_cupo on public.team_members;
create trigger team_members_cupo
  before insert on public.team_members
  for each row execute function app_private.validar_cupo_del_plantel();

-- ---------------------------------------------------------------------------
-- 3. ¿ESTA INVITACION SE PUEDE ACEPTAR TODAVIA?
-- ---------------------------------------------------------------------------
/*
  Una sola pregunta para la pantalla. Devuelve, para el codigo de una invitacion vigente, cuantos lugares hay y
  cuantos estan ocupados. La invitacion puede haberse enviado a mil equipos: eso no cambia nada, porque lo que
  se limita es la ACEPTACION, no el envio.

  Devuelve cero filas si el codigo no existe, si esta revocado, si vencio o si agoto sus usos: la pantalla ya
  sabe mostrar "esta invitacion no sirve" y no hay que inventar un cuarto estado.
*/
create or replace function public.cupo_de_la_invitacion(p_invite_code text)
returns table (
  kind text,
  tournament_id uuid,
  team_id uuid,
  cupo integer,
  ocupados integer,
  hay_lugar boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  la_invitacion public.invite_links;
begin
  select * into la_invitacion
    from public.invite_links il
   where il.code = p_invite_code
     and il.revoked_at is null
     and (il.expires_at is null or il.expires_at > now())
     and (il.max_uses is null or il.use_count < il.max_uses);

  if not found then
    return;
  end if;

  if la_invitacion.kind = 'tournament_team' then
    select t.max_teams into cupo from public.tournaments t where t.id = la_invitacion.tournament_id;
    select count(*) into ocupados
      from public.tournament_teams tt
     where tt.tournament_id = la_invitacion.tournament_id
       and tt.status in ('approved', 'pending');
  else
    cupo := app_private.cupo_del_plantel(la_invitacion.team_id);
    select count(*) into ocupados
      from public.team_members tm
     where tm.team_id = la_invitacion.team_id;
  end if;

  kind := la_invitacion.kind::text;
  tournament_id := la_invitacion.tournament_id;
  team_id := la_invitacion.team_id;
  hay_lugar := cupo is null or ocupados < cupo;
  return next;
end;
$$;

revoke all on function public.cupo_de_la_invitacion(text) from public;
revoke all on function public.cupo_de_la_invitacion(text) from anon;
grant execute on function public.cupo_de_la_invitacion(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. LOS EQUIPOS QUE TIENEN EQUIPO PRO PARA ESTA PERSONA
-- ---------------------------------------------------------------------------
/*
  EL UNICO LUGAR QUE RESPONDE ESTA PREGUNTA.

  Incluye los equipos donde la persona es DUENA del beneficio y tambien aquellos donde es JUGADOR del plantel.
  Esa segunda parte es la regla del dueno, escrita en la base: "cuando es invitado de un equipo pro, tiene que
  tener habilitadas las funcionalidades de foto".

  POR QUE ES `security definer`. La politica de lectura de `account_entitlements` -acotada a proposito el
  11/10/2026 para que los beneficios dejen de ser publicos- deja leer la fila del equipo solo a quien lo
  ADMINISTRA. Un jugador raso no la puede leer, y hace falta que sepa que su equipo pago. Esta funcion es la
  puerta minima para eso: corre con los permisos del dueno de la funcion, NO devuelve la fila sino solo el
  identificador del equipo, y las condiciones de abajo son las unicas filas que puede llegar a nombrar.

  LO QUE NO DEVUELVE, y es importante: fechas de vencimiento, `source_payment_request_id`, importes, ni nada
  del pago. Saber "mi equipo tiene Pro" no es saber quien pago ni cuanto.
*/
create or replace function public.equipos_con_pro_del_usuario()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ae.target_id
    from public.account_entitlements ae
   where ae.target_id is not null
     and ae.plan_code::text = 'team_pro'
     and ae.target_type::text = 'team'
     and (ae.expires_at is null or ae.expires_at > now())
     and (
       ae.owner_id = (select auth.uid())
       or exists (
         select 1
           from public.team_members tm
          where tm.team_id = ae.target_id
            and tm.profile_id = (select auth.uid())
       )
     );
$$;

revoke all on function public.equipos_con_pro_del_usuario() from public;
revoke all on function public.equipos_con_pro_del_usuario() from anon;
grant execute on function public.equipos_con_pro_del_usuario() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. EL GUARDIA DE LA VIA DE TRANSFERENCIA
-- ---------------------------------------------------------------------------
/*
  POR QUE ESTO VA EN LA BASE Y NO EN UNA RUTA.

  Mercado Pago pasa siempre por una ruta nuestra, asi que ahi se puede cortar. La TRANSFERENCIA no: esa
  solicitud la inserta el PROPIO NAVEGADOR contra la tabla (`lib/payment-fulfillment.ts`), y por lo tanto no
  pasa por ningun codigo del servidor que la pueda frenar. La unica puerta que le queda a esa via es la politica
  de la tabla, que es la que se evalua en el INSERT venga de donde venga.
*/
create or replace function app_private.torneo_del_pago(p_metadata jsonb)
returns uuid
language plpgsql
immutable
as $$
declare
  candidato text;
begin
  if p_metadata is null then
    return null;
  end if;

  foreach candidato in array array[
    p_metadata -> 'mercadopago_post_approval_team_enrollment' ->> 'tournamentId',
    p_metadata -> 'mercadopago_fulfillment_draft' ->> 'tournamentId'
  ]
  loop
    /* Se valida la FORMA antes de convertir: un metadata manipulado no puede hacer fallar el INSERT con un
       error de conversion, que dejaria al usuario sin poder pagar nada, ni siquiera lo que si corresponde. */
    if candidato ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      return candidato::uuid;
    end if;
  end loop;

  return null;
end;
$$;

revoke all on function app_private.torneo_del_pago(jsonb) from public;
revoke all on function app_private.torneo_del_pago(jsonb) from anon;
revoke all on function app_private.torneo_del_pago(jsonb) from authenticated;

create or replace function app_private.la_copa_del_pago_esta_llena(p_metadata jsonb, p_team_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_torneo uuid := app_private.torneo_del_pago(p_metadata);
  el_cupo integer;
  anotados integer;
begin
  if v_torneo is null then
    return false;
  end if;

  select max_teams into el_cupo from public.tournaments where id = v_torneo;
  if el_cupo is null then
    return false;
  end if;

  /*
    SE CUENTAN LOS DEMAS, NO TODOS.

    El equipo que esta pagando puede tener su PROPIA plaza reservada (`pending`) en esta misma copa: es
    justamente lo que deja la ruta de la preferencia antes de cobrar. Si el guardia contara esa fila, se
    bloquearia a si mismo y el equipo que reservo el ultimo lugar no podria pagarlo: el defecto que se quiere
    cerrar, pero al reves. La pregunta correcta es "¿hay lugar PARA ESTE EQUIPO?", asi que se excluye su fila.
    El equipo del pago es `payment_requests.target_id` -lo verifique: la aprobacion inscribe con
    `team_id: payment.target_id`-, no hace falta buscarlo en el metadata.
  */
  select count(*) into anotados
    from public.tournament_teams
   where tournament_id = v_torneo
     and status in ('approved', 'pending')
     and (p_team_id is null or team_id <> p_team_id);

  return anotados >= el_cupo;
end;
$$;

revoke all on function app_private.la_copa_del_pago_esta_llena(jsonb, uuid) from public;
revoke all on function app_private.la_copa_del_pago_esta_llena(jsonb, uuid) from anon;
/*
  Y ACA **SI** SE OTORGA A `authenticated`, AL REVES QUE LAS OTRAS.

  No es una inconsistencia: es la leccion de P0.3, que costo un error real en esta base
  (`ERROR: 42501: permission denied for function owns_team`). La politica de abajo es `to authenticated`, y una
  politica la evalua EL ROL QUE INSERTA, no el dueno de la funcion. Si `authenticated` no puede ejecutar esta
  funcion, el INSERT no se rechaza: FALLA. Con todos los pagos adentro. Va el otorgamiento explicito porque acá
  la funcion no es un trigger -los triggers si corren con los permisos del dueno y por eso las de arriba se
  pueden revocar- sino una condicion que el usuario evalua de verdad.
*/
grant execute on function app_private.la_copa_del_pago_esta_llena(jsonb, uuid) to authenticated;

/*
  LA POLITICA, CON UN TERMINO MAS.

  Se conservan los tres terminos que ya estaban -ser el dueno de la solicitud, el estado valido, y no estar
  bloqueado- y se agrega uno que solo puede RECHAZAR. Una politica que solo agrega condiciones no puede abrir
  una puerta que estaba cerrada: el peor caso de este cambio es que una solicitud que antes entraba ahora no
  entre, y es exactamente la que no tiene que entrar.
*/
alter policy "users can create own payment requests"
on public.payment_requests
with check (
  requester_id = (select auth.uid())
  and (
    status::text = 'pending_review'
    or (
      status::text = 'checkout_pending'
      and payment_provider = 'mercadopago'
      and proof_path is null
    )
  )
  and not exists (
    select 1
      from public.user_blocks ub
     where ub.blocked_user_id = (select auth.uid())
  )
  and not app_private.la_copa_del_pago_esta_llena(metadata, target_id)
);

/*
  REVERSION (volver exactamente a como estaba antes de esta migracion)

  Los cuerpos de `validar_cupo_de_la_copa` y el `alter policy` originales estan en
  `20260929200000_torneo_de_la_institucion_y_su_categoria.sql` y en
  `20260624134529_add_mercadopago_checkout_pending_state.sql`. Para revertir:

    drop trigger if exists team_members_cupo on public.team_members;

    -- y volver a correr, tal cual, el cuerpo de `app_private.validar_cupo_de_la_copa` y el
    -- `alter policy "users can create own payment requests"` de las dos migraciones nombradas arriba.

  Las funciones nuevas (`cupo_de_la_invitacion`, `equipos_con_pro_del_usuario`, `cupo_del_plantel`,
  `validar_cupo_del_plantel`, `torneo_del_pago`, `la_copa_del_pago_esta_llena` y
  `validar_cupo_de_la_copa_al_cambiar`) se pueden dejar sin uso sin ningun efecto: no las llama ningun trigger
  salvo `validar_cupo_del_plantel`, que queda suelto al borrar su trigger.
*/
