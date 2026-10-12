/*
  P0.2b · LA TABLA DE PERSONAS SE ACOTA A LO PROPIO (11/10/2026)

  QUE HABIA. En P0.2 la politica `"profiles are public arena cards"` quedo acotada a `to authenticated`,
  con `using (true)`: eso saco la lectura anonima -el agujero grande- pero dejo que CUALQUIER persona con
  sesion pudiera listar la tabla entera: nombre, avatar, bio, barrio y posicion favorita de todas las
  cuentas, y encima el `id`, que es la llave de cada persona.

  QUE CAMBIA, y es lo ultimo de esta politica. La condicion pasa a ser:

      yo  |  el panel de administracion  |  la gente de MI club

  POR QUE EXACTAMENTE ESOS TRES TERMINOS (mapa de las 12 lecturas de `profiles`, con archivo:linea, en
  `informe-p02b-dependencias.md`):
    - 10 de las 12 lecturas son del panel de administracion (gente, fichas, canchas, torneos, correos,
      planes): las cubre `app_private.has_role('admin')`.
    - 1 corre con `service_role` (`lib/payment-fulfillment.ts`), que no pasa por RLS: no le afecta nada.
    - 1 es el panel del club (`app/club/page.tsx:179`), que muestra "Responsable de la ficha: <nombre>"
      leyendo el `owner_id` de cada equipo del club. Esa es la unica lectura NO administrativa que
      necesita a otra persona, y es la razon del ayudante nuevo de abajo.
  Y el termino propio (`id = auth.uid()`) sostiene todas las pantallas donde cada uno se ve a si mismo
  (perfil, alta, onboarding).

  EL AYUDANTE NUEVO `app_private.persona_de_mi_club(persona)`: responde si esa persona es el responsable
  -el `owner_id`- de algun equipo que cuelga de un club que YO manejo. Se apoya en las piezas que ya
  existian y que no se tocan: `public.teams.organization_id` (el club del equipo) y
  `app_private.es_mi_club(club)` (`20260929170000_club_gestiona_sus_equipos.sql:37`, que responde por
  `public.professors` con `kind in ('institucion','escuela','club')`).
  No incluye al cuerpo tecnico a proposito: el panel del club lee a quien dirige desde `team_staff`, que
  ya trae el nombre copiado y tiene su propia politica. Menos privilegio.

  POR QUE NO PUEDE APARECER EL ERROR DE P0.3 (`42501`): la politica va con `to authenticated`, y todos los
  ayudantes de `app_private` estan `revoke ... from anon` + `grant execute ... to authenticated`
  (`20260618213030:5-16`). El rol anonimo no evalua la politica, asi que no ejecuta nada.

  LO QUE SE PIERDE, dicho claro: un usuario comun deja de poder leer el perfil de OTRA persona (salvo la
  gente de su club). Ninguna pantalla publica se rompe: las 12 lecturas estan cubiertas y la vista previa
  de enlaces, las resenas y los listados de plantel y cuerpo tecnico NO salen de `profiles` -traen el
  nombre copiado en su propia tabla-, asi que siguen igual que hoy.

  REVERSION (volver al estado de P0.2):

      alter policy "profiles are public arena cards" on public.profiles to authenticated using (true);
      drop function if exists app_private.persona_de_mi_club(uuid);
*/

create or replace function app_private.persona_de_mi_club(persona uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teams t
    where t.organization_id is not null
      and app_private.es_mi_club(t.organization_id)
      and t.owner_id = persona
  );
$$;

revoke all on function app_private.persona_de_mi_club(uuid) from public;
revoke all on function app_private.persona_de_mi_club(uuid) from anon;
grant execute on function app_private.persona_de_mi_club(uuid) to authenticated;

alter policy "profiles are public arena cards"
  on public.profiles
  to authenticated
  using (
    id = (select auth.uid())
    or (select app_private.has_role('admin'))
    or (select app_private.persona_de_mi_club(id))
  );
