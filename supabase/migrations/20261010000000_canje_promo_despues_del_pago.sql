-- ============================================================================================
-- ARREGLO URGENTE: EL CANJE DE LA PROMO SE ANOTABA ANTES DE QUE EL PAGO EXISTIERA (10/10/2026)
-- ============================================================================================
--
-- QUE PASO, TEXTUAL, COMO LO DENUNCIO EL DUEÑO (la pantalla del telefono lo mostro):
--
--   insert or update on table "billing_promotion_redemptions" violates foreign key constraint
--   "billing_promotion_redemptions_payment_request_id_fk"
--
-- O sea: al pagar con la promo del 50%, el alta del pago REVENTABA. La promo no se podia usar.
--
-- LA CAUSA, EXACTA.
--   La migracion `20261009000000_descuento_primer_mes_equipo_pro.sql` puso el registro del canje
--   dentro del disparador `payment_requests_validate_promotion`, que es **BEFORE INSERT**:
--
--       if tg_op = 'INSERT' then
--         insert into public.billing_promotion_redemptions (..., payment_request_id)
--         values (..., new.id)          -- <-- ACA ESTA EL ERROR
--       end if;
--
--   En un disparador BEFORE INSERT, la fila de `payment_requests` **todavia NO existe**: `new.id`
--   es un id que todavia no se inserto. Y `payment_request_id` es una clave foranea contra
--   `public.payment_requests(id)`. Resultado: la foranea no encuentra la fila y aborta TODO.
--   No es un problema de datos: es el MOMENTO equivocado. El canje tiene que anotarse DESPUES
--   de que el pago exista, no antes.
--
-- LA REGLA DE NEGOCIO NO CAMBIA. Sigue siendo: 50% el primer mes, una sola vez por cuenta, no
--   renovable, no acumulable, y el canje queda anotado PARA SIEMPRE (aunque el pago se rechace o
--   el beneficio venza). Eso es a proposito y se conserva.
--
-- QUE HACE ESTE ARCHIVO.
--   1. REHACE `app_private.validate_payment_request_promotion()` conservando TODAS sus
--      validaciones (promo activa, plan correcto, altas nuevas, Google Maps, cupo global, y las
--      dos del primer mes: "ya se uso en esta cuenta" y "no es la primera vez del plan") y le
--      SACA el alta del canje. Ahora solo VALIDA.
--   2. CREA `app_private.registrar_canje_promocion()`, que si corre DESPUES del alta y anota el
--      canje con el `new.id` que ya existe de verdad.
--   3. CREA el disparador `payment_requests_registrar_canje` (AFTER INSERT) con esa funcion.
--
-- Es idempotente (se puede correr dos veces) y no toca ninguna fila existente.
-- ============================================================================================


-- --------------------------------------------------------------------------------------------
-- 1) EL DISPARADOR DE VALIDACION, SIN EL ALTA DEL CANJE.
--    Se mantiene el nombre y las condiciones del disparador, asi que no hay que tocar nada mas.
--    Todo lo que hacia antes sigue igual, EXCEPTO que ya no intenta escribir el canje.
-- --------------------------------------------------------------------------------------------
create or replace function app_private.validate_payment_request_promotion()
returns trigger
language plpgsql
security definer
set search_path = public, app_private
as $$
declare
  promo_id uuid;
  promo_row public.billing_promotions%rowtype;
  used_count integer;
  maps_url text;
  ya_canjeada boolean;
begin
  promo_id := nullif(new.metadata->>'promotion_id', '')::uuid;
  if promo_id is null then
    return new;
  end if;

  select * into promo_row
  from public.billing_promotions
  where id = promo_id
    and is_active
    and starts_at <= now()
    and (ends_at is null or ends_at >= now());

  if not found then
    raise exception 'La promocion ya no esta activa.';
  end if;

  if promo_row.plan_code <> new.plan_code then
    raise exception 'La promocion no corresponde a este plan.';
  end if;

  -- Altas nuevas: nadie que ya tenga el plan vigente.
  if promo_row.audience = 'new_customers' and exists (
    select 1
    from public.account_entitlements ae
    where ae.owner_id = new.requester_id
      and ae.plan_code = new.plan_code
      and ae.target_type = new.target_type
      and (ae.target_id = new.target_id or ae.target_id is null or new.target_id is null)
      and (ae.expires_at is null or ae.expires_at > now())
  ) then
    raise exception 'Esta promocion es solo para altas nuevas.';
  end if;

  -- Google Maps, para la promo de canchas.
  if promo_row.requires_google_maps then
    maps_url := coalesce(nullif(new.metadata->>'google_maps_url', ''), '');
    if maps_url = '' or maps_url !~* '^https?://(www\.)?(google\.[^/]+/maps|maps\.app\.goo\.gl|goo\.gl/maps)' then
      raise exception 'Para esta promo necesitamos el enlace de Google Maps de la cancha.';
    end if;
  end if;

  -- Cupo global de la promo (para las primeras N canchas, por ejemplo).
  if promo_row.max_redemptions is not null then
    select count(*) into used_count
    from public.payment_requests pr
    where pr.plan_code = promo_row.plan_code
      and pr.metadata->>'promotion_id' = promo_row.id::text
      and pr.status in ('pending_review', 'approved')
      and pr.id <> new.id;

    if used_count >= promo_row.max_redemptions then
      raise exception 'El cupo de esta promocion ya esta completo.';
    end if;
  end if;

  -- ============================ EL CANDADO DEL PRIMER MES (solo validacion) =================
  if promo_row.first_month_only then

    -- (a) UNA VEZ POR CUENTA. Se mira el libro de canjes, que sobrevive a la baja y al
    --     vencimiento. Se ignora el canje de ESTE mismo pago.
    select exists (
      select 1 from public.billing_promotion_redemptions r
      where r.owner_id = new.requester_id
        and r.promotion_id = promo_row.id
        and r.payment_request_id is distinct from new.id
    ) into ya_canjeada;
    if ya_canjeada then
      raise exception 'El descuento de primer mes ya se uso en esta cuenta.';
    end if;

    -- (b) NO ACUMULABLE / NO RENOVABLE. Si la cuenta ya tuvo (o tiene) el plan, no es "el
    --     primer mes": mira TODOS los beneficios, vigentes o vencidos, y los pagos aprobados.
    if exists (
      select 1 from public.account_entitlements ae
      where ae.owner_id = new.requester_id
        and ae.plan_code = new.plan_code
    ) then
      raise exception 'El descuento de primer mes es solo para la primera vez del plan.';
    end if;

    if exists (
      select 1 from public.payment_requests pr
      where pr.requester_id = new.requester_id
        and pr.plan_code = new.plan_code
        and pr.status = 'approved'
        and pr.id <> new.id
    ) then
      raise exception 'El descuento de primer mes es solo para la primera vez del plan.';
    end if;
  end if;
  -- ========================== FIN DEL CANDADO DEL PRIMER MES ================================

  -- OJO, LO QUE **NO** ESTA ACA Y POR QUE: el alta del canje. Antes se hacia en este mismo
  -- disparador, que es BEFORE INSERT, y `new.id` todavia no existia en `payment_requests`, asi
  -- que la clave foranea rebotaba. Ahora lo hace `registrar_canje_promocion` DESPUES del alta.
  return new;
end;
$$;

drop trigger if exists payment_requests_validate_promotion on public.payment_requests;
create trigger payment_requests_validate_promotion
before insert or update of metadata, status on public.payment_requests
for each row execute function app_private.validate_payment_request_promotion();


-- --------------------------------------------------------------------------------------------
-- 2) EL ALTA DEL CANJE, AHORA DESPUES DEL PAGO.
--    Corre AFTER INSERT: cuando llega aca, la fila de `payment_requests` YA EXISTE, asi que
--    `new.id` es valido y la clave foranea se satisface.
--    `on conflict do nothing` sobre el par unico (owner_id, promotion_id) lo mantiene idempotente:
--    dos pagos simultaneos no pueden anotar dos veces la misma promo.
-- --------------------------------------------------------------------------------------------
create or replace function app_private.registrar_canje_promocion()
returns trigger
language plpgsql
security definer
set search_path = public, app_private
as $$
declare
  promo_id uuid;
  promo_row public.billing_promotions%rowtype;
begin
  promo_id := nullif(new.metadata->>'promotion_id', '')::uuid;
  if promo_id is null then
    return new;
  end if;

  -- Solo las promos de primer mes llevan libro de canjes. Las otras (fundadores de cancha, por
  -- ejemplo) no lo necesitan y no se tocan.
  select * into promo_row
  from public.billing_promotions
  where id = promo_id
    and first_month_only;

  if not found then
    return new;
  end if;

  insert into public.billing_promotion_redemptions (owner_id, promotion_id, plan_code, payment_request_id)
  values (new.requester_id, promo_row.id, new.plan_code, new.id)
  on conflict (owner_id, promotion_id) do nothing;

  return new;
end;
$$;

drop trigger if exists payment_requests_registrar_canje on public.payment_requests;
create trigger payment_requests_registrar_canje
after insert on public.payment_requests
for each row execute function app_private.registrar_canje_promocion();


-- --------------------------------------------------------------------------------------------
-- 3) QUE REVISAR DESPUES DE APLICAR (a mano, no por este archivo):
--    - Los dos disparadores tienen que existir:
--        select tgname, tgtype from pg_trigger
--        where tgrelid = 'public.payment_requests'::regclass and not tgisinternal;
--      -> payment_requests_registrar_canje y payment_requests_validate_promotion.
--    - Y ahora SI tiene que poder pagarse con la promo: el alta de un pago con
--      metadata->>'promotion_id' apuntando a la promo de team_pro no debe tirar el error
--      de la clave foranea, y debe dejar una fila en billing_promotion_redemptions.
-- --------------------------------------------------------------------------------------------
