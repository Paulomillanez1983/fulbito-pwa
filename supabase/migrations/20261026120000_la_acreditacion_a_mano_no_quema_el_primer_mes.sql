-- ============================================================================================
-- LA ACREDITACION A MANO NO ES UN USO DEL DESCUENTO (26/10/2026)
-- ============================================================================================
--
-- MEDIDO, con una cuenta nueva real (`appsdev169@gmail.com`):
--   Vio Equipo Pro a $ 17.999 con el 50% del primer mes ($ 9.000). Despues de que el club se lo
--   acreditara a mano en cero, el MISMO asistente paso a $ 17.999 con "Ya usaste el descuento del
--   primer mes". Nadie pago nada: el regalo le quemo el descuento comercial.
--
-- POR QUE: el alta manual escribe un pago aprobado en cero (`payment_provider = 'manual'`) y despues
--   entrega por el camino normal, o sea que tambien deja su fila en `account_entitlements`. El candado
--   miraba "cualquier beneficio del plan" y "cualquier pago aprobado del plan", sin distinguir origen.
--
-- QUE CAMBIA: las dos comprobaciones ignoran lo que nacio de un pago manual. El candado del dueno
--   -una vez por cuenta, no renovable- sigue intacto para lo que la cuenta PAGO. El criterio es uno
--   solo: `payment_provider = 'manual'`. No se mira el monto, porque hay planes de $0 legitimos
--   (Cancha destacada para fundadores).
--
-- ESTADO VERIFICADO ANTES DE APLICAR (26/10/2026, contra la base de produccion):
--   - La funcion viva era identica a `20261010150000_la_promo_la_toma_el_intento_mas_nuevo_al_validar`
--     (ultima que la definio; ninguna posterior la toco). Esta version solo agrega las exclusiones.
--   - `payment_provider` existe, NOT NULL, y 'manual' es un valor en uso (13 team_pro + 2
--     featured_venue aprobados a mano).
--   - Se usa `create or replace trigger` (Postgres 14+) para no dejar una ventana sin candado entre
--     el drop y el create.
--
-- ORDEN: esto va ANTES del codigo de `lib/payments.ts`. Aplicado solo no cambia nada visible.
-- ============================================================================================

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
  -- 26/10/2026: un beneficio acreditado a mano no convierte a la persona en cliente previo.
  if promo_row.audience = 'new_customers' and exists (
    select 1
    from public.account_entitlements ae
    where ae.owner_id = new.requester_id
      and ae.plan_code = new.plan_code
      and ae.target_type = new.target_type
      and (ae.target_id = new.target_id or ae.target_id is null or new.target_id is null)
      and (ae.expires_at is null or ae.expires_at > now())
      and not exists (
        select 1 from public.payment_requests mp
        where mp.id = ae.source_payment_request_id
          and mp.payment_provider = 'manual'
      )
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

  -- ============================ EL CANDADO DEL PRIMER MES ================================
  if promo_row.first_month_only then

    -- (a) UNA VEZ POR CUENTA: manda el intento mas nuevo (10/10/2026). Sin cambios.
    select exists (
      select 1
      from public.billing_promotion_redemptions r
      join public.payment_requests pr on pr.id = r.payment_request_id
      where r.owner_id = new.requester_id
        and r.promotion_id = promo_row.id
        and r.payment_request_id is distinct from new.id
        and (
          pr.status::text = 'approved'
          or coalesce(pr.created_at, '-infinity'::timestamptz) >= coalesce(new.created_at, now())
        )
    ) into ya_canjeada;
    if ya_canjeada then
      raise exception 'El descuento de primer mes ya se uso en esta cuenta.';
    end if;

    -- (b) NO ACUMULABLE / NO RENOVABLE: si la cuenta ya tuvo el plan, no es "el primer mes".
    -- 26/10/2026: se excluye el beneficio que salio de una acreditacion a mano.
    if exists (
      select 1 from public.account_entitlements ae
      where ae.owner_id = new.requester_id
        and ae.plan_code = new.plan_code
        and not exists (
          select 1 from public.payment_requests mp
          where mp.id = ae.source_payment_request_id
            and mp.payment_provider = 'manual'
        )
    ) then
      raise exception 'El descuento de primer mes es solo para la primera vez del plan.';
    end if;

    -- (b2) Lo mismo con los pagos aprobados: el pago manual no es un uso.
    if exists (
      select 1 from public.payment_requests pr
      where pr.requester_id = new.requester_id
        and pr.plan_code = new.plan_code
        and pr.status = 'approved'
        and pr.id <> new.id
        and pr.payment_provider is distinct from 'manual'
    ) then
      raise exception 'El descuento de primer mes es solo para la primera vez del plan.';
    end if;
  end if;
  -- ========================== FIN DEL CANDADO DEL PRIMER MES ============================

  return new;
end;
$$;

create or replace trigger payment_requests_validate_promotion
before insert or update of metadata, status on public.payment_requests
for each row execute function app_private.validate_payment_request_promotion();
