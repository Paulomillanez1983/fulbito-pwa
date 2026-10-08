-- BORRAR UN EQUIPO, Y QUITAR A UN JUGADOR DEL PLANTEL.
--
-- Los dos pedidos salieron juntos porque son la misma clase de cosa: una baja que la app intenta y la base
-- ignora EN SILENCIO. Sin la politica, Postgres NO da error, NO borra, y la fila sigue ahi. El boton parece
-- andar y no pasa nada; el usuario toca de nuevo y termina creyendo que la app esta rota. Es el mismo
-- defecto que ya se habia visto en los amistosos (20261002120000) y en la desinscripcion de un torneo
-- (20261008200000): faltaba el permiso, no el boton.
--
-- 1) BORRAR UN EQUIPO (public.teams).
--
-- `teams` NUNCA tuvo politica de DELETE, y no fue un olvido: 20260929170000_club_gestiona_sus_equipos.sql
-- lo dejo escrito como decision del proyecto -"que nadie pueda borrar un equipo sigue siendo la regla"-
-- porque borrar una categoria arrastra su historia. Este pedido CAMBIA esa decision. Por eso la politica
-- nueva no la abre a cualquiera: acota quien puede hacerlo.
--
--     * el DUENO DEL EQUIPO, que es quien lo creo (`app_private.owns_team(id)`);
--     * el ADMIN (`app_private.has_role('admin')`), que ya puede tocar todo lo demas.
--
-- QUIEN NO PUEDE, Y POR QUE (hay que decidirlo, no dejarlo al azar):
--
--     * QUIEN MANEJA EL TORNEO NO borra el equipo. Ya tiene la accion que necesita y es REVERSIBLE:
--       desinscribirlo de SU copa (20261008200000_desinscribir_un_equipo_y_status_valido.sql). Borrar el
--       club entero es GLOBAL e IRREVERSIBLE: se lleva el plantel, las inscripciones a otras copas y los
--       amistosos, incluso de torneos que ese organizador no maneja. Sacar a un equipo de tu copa y borrar
--       el club de otra persona no son la misma decision, y la base no las trata igual.
--     * QUIEN MANEJA EL CLUB TAMPOCO. El club ya puede EDITAR sus categorias y DESVINCULARLAS de la
--       institucion (20260929170000), que es la forma reversible de "dar de baja una categoria" sin
--       destruir su historia -justo lo que aquella migracion dejo escrito-. Si el club ademas es el dueno
--       del equipo, entra por la puerta del dueno; si no, borrar no es su decision.
--
-- QUE SE LLEVA PUESTO, PARA QUE LA CONFIRMACION DIGA LA VERDAD (lo que hacen las claves foraneas):
-- por `on delete cascade` se borran el plantel (`team_members`), las inscripciones a torneos
-- (`tournament_teams`), el cuerpo tecnico (`team_staff`), la formacion guardada (`team_formation_settings`),
-- los enlaces de invitacion (`invite_links`) y los amistosos que el equipo organizo como local
-- (`friendly_matches.home_team_id`). En cambio los partidos de torneo NO se borran: `matches.home_team_id`
-- y `matches.away_team_id` son `on delete set null`, asi que el historial del torneo queda, sin este equipo.
--
-- 2) QUITAR A UN JUGADOR (public.team_members).
--
-- `team_members` YA tenia una politica de DELETE, pero solo para el DUENO DEL EQUIPO
-- (20260616093000_add_team_formation_and_media_limits.sql). Esta migracion la reemplaza por una que dice
-- ademas dos cosas que faltaban:
--
--     * quien DIRIGE el equipo (`app_private.puede_dirigir`), que es dueno del equipo o dueno del club
--       al que pertenece -el mismo criterio con el que el club carga su cuerpo tecnico-;
--     * el PROPIO JUGADOR, si la ficha es suya (`profile_id = auth.uid()`): un jugador tiene que poder
--       bajarse solo, sin depender de que el club lo haga.
--
-- SACAR A ALGUIEN DEL PLANTEL NO BORRA A LA PERSONA. `team_members` es la ficha DENTRO del equipo, no la
-- cuenta: el perfil, la foto, las estadisticas y el historial de la persona quedan intactos. Solo deja de
-- figurar en este plantel. La pantalla lo dice con esas palabras.
--
-- 3) EDITAR LA FICHA (public.team_members, UPDATE).
--
-- NO hace falta una politica nueva. "team owners can update members" existe desde
-- 20260608133909_init_fulbito_arena_schema.sql y ya deja editar la ficha al dueno del equipo o al propio
-- jugador; la edicion que usa la app (cargar/actualizar la ficha, cambiar el capitan) pasa por ahi. Se
-- deja como esta para no tener dos politicas diciendo lo mismo. (Lo que si sigue vigente es el disparador
-- `protect_team_member_personal_profile`, que impide que alguien edite los datos personales de otro.)
--
-- Se puede correr las veces que haga falta: primero quita lo que exista.

drop policy if exists "quien manda en el equipo puede borrarlo" on public.teams;

create policy "quien manda en el equipo puede borrarlo"
on public.teams for delete
using (
  app_private.owns_team(id)
  or app_private.has_role('admin')
);

-- Se reemplaza la politica vieja (solo el dueno del equipo) por la que suma al cuerpo tecnico y al propio
-- jugador. En Postgres las dos no se sumarian solas porque la vieja se quita antes: queda una sola regla.
drop policy if exists "team owners can delete members" on public.team_members;
drop policy if exists "quien maneja el equipo puede quitar a un jugador" on public.team_members;

create policy "quien maneja el equipo puede quitar a un jugador"
on public.team_members for delete
using (
  app_private.puede_dirigir(team_id)
  or profile_id = auth.uid()
  or app_private.has_role('admin')
);
