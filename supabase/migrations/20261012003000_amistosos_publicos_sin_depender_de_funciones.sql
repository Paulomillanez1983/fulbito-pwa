/*
  P0.3b · CORRECCION: la lectura publica no puede depender de una funcion que `anon` no ejecuta (11/10/2026)

  QUE PASO. La migracion anterior (20261012000000) dejo UNA sola politica de lectura con los cinco
  terminos juntos. Al probarla COMO ROL ANONIMO en la base, la consulta fallo:

      ERROR: 42501: permission denied for function owns_team

  El motivo: una politica que incluye `app_private.owns_team(...)` obliga a EJECUTAR esa funcion para
  poder evaluarla, y el rol `anon` no tiene permiso para ejecutarla. No es que devuelva falso: la
  consulta entera falla. El efecto real, si esto quedaba asi: un visitante sin sesion abria la app y la
  lista de amistosos no mostraba nada (el error se traga y queda en lista vacia), y lo mismo la
  pantalla publica del amistoso.

  LA CORRECCION, que es ademas la forma correcta de escribirla: DOS politicas, cada una con su rol.
    - "los amistosos abiertos son publicos": sin clausula `to` (todos los roles) y SIN NINGUNA funcion,
      solo `status = 'open'`. Es la que evalua `anon`, y no puede fallar.
    - "cada equipo ve sus amistosos": `to authenticated`, y ahi si los ayudantes de siempre
      (`app_private.owns_team`, `app_private.has_role`), que el rol autenticado ya ejecuta en la
      politica de escritura que existe desde antes.

  No se le da permiso a `anon` para ejecutar los ayudantes: no hace falta y es menos privilegio.

  REVERSION (volver al estado anterior a P0.3):

      drop policy "los amistosos abiertos son publicos" on public.friendly_matches;
      drop policy "cada equipo ve sus amistosos" on public.friendly_matches;
      create policy "public can read friendly matches" on public.friendly_matches for select using (true);
*/

drop policy if exists "los amistosos abiertos son publicos y cada uno ve los suyos" on public.friendly_matches;

create policy "los amistosos abiertos son publicos"
  on public.friendly_matches
  for select
  using (status = 'open');

create policy "cada equipo ve sus amistosos"
  on public.friendly_matches
  for select
  to authenticated
  using (
    created_by = (select auth.uid())
    or (select app_private.owns_team(home_team_id))
    or (away_team_id is not null and (select app_private.owns_team(away_team_id)))
    or (select app_private.has_role('admin'))
  );
