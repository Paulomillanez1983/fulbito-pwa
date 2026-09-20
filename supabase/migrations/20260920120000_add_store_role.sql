-- Rol de autoservicio para las tiendas.
--
-- Va en un archivo aparte a proposito: Postgres no deja USAR un valor de enum
-- nuevo en la misma transaccion en que se agrega, y el SQL Editor corre cada
-- script como una transaccion. Mismo motivo por el que existe
-- 20260918120000_add_professor_role.sql.

alter type public.app_role add value if not exists 'store';
