-- Plan Professor PRO: mismo beneficio que Cancha PRO, aplicado al profesor.
-- Migracion separada por la misma razon que el rol: el valor no puede usarse
-- en la transaccion que lo crea.

alter type public.billing_plan_code add value if not exists 'professor_pro';
