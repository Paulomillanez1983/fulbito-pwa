-- EL CLUB PUEDE CREAR SU TORNEO GRATIS: LA PUERTA DE ENTRADA.
--
-- POR QUE HACE FALTA, ADEMAS DEL VALOR DE ENUM (20261013000000).
--
-- Las politicas de INSERT de `tournaments` enumeran los origenes permitidos a una cuenta con sesion:
--   * "authenticated can create commercial tournaments" -> `paid_tournament_pro` + `pending_payment`;
--     o `venue_pro_included` + `active` con Cancha PRO; o admin.
--   * "professor pro owners can create included tournaments" -> `professor_pro_included` + `active` con
--     Professor PRO.
-- Ninguna cubre el caso nuevo: el dueno de la ficha del club creando un torneo `club_included` +
-- `active` SIN ser admin. Sin esta politica, el INSERT lo rechaza RLS -el error opaco "new row violates
-- row-level security policy"-, aunque el codigo de la ruta este bien. Esta sin la migracion el torneo de
-- club rompe en produccion, y por eso el SQL va antes que el deploy.
--
-- ES ADITIVA Y ACOTADA. En Postgres las politicas permisivas se suman con OR, asi que las de arriba
-- siguen valiendo igual: no se toca ninguna. La nueva SOLO deja a la cuenta crear un torneo a nombre de
-- UNA ficha que es suya y que agrupa equipos (`app_private.es_mi_club`, el mismo conjunto que el codigo:
-- institucion, escuela, club). No deja emitir `admin_grant`, ni el torneo de una federacion o una liga,
-- ni uno de una ficha ajena.
--
-- IDEMPOTENTE: se puede correr dos veces.
--
-- ORDEN DE DESPLIEGUE: se aplica ANTES del codigo, junto con
-- 20261013000000_add_club_commercial_origin.sql.

drop policy if exists "club owners can create club tournaments" on public.tournaments;
create policy "club owners can create club tournaments"
on public.tournaments for insert
to authenticated
with check (
  organizer_id = (select auth.uid())
  and organization_id is not null
  and commercial_origin = 'club_included'
  and commercial_status = 'active'
  and (select app_private.es_mi_club(organization_id))
);
