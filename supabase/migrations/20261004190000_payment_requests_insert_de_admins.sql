-- ACREDITAR A MANO: los admins pueden crear un pago a nombre de otra persona.
--
-- QUE FALTABA
--
-- El formulario de acreditacion del panel crea un pago en `payment_requests` a nombre de OTRA persona:
-- `requester_id` es la persona elegida, no el admin que acredita. Y la unica politica de INSERT que habia
-- era la de los pagos propios:
--
--   "users can create own payment requests" ... with check (requester_id = auth.uid())
--
-- Con la sesion del admin eso no se cumple nunca -el id del admin no es el de la persona acreditada-, asi
-- que el panel devolvia, con el error a la vista:
--
--   new row violates row-level security policy for table "payment_requests"
--
-- y ninguna acreditacion a mano podia entrar. Y de ahi cuelga toda la cadena: sin poder acreditar no hay
-- Equipo Pro; sin Equipo Pro no hay fotos de jugador; y sin fotos, ni la ficha del jugador ni la card del
-- gol las pueden mostrar (queda la inicial, ese "P" gigante).
--
-- POR QUE ES COHERENTE Y NO AGREGA UN PERMISO NUEVO
--
-- Las otras dos politicas de esta MISMA tabla ya dejan actuar a los admins con la misma funcion:
--
--   - "users and admins can read payment requests"   -> app_private.has_role('admin'::app_role)
--   - "admins or owners can update payment requests" -> app_private.has_role('admin'::app_role)
--
-- Faltaba unicamente el alta. Esto completa el patron que ya existia: no ensancha nada, no crea permisos
-- nuevos y no toca ninguna politica existente (las politicas se suman con OR, no se reemplazan).
--
-- Las funciones de rol ya existen: app_private.has_role(...) y el tipo app_role. Aca no se crea nada.
--
-- Verificado antes de escribir esta migracion: la tabla tenia 3 politicas y NINGUNA de INSERT para admins.

drop policy if exists "admins can create payment requests for others" on public.payment_requests;

create policy "admins can create payment requests for others"
on public.payment_requests
for insert
to authenticated
with check (app_private.has_role('admin'::app_role));
