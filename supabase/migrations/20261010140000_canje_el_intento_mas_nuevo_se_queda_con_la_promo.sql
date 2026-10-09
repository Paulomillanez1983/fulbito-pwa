-- ============================================================================================
-- UN INTENTO A MEDIAS NO PUEDE DEJARTE SIN PODER VOLVER A INTENTAR (10/10/2026)
-- ============================================================================================
--
-- QUE DIJO EL DUENO, TEXTUAL: "Verifica por que la primera vez que lo hice si funciono y despues
-- cree otro equipo y no funciono." Y despues: "Fijate la experiencia del usuario."
--
-- LO QUE PASO, CON LOS DATOS DE PRODUCCION (leidos en la base, no supuestos).
--   Su cuenta es `0d0222d5-3461-4bc9-a26f-f27cd6209a28`. Tiene 5 equipos (Arguello, Lbc, Hbh, Vxn,
--   Jdkd) y **NINGUN** Equipo Pro activado. Los dos intentos de pago de hoy:
--
--     13:54:30  pedido 8a067e08  -> cancelled        (el que ya limpiamos)
--     14:25:03  pedido 5f9cff8b  -> checkout_pending  <-- el del SEGUNDO equipo
--
--   El canje vigente apunta al segundo: el intento del segundo equipo creo el pedido, anoto el canje
--   y quedo en `checkout_pending`. Y como la regla del "una vez por cuenta" mira el libro de canjes,
--   **ese intento a medias le bloqueaba el descuento a cualquier intento nuevo**. Primera vez: anduvo.
--   Segunda: el intento anterior la tenia tomada.
--
-- DOS DEFECTOS, LOS DOS MISMOS:
--   1. El canje de un pedido que NO se aprobo pero sigue vivo (`checkout_pending`, `pending_review`)
--      no se soltaba nunca. Un intento abandonado retenia la promo para siempre.
--   2. La regla de soltar miraba "todo lo que no sea pending_review ni approved es muerte", y
--      `checkout_pending` **es un estado vivo**. Con esa lista, un simple cambio de estado a
--      `checkout_pending` habria borrado el canje de un intento legitimo.
--
-- LA REGLA, AHORA, CLARA Y COMPLETA.
--   - VIVO  = `checkout_pending`, `pending_review`, `approved`. MUERTO = `cancelled`, `rejected`.
--     Se enumeran los MUERTOS, no los vivos: asi un estado nuevo no se interpreta como muerte por
--     olvido, que es como se rompio antes.
--   - UNO SOLO TOMA LA PROMO, Y ES EL ULTIMO. Al crear un pedido nuevo con la promo, se sueltan los
--     canjes anteriores de esa cuenta para esa promo **que no esten aprobados**. El intento mas
--     reciente es el que manda: es el que el usuario esta haciendo AHORA.
--   - APROBADO = PARA SIEMPRE. Un canje de un pedido aprobado no se suelta nunca. Eso es la regla
--     del dueno: "una sola vez por cuenta, no renovable".
--   - MUERTO = SE SUELTA. Si el pedido se cancela o se rechaza, la promo vuelve a estar disponible.
-- ============================================================================================


create or replace function app_private.registrar_canje_promocion()
returns trigger
language plpgsql
security definer
set search_path = public, app_private
as $$
declare
  promo_id uuid;
  promo_row public.billing_promotions%rowtype;
  estado text;
begin
  /*
   * AL MORIR EL PEDIDO, SE LIBERA LA PROMO.
   * Los estados MUERTOS se enumeran a proposito. Si manana aparece un estado nuevo, se lo trata como
   * vivo (se conserva el canje) en vez de soltarlo por no figurar en una lista.
   */
  if tg_op = 'UPDATE' then
    estado := new.status::text;
    if estado = 'cancelled' or estado = 'rejected' then
      delete from public.billing_promotion_redemptions
      where payment_request_id = new.id;
    end if;
    return new;
  end if;

  promo_id := nullif(new.metadata->>'promotion_id', '')::uuid;
  if promo_id is null then
    return new;
  end if;

  select * into promo_row
  from public.billing_promotions
  where id = promo_id
    and first_month_only;

  if not found then
    return new;
  end if;

  /*
   * EL INTENTO MAS NUEVO SE QUEDA CON LA PROMO (el arreglo de hoy).
   * Se sueltan los canjes anteriores de esta cuenta para esta promo **siempre que no esten
   * aprobados**: un intento abandonado o en curso no puede dejar al usuario sin poder reintentar.
   * El `delete` va ANTES del `insert` porque el indice unico (owner_id, promotion_id) haria que el
   * `on conflict do nothing` descartara el canje nuevo si todavia estuviera el viejo.
   */
  delete from public.billing_promotion_redemptions r
  using public.payment_requests pr
  where r.owner_id = new.requester_id
    and r.promotion_id = promo_row.id
    and r.payment_request_id is distinct from new.id
    and pr.id = r.payment_request_id
    and pr.status::text <> 'approved';

  insert into public.billing_promotion_redemptions (owner_id, promotion_id, plan_code, payment_request_id)
  values (new.requester_id, promo_row.id, new.plan_code, new.id)
  on conflict (owner_id, promotion_id) do nothing;

  return new;
end;
$$;

drop trigger if exists payment_requests_registrar_canje on public.payment_requests;
create trigger payment_requests_registrar_canje
after insert or update of status on public.payment_requests
for each row execute function app_private.registrar_canje_promocion();


-- --------------------------------------------------------------------------------------------
-- LA LIMPIEZA: canjes colgados de pedidos MUERTOS (cancelados o rechazados).
-- Esto es lo que le devuelve la promo al dueno en el caso que reporto.
-- --------------------------------------------------------------------------------------------
delete from public.billing_promotion_redemptions r
using public.payment_requests pr
where pr.id = r.payment_request_id
  and (pr.status::text = 'cancelled' or pr.status::text = 'rejected');


-- --------------------------------------------------------------------------------------------
-- QUE REVISAR DESPUES DE APLICAR (a mano, no por este archivo):
--   - No tiene que quedar ningun canje de un pedido muerto:
--       select r.id, r.owner_id, r.payment_request_id, pr.status
--       from public.billing_promotion_redemptions r
--       join public.payment_requests pr on pr.id = r.payment_request_id
--       where pr.status::text in ('cancelled','rejected');
--     -> 0 filas.
--   - El canje vivo que queda es el del ULTIMO intento (`5f9cff8b`, checkout_pending). Con la regla
--     nueva, si el dueno vuelve a intentar, ese se suelta solo y el intento nuevo toma la promo.
--   - Y el disparador escucha altas y cambios de estado:
--       select tgname from pg_trigger where tgrelid = 'public.payment_requests'::regclass
--       and tgname = 'payment_requests_registrar_canje';
-- --------------------------------------------------------------------------------------------
