-- ============================================================================================
-- UN PAGO QUE SE CAE NO PUEDE QUEMAR LA PROMO DEL PRIMER MES (10/10/2026)
-- ============================================================================================
--
-- QUE PASO, Y COMO SE DESCUBRIO.
--   El dueno intento pagar Equipo Pro con la promo del 50% y la app le respondio que el descuento
--   "ya se uso en esta cuenta", cuando el NUNCA lo uso. Los datos que lo prueban, leidos en
--   produccion:
--
--     billing_promotion_redemptions -> 1 fila
--       owner_id           = 0d0222d5-3461-4bc9-a26f-f27cd6209a28
--       promotion_id       = d22feb28-726c-4bf2-bb7d-54f3186651bd  (la promo del 50%)
--       payment_request_id = 8a067e08-f2ee-4021-9f1c-078544e36bc1
--
--     payment_requests -> ese pedido 8a067e08 esta en estado **cancelled**
--
--   O sea: se creo el pedido, el disparador anoto el canje, el pedido se CANCELO... y el canje quedo
--   anotado igual. Desde ahi, esa cuenta no puede volver a usar la promo. NUNCA. Por un intento que
--   no se pago.
--
-- LA CAUSA.
--   `app_private.registrar_canje_promocion()` (de la migracion anterior) anotaba el canje y no lo
--   sacaba nunca mas. La regla del dueno es "una sola vez por cuenta" pensando en alguien que LA USO;
--   un pago cancelado, rechazado o que nunca se completo no es un uso. Es un intento.
--
-- LA REGLA, AHORA, ENTERA Y EXPLICITA.
--   - El canje se anota cuando se crea el pedido (asi dos pedidos simultaneos no pueden usar la misma
--     promo dos veces, que era el motivo original de anotarlo temprano).
--   - MIENTRAS el pedido este vivo -`pending_review` o `approved`- el canje se mantiene: la promo
--     esta TOMADA por ese intento.
--   - Si el pedido MUERE -`cancelled`, `rejected`, o cualquier estado que no sea uno de los dos
--     vivos- el canje se BORRA y la promo vuelve a estar disponible para esa cuenta.
--   - Si el pedido se aprueba, el canje queda para siempre: eso es "una sola vez por cuenta".
--
--   Se conserva todo lo demas: solo aplica a las promos con `first_month_only`, y el indice unico
--   `(owner_id, promotion_id)` sigue impidiendo dos canjes de la misma promo por la misma cuenta.
--
-- INCLUYE LA LIMPIEZA DE LO QUE QUEDO MAL. El canje de la fila cancelada se borra con este mismo
--   archivo (ver el final): es el residuo del defecto, y con la regla nueva el sistema lo habria
--   borrado solo. Es idempotente: si ya no esta, no hace nada.
-- ============================================================================================


-- --------------------------------------------------------------------------------------------
-- 1) EL ALTA DEL CANJE, CON LAS DOS CARAS: anota al nacer, libera al morir.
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
  estado text;
begin
  promo_id := nullif(new.metadata->>'promotion_id', '')::uuid;

  /*
   * AL MORIR EL PEDIDO, SE LIBERA LA PROMO.
   * Se mira en los dos sentidos para que no se escape ningun caso: si el pedido murio, se borra el
   * canje de ESTE pedido. Un UPDATE que no sea de estado no llega aca (el disparador escucha
   * `update of status`).
   */
  if tg_op = 'UPDATE' then
    estado := new.status::text;
    if estado is distinct from 'pending_review' and estado is distinct from 'approved' then
      delete from public.billing_promotion_redemptions
      where payment_request_id = new.id;
    end if;
    return new;
  end if;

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

-- El disparador ahora tambien escucha los cambios de estado: es donde se libera la promo.
drop trigger if exists payment_requests_registrar_canje on public.payment_requests;
create trigger payment_requests_registrar_canje
after insert or update of status on public.payment_requests
for each row execute function app_private.registrar_canje_promocion();


-- --------------------------------------------------------------------------------------------
-- 2) LA LIMPIEZA DEL RESIDUO: los canjes cuyos pedidos ya estan muertos.
--    Esto es lo que le devuelve la promo al dueno. Se apoya en la regla nueva, asi que no es un
--    parche a mano: es la misma regla aplicada a lo que quedo mal.
-- --------------------------------------------------------------------------------------------
delete from public.billing_promotion_redemptions r
using public.payment_requests pr
where pr.id = r.payment_request_id
  and pr.status::text is distinct from 'pending_review'
  and pr.status::text is distinct from 'approved';


-- --------------------------------------------------------------------------------------------
-- 3) QUE REVISAR DESPUES DE APLICAR (a mano, no por este archivo):
--    - No tiene que quedar ningun canje cuyo pedido este cancelado o rechazado:
--        select r.id, r.owner_id, r.payment_request_id, pr.status
--        from public.billing_promotion_redemptions r
--        join public.payment_requests pr on pr.id = r.payment_request_id
--        where pr.status::text not in ('pending_review','approved');
--      -> 0 filas.
--    - Y el disparador tiene que escuchar las dos cosas:
--        select tgname from pg_trigger where tgrelid = 'public.payment_requests'::regclass
--        and tgname = 'payment_requests_registrar_canje';
-- --------------------------------------------------------------------------------------------
