-- =====================================================================================
-- LA IDENTIDAD DE REPLICA, PARA QUE LOS BORRADOS LLEGUEN
-- =====================================================================================
--
-- Medido en produccion, con una suscripcion de Realtime autenticada sobre
-- `user_notifications` y las tres operaciones sobre la misma fila:
--
--   INSERT -> llega
--   UPDATE -> llega
--   DELETE -> NO llega nunca
--
-- POR QUE
--
-- En Postgres, con `replica identity` en su valor por defecto (DEFAULT), el registro de WAL
-- de un DELETE lleva SOLO la clave primaria. Para entregar un cambio, Realtime tiene que
-- evaluar el filtro del canal (`user_id=eq.<uid>`) y la politica de fila
-- (`user_id = auth.uid()`) contra el registro viejo. Sin `user_id` en ese registro no puede
-- decidir si el aviso era de esa persona, asi que lo descarta EN SILENCIO: ni error, ni
-- aviso, nada.
--
-- QUE SE ROMPE SIN ESTO
--
-- Un aviso que se oculta o se borra desde otro dispositivo queda visible en el primero, y
-- como el aviso en la app no se toca a mano, se queda ahi hasta que alguien recargue. En un
-- sistema donde el mismo aviso se mira desde el telefono y desde la computadora, eso es un
-- dato que miente.
--
-- COSTO
--
-- Mas volumen de WAL en esta tabla (es chica: cientos de filas). Nada mas. La politica de
-- fila se sigue aplicando: `replica identity full` hace viajar el registro viejo completo
-- hacia adentro de la base, no hacia los demas usuarios.
-- =====================================================================================

begin;

alter table public.user_notifications replica identity full;

commit;
