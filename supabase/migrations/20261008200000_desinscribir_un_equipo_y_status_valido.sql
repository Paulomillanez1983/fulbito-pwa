-- DESINSCRIBIR UN EQUIPO, Y QUE EL ESTADO NO ACEPTE CUALQUIER COSA.
--
-- Las dos cosas salieron de la revision de Supabase del 08/10/2026, hecha mientras se preparaba la
-- ACEPTACION DE INVITACIONES paso a paso. Son chicas y van juntas porque son sobre la misma tabla.
--
-- 1) NO SE PUEDE DESINSCRIBIR, Y EN LA ACEPTACION ESO SE VUELVE GRAVE.
--
-- `tournament_teams` no tenia politica de DELETE, asi que la base ignora la orden EN SILENCIO: no da error,
-- no borra, y la fila sigue ahi. Es el mismo defecto que el dueño ya habia visto en los amistosos, y por la
-- misma razon: faltaba el permiso, no el boton (ver `20261002120000_friendly_matches_delete_para_organizadores.sql`).
--
-- Hasta hoy se notaba poco porque inscribirse era un acto deliberado. Con la aceptacion paso a paso deja de
-- serlo: el equipo se elige de una lista, y quien acepta puede marcar el equipo equivocado. Si eso pasa, no
-- hay vuelta atras desde la app. La politica dice exactamente lo que la pantalla va a ofrecer:
--
--   * el dueño del equipo (quien lo inscribio),
--   * quien maneja el torneo, por si hay que sacar a alguien.
--
-- OJO CON EL NOMBRE DEL CREADOR: `public.tournaments` NO tiene `created_by` -el creador es `organizer_id`-.
-- La primera version de esta migracion lo escribio mal, la base la rechazo ENTERA ("column torneo.created_by
-- does not exist") y no aplico nada: por eso la politica no repite la condicion a mano y reusa el ayudante
-- `app_private.can_manage_tournament`, que es el mismo que ya usa la politica de UPDATE de `tournaments`. Si
-- la pantalla y la base preguntan lo mismo, no pueden discrepar.
--
-- 2) EL ESTADO NO ESTABA VALIDADO.
--
-- `status` era texto libre: cualquier valor entraba. Hoy la app escribe uno solo -'approved'-, pero nada lo
-- garantizaba. El CHECK deja la lista corta y explicita, con los valores que ya usa o puede llegar a usar el
-- flujo de inscripcion. Lo custodia `tests/security/source-invariants.test.mjs`: compara esta lista con los
-- valores que el codigo escribe de verdad, asi que si mañana aparece un estado nuevo la prueba falla ANTES
-- de que falle una inscripcion en produccion.
--
-- Se puede correr las veces que haga falta: primero quita lo que exista.

alter table public.tournament_teams
  drop constraint if exists tournament_teams_status_valido;

alter table public.tournament_teams
  add constraint tournament_teams_status_valido
  check (status in ('approved', 'pending', 'waitlist', 'rejected', 'withdrawn'));

drop policy if exists "quien inscribe puede desinscribir su equipo" on public.tournament_teams;

create policy "quien inscribe puede desinscribir su equipo"
on public.tournament_teams for delete
using (
  app_private.owns_team(team_id)
  or app_private.can_manage_tournament(tournament_id)
);
