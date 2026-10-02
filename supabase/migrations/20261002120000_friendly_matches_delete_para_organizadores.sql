-- BORRAR UN AMISTOSO: QUIEN LO ORGANIZA, NO SOLO QUIEN LO CREO.
--
-- Es la continuacion de `20260922190000_friendly_matches_delete_policy.sql`. Aquella politica dejaba
-- borrar solo a quien habia creado el amistoso, y en la practica no alcanza:
--
--   * Un amistoso lo carga cualquiera de los dos clubes (o el administrador de la cancha), y despues lo
--     quiere borrar otro. Con la politica vieja, la base ignora la orden EN SILENCIO: no da error, no
--     borra, y el partido sigue ahi. Es el caso que reporto el canal -el boton decia "todavia no se puede
--     borrar: falta habilitar el permiso de borrado en la base"-.
--   * Y si `created_by` quedo en NULL (amistosos cargados antes de que existiera esa columna), no lo
--     podia borrar nadie.
--
-- Ahora la politica dice lo mismo que dice la pantalla: puede borrar quien lo creo, el administrador, o
-- el dueno de cualquiera de los dos equipos. Son exactamente las mismas condiciones con las que la app
-- muestra el boton (`canManage`, en `components/friendly-match-detail.tsx`), asi que no hay forma de que
-- el boton este y la base lo rechace.
--
-- Se puede correr las veces que haga falta: primero quita la politica vieja, si existe.

drop policy if exists "quien lo creo puede borrar su amistoso" on public.friendly_matches;

create policy "quien lo organiza puede borrar su amistoso"
on public.friendly_matches for delete
using (
  created_by = auth.uid()
  or app_private.has_role('admin')
  or app_private.owns_team(home_team_id)
  or app_private.owns_team(away_team_id)
);
