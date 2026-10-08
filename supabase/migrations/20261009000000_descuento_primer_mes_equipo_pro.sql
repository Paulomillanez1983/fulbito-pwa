-- ============================================================================================
-- EL 50% DEL PRIMER MES DE EQUIPO PRO, Y SU CANDADO (09/10/2026)
-- ============================================================================================
--
-- DECISION DEL DUENO, TEXTUAL:
--   "no vamos a aplicar equipos gratis. Vamos a aplicar un 50% de descuento el primer mes, para que
--    no nos quedemos sin ingreso y que tampoco agarren todo gratis, porque se van a crear 50 mails
--    para conseguir todo gratis. Aunque sea que paguen el 50%, nosotros el primer mes con eso
--    cubrimos gastos."
--
-- LA REGLA, ENTERA:
--   1. 50% de descuento sobre el precio de lista de Equipo Pro.
--   2. SOLO el primer mes.
--   3. UNA SOLA VEZ POR CUENTA.
--   4. NO renovable y NO acumulable: ni dar de baja y volver a entrar la reactiva.
--   5. Si el descuento no esta, se paga el precio liso. El precio liso NUNCA desaparece de la pantalla
--      (se muestra tachado al lado): es el ancla que sostiene el 17.999 para el segundo mes.
--
-- QUE HACE ESTE ARCHIVO, Y QUE NO TOCA.
--   No se aplica aca desde la sesion que lo escribio: lo aplica el dueno. Es idempotente (se puede
--   correr dos veces) y NO toca ninguna fila existente salvo el disparador de validacion, que se
--   REEMPLAZA (create or replace) conservando todas sus reglas anteriores.
--
--   Reusa TODO lo que ya existia: la tabla `billing_promotions`, `mergePaymentPlans`, el disparador
--   `validate_payment_request_promotion` y el circuito de `payment_requests`. Lo UNICO nuevo son:
--     - una columna `first_month_only` en `billing_promotions`;
--     - una tabla `billing_promotion_redemptions` para el "una vez por cuenta";
--     - la promo sembrada;
--     - las dos reglas nuevas dentro del disparador (candado de primera vez + registro del canje).
--
-- POR QUE HACE FALTA UNA TABLA (y no alcanza con `audience = 'new_customers'`).
--   La regla vieja de "altas nuevas" solo mira beneficios VIGENTES: alguien puede dar de baja Equipo
--   Pro (o dejar que venza), volver a entrar y el chequeo volveria a decir "nuevo". Eso es exactamente
--   lo que el dueno quiere impedir ("nada de dar de baja y volver a entrar para que se reactive"). La
--   tabla de canjes guarda el uso PARA SIEMPRE, aunque el beneficio venza o se cancele.
-- ============================================================================================


-- --------------------------------------------------------------------------------------------
-- 1) LA MARCA QUE DISTINGUE LA PROMO DE PRIMER MES DE LA DE FUNDADORES.
--    La promo de fundadores de cancha es 3 meses gratis + % de renovacion; esta es 50% un mes y listo.
--    Sin esta bandera, las dos se verian iguales en la tarjeta.
-- --------------------------------------------------------------------------------------------
alter table public.billing_promotions
  add column if not exists first_month_only boolean not null default false;


-- --------------------------------------------------------------------------------------------
-- 2) EL LIBRO DE CANJES: UNA FILA POR (CUENTA, PROMO). Es el "una vez por cuenta" de verdad.
--    `on conflict do nothing` sobre el par unico la vuelve idempotente: dos pagos simultaneos no
--    pueden canjear dos veces la misma promo.
-- --------------------------------------------------------------------------------------------
create table if not exists public.billing_promotion_redemptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  promotion_id uuid not null references public.billing_promotions(id) on delete cascade,
  plan_code public.billing_plan_code not null,
  payment_request_id uuid references public.payment_requests(id) on delete set null,
  redeemed_at timestamptz not null default now(),
  constraint billing_promotion_redemptions_once_per_account unique (owner_id, promotion_id)
);

create index if not exists billing_promotion_redemptions_owner_idx
on public.billing_promotion_redemptions(owner_id, promotion_id);

alter table public.billing_promotion_redemptions enable row level security;

-- La cuenta ve sus propios canjes y el admin ve todos. NO hay politica de INSERT/UPDATE/DELETE: el
-- canje lo escribe UNICAMENTE el disparador (security definer). Asi nadie puede "borrarse" el candado.
drop policy if exists "owners and admins can read promotion redemptions" on public.billing_promotion_redemptions;
create policy "owners and admins can read promotion redemptions"
on public.billing_promotion_redemptions for select
to authenticated
using (owner_id = (select auth.uid()) or app_private.has_role('admin'));


-- --------------------------------------------------------------------------------------------
-- 3) LA PROMO SEMBRADA: 50% para Equipo Pro, SOLO altas nuevas, NO renovable.
--    `discount_value = 50` es un PORCENTAJE: el precio final NO se escribe a mano en ningun lado,
--    `mergePaymentPlans` lo calcula del precio real de `billing_plan_settings` (hoy 17.999 -> 8.999).
--    Idempotente: solo inserta si todavia no hay una promo de primer mes para team_pro.
-- --------------------------------------------------------------------------------------------
insert into public.billing_promotions (
  plan_code, title, badge, description,
  discount_type, discount_value, applies_to_renewals, is_active,
  starts_at, ends_at, max_redemptions, free_months, first_month_only, audience
)
select
  'team_pro'::public.billing_plan_code,
  '50% el primer mes',
  'Descuento primer mes',
  'Para equipos nuevos: la primera mensualidad de Equipo Pro sale al 50%. Una sola vez por cuenta, no se renueva.',
  'percent', 50, false, true,
  now(), null, null, 0, true, 'new_customers'
where not exists (
  select 1 from public.billing_promotions
  where plan_code = 'team_pro' and first_month_only
);


-- --------------------------------------------------------------------------------------------
-- 4) EL DISPARADOR, CON LAS DOS REGLAS NUEVAS.
--    Se REEMPLAZA la funcion conservando TODAS las reglas que ya tenia (activa, plan correcto,
--    altas nuevas, Google Maps, cupo global) y se agregan las del primer mes. El nombre y el disparador
--    son los mismos, asi que no hay que tocar nada mas.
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

  -- (REGLA QUE YA EXISTIA) Altas nuevas: nadie que ya tenga el plan vigente.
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

  -- (REGLA QUE YA EXISTIA) Google Maps, para la promo de canchas.
  if promo_row.requires_google_maps then
    maps_url := coalesce(nullif(new.metadata->>'google_maps_url', ''), '');
    if maps_url = '' or maps_url !~* '^https?://(www\.)?(google\.[^/]+/maps|maps\.app\.goo\.gl|goo\.gl/maps)' then
      raise exception 'Para esta promo necesitamos el enlace de Google Maps de la cancha.';
    end if;
  end if;

  -- (REGLA QUE YA EXISTIA) Cupo global de la promo (para las primeras N canchas, por ejemplo).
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

  -- ============================ NUEVO: EL CANDADO DEL PRIMER MES ============================
  if promo_row.first_month_only then

    -- (a) UNA VEZ POR CUENTA. Se mira el LIBRO DE CANJES, que sobrevive a la baja y al vencimiento.
    --     Se ignora el canje de ESTE mismo pago: en un UPDATE de la misma fila no puede rebotar.
    select exists (
      select 1 from public.billing_promotion_redemptions r
      where r.owner_id = new.requester_id
        and r.promotion_id = promo_row.id
        and r.payment_request_id is distinct from new.id
    ) into ya_canjeada;
    if ya_canjeada then
      raise exception 'El descuento de primer mes ya se uso en esta cuenta.';
    end if;

    -- (b) NO ACUMULABLE / NO RENOVABLE. Si la cuenta ya tuvo (o tiene) el plan, no es "el primer mes":
    --     mira TODOS los beneficios, vigentes o vencidos, y los pagos ya aprobados.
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

    -- (c) SE ANOTA EL CANJE. Solo en el alta (no en cada UPDATE) y sin pisar un canje previo.
    if tg_op = 'INSERT' then
      insert into public.billing_promotion_redemptions (owner_id, promotion_id, plan_code, payment_request_id)
      values (new.requester_id, promo_row.id, new.plan_code, new.id)
      on conflict (owner_id, promotion_id) do nothing;
    end if;
  end if;
  -- ========================== FIN DEL CANDADO DEL PRIMER MES ================================

  return new;
end;
$$;

-- El disparador ya existia con este nombre y estas condiciones; se recrea por claridad (idempotente).
drop trigger if exists payment_requests_validate_promotion on public.payment_requests;
create trigger payment_requests_validate_promotion
before insert or update of metadata, status on public.payment_requests
for each row execute function app_private.validate_payment_request_promotion();


-- --------------------------------------------------------------------------------------------
-- 5) LISTO. QUE REVISAR DESPUES DE APLICAR (a mano, no por este archivo):
--    - `select plan_code, title, badge, discount_value, first_month_only from public.billing_promotions
--        where plan_code = 'team_pro';`  -> una fila, 50, first_month_only = true.
--    - En la app: Equipo Pro debe mostrar "$ 17.999" tachado + "50% el primer mes" + "$ 8.999 / mes".
--    - Un segundo intento de la misma cuenta debe fallar con "El descuento de primer mes ya se uso".
-- --------------------------------------------------------------------------------------------
