-- Profesor: actor de autoservicio, en paralelo a dueno de cancha.
-- Va en su propia migracion porque un valor de enum recien agregado no puede
-- usarse dentro de la misma transaccion que lo crea.

alter type public.app_role add value if not exists 'professor';
