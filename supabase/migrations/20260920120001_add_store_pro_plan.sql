-- Plan pago de las tiendas.
--
-- Aparte por el mismo motivo que el rol: el enum no se puede usar en la misma
-- transaccion en que se agrega.

alter type public.billing_plan_code add value if not exists 'store_pro';
