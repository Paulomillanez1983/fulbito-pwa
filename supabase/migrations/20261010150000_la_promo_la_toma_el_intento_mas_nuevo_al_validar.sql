-- ============================================================================================
-- EL INTENTO VIEJO A MEDIAS NO PUEDE FRENAR EL REINTENTO: FALTA LA OTRA MITAD (10/10/2026)
-- ============================================================================================
--
-- QUE FALTABA, Y POR QUE NO ALCANZABA CON LO ANTERIOR.
--   La migracion anterior hizo que el canje lo tome SIEMPRE el intento mas nuevo, soltando los
--   canjes viejos que no esten aprobados. Pero esa parte corre en el disparador **AFTER INSERT**,
--   y la validacion de la promo corre en el disparador **BEFORE INSERT**. El orden real es:
--
--       1) BEFORE INSERT  -> valida. Lee el libro de canjes. Ve el canje del intento viejo
--                            (`5f9cff8b`, en `checkout_pending`) y **corta el pago nuevo**.
--       2) AFTER INSERT   -> recien aca se soltaria el canje viejo... pero nunca se llega.
--
--   O sea: el dueno volvia a intentar con su segundo equipo y lo volvia a rebotar el mismo intento
--   abandonado. El arreglo de la regla estaba, pero llegaba tarde.
--
-- QUE HACE ESTE ARCHIVO.
--   La validacion del candado "una vez por cuenta" ahora **ignora los canjes que no estan
--   aprobados y son de un intento anterior**. Es la misma idea que la migracion anterior, aplicada
--   en el momento en que hace falta: **el intento mas nuevo es el que manda**, porque es el que el
--   usuario esta haciendo ahora.
--
--   Lo que sigue igual, y es lo que importa:
--     - Un canje de un pago **APROBADO** bloquea para siempre. Ahi esta la regla del dueno:
--       "una sola vez por cuenta, no renovable".
--     - Un pago aprobado de ese plan en esa cuenta tambien bloquea (la otra mitad del candado).
--     - Un derecho de Equipo Pro vigente bloquea.
--     - El indice unico (owner_id, promotion_id) sigue impidiendo dos canjes de la misma promo.
--
--   Y con esto el segundo equipo del dueno **si puede pagar**: su unico canje es el de un intento
--   que nunca se aprobo, asi que la validacion lo deja pasar, ese intento viejo se suelta solo, y
--   el intento nuevo se queda con la promo. Que es exactamente lo que corresponde: el nunca uso
--   el descuento.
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

  -- ============================ EL CANDADO DEL PRIMER MES ====================================
  if promo_row.first_month_only then

    /*
     * (a) UNA VEZ POR CUENTA - Y AHORA EL INTENTO MAS NUEVO ES EL QUE MANDA (10/10/2026).
     *
     * Antes alcanzaba con ignorar el canje de ESTE mismo pago. Alcanzaba mientras el canje se
     * soltara a tiempo, y no se soltaba: un `checkout_pending` abandonado dejaba al dueno sin poder
     * reintentar (ver la cabecera de este archivo).
     *
     * Ahora, ademas de ignorar el canje de este mismo pago, se ignora el de cualquier intento
     * ANTERIOR que no este aprobado: un pago que todavia no se aprobo no es un uso. Lo que bloquea
     * de verdad es un canje APROBADO, que no se ignora nunca.
     *
     * `coalesce` en la comparacion de fechas: si por lo que fuera falta `created_at`, se prefiere
     * contar el canje (bloquear) antes que regalar el descuento.
     */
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

  return new;
end;
$$;

drop trigger if exists payment_requests_validate_promotion on public.payment_requests;
create trigger payment_requests_validate_promotion
before insert or update of metadata, status on public.payment_requests
for each row execute function app_private.validate_payment_request_promotion();


-- --------------------------------------------------------------------------------------------
-- QUE REVISAR DESPUES DE APLICAR (a mano, no por este archivo):
--   - Que las dos funciones existan:
--       select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--       where n.nspname = 'app_private'
--         and p.proname in ('validate_payment_request_promotion','registrar_canje_promocion');
--     -> las dos.
--   - Y la prueba de verdad: el dueno tiene que poder iniciar un pago con la promo desde su
--     segundo equipo, y esa fila nueva tiene que quedar en `payment_requests` con su
--     `promotion_id` y `monthly_amount = 9000` (el primer mes con el 50%), sin el error
--     "El descuento de primer mes ya se uso en esta cuenta."
-- --------------------------------------------------------------------------------------------
