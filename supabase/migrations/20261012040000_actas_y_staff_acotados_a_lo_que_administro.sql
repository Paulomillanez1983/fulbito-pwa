/*
  P0.5b · LAS ACTAS Y EL CUERPO TECNICO SE ACOTAN A LO QUE ADMINISTRO (11/10/2026)

  QUE HABIA. P0.5 saco la lectura anonima de las tres tablas -el agujero grande-, pero dejo
  `using (true)` para el rol autenticado: con una cuenta cualquiera todavia se podia leer el cuerpo
  tecnico de CUALQUIER equipo -con el `profile_id` de cada persona- y las actas de CUALQUIER partido
  -marcador y el campo `note`, que es texto libre escrito por la gente-.

  QUE CAMBIA, tabla por tabla, y por que esos terminos y no otros (mapa de las lecturas con
  archivo:linea en `informe-p05b-dependencias.md`):

  1. `team_staff` -> `app_private.puede_dirigir(team_id)`
     Las 3 apariciones en el codigo son el panel del club (`app/club/page.tsx:196`), que muestra el
     cuerpo tecnico de las categorias que cuelgan de MI club, y las dos del alta
     (`app/api/clubes/cuerpo-tecnico/route.ts:79,102`), que corren con `Return=minimal` y por eso no
     necesitan leer nada de vuelta. `puede_dirigir` ya significa exactamente eso: soy el dueno del
     equipo o el club es mio (`20260929170000:60`, que a su vez usa `es_mi_club`).
     NO alcanza con `owns_team`: el panel del club muestra equipos cuyo `owner_id` es otro, y con
     `owns_team` se quedaba sin cuerpo tecnico.

  2. `match_result_submissions` -> `has_role('admin') or can_manage_match(match_id)`
     Se lee desde el panel de administracion (`app/admin/page.tsx:150`, todas) y desde la revision de
     resultados (`app/api/admin/match-results/review/route.ts:33,130`), que necesita el acta del partido
     que esa persona administra aunque no sea "suya". `can_manage_match` es el ayudante que ya existe
     para esa pregunta (`20260626220230`), el mismo que la base usa en sus propias politicas.

  3. `result_confirmations` -> `profile_id = auth.uid() or owns_team(team_id) or can_manage_match(match_id)`
     Hoy es una tabla DORMIDA: no hay ninguna lectura ni escritura en el codigo (queda anotado en el
     informe). Se acota igual, con los terminos de quien confirma, quien es dueno del equipo y quien
     administra el partido: asi, el dia que se use, la regla ya esta puesta y no hay que acordarse.

  POR QUE NO PUEDE APARECER EL ERROR DE P0.3 (`42501`): las tres politicas van con `to authenticated`, y
  los tres ayudantes que se usan -`puede_dirigir`, `can_manage_match`, `has_role`- estan habilitados
  para ese rol (`20260618213030`). El rol anonimo no evalua las politicas, asi que no ejecuta nada.
  No hace falta crear ningun ayudante nuevo ni tocar ningun `grant`.

  LO QUE SE PIERDE, dicho claro: con sesion, un usuario comun deja de poder mirar el cuerpo tecnico de
  equipos ajenos y las actas de partidos ajenos. No hay ninguna pantalla que dependa de eso: las 3
  lecturas de `team_staff` y las 3 de `match_result_submissions` estan cubiertas por los terminos de
  arriba.
  Nota para el futuro: un DT que no sea dueño del equipo ni del club no ve su propia ficha en
  `team_staff`. Hoy ninguna pantalla la lee; si algun dia hace falta, el termino a agregar es
  `profile_id = (select auth.uid())`.

  REVERSION (volver al estado de P0.5):

      alter policy "team staff is public" on public.team_staff to authenticated using (true);
      alter policy "public can read result submissions" on public.match_result_submissions to authenticated using (true);
      alter policy "public can read confirmations" on public.result_confirmations to authenticated using (true);
*/

alter policy "team staff is public"
  on public.team_staff
  to authenticated
  using (
    (select app_private.puede_dirigir(team_id))
  );

alter policy "public can read result submissions"
  on public.match_result_submissions
  to authenticated
  using (
    (select app_private.has_role('admin'))
    or (select app_private.can_manage_match(match_id))
  );

alter policy "public can read confirmations"
  on public.result_confirmations
  to authenticated
  using (
    profile_id = (select auth.uid())
    or (select app_private.owns_team(team_id))
    or (select app_private.can_manage_match(match_id))
  );
