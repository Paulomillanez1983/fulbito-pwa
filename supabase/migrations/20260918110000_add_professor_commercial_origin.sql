-- Origen comercial del torneo incluido por un profesor.
--
-- `tournaments.commercial_origin` es un enum de Postgres
-- (public.tournament_commercial_origin), no texto libre. Sin este valor, la
-- politica RLS que permite al profesor crear torneos incluidos falla al crearse
-- y, aunque se forzara, la base rechazaria el INSERT del torneo.
--
-- El numero de esta migracion es anterior a 120000 a proposito: los tres valores
-- de enum tienen que existir antes de 20260918120002_add_professors_actor.sql,
-- que es el archivo que los usa en politicas y triggers.
--
-- Va separada porque un valor de enum recien agregado no puede usarse dentro de
-- la misma transaccion que lo crea.

alter type public.tournament_commercial_origin add value if not exists 'professor_pro_included';
