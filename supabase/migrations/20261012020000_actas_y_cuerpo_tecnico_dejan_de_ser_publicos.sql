/*
  P0.5 · LAS ACTAS Y EL CUERPO TECNICO DEJAN DE SER PUBLICOS (11/10/2026)

  QUE HABIA. Tres politicas de lectura, las tres `for select using (true)` y SIN clausula `to`, o sea
  para todos los roles, incluido `anon` -comprobadas en el SQL de las migraciones-:

      create policy "team staff is public" on public.team_staff for select using (true);
                                   -- 20260929180000_cuerpo_tecnico.sql:31-33

      create policy "public can read result submissions"
        on public.match_result_submissions for select using (true);
                                   -- 20260626220230_harden_referee_permissions.sql:68-70

      create policy "public can read confirmations"
        on public.result_confirmations for select using (true);
                                   -- 20260626220230_harden_referee_permissions.sql:100-102

  Con la clave publica que viaja en el navegador, sin tener cuenta se podia leer:
    - quien dirige cada equipo de cada categoria, con su `profile_id` (la persona detras de la cuenta),
      su nombre visible y su rol: el mapa completo de quien es quien en la app;
    - las actas cargadas (`match_result_submissions`: marcador, quien la cargo, `status` y el campo
      `note`, que es texto libre escrito por la gente) y las confirmaciones, con sus notas.

  QUE CAMBIA: lo mismo que se hizo con `profiles` (P0.2). Se conserva la lectura tal cual -sin
  condiciones nuevas por fila, asi que ninguna pantalla cambia lo que muestra- y se acota a quien tiene
  sesion: `to authenticated`.

  POR QUE NO ROMPE (verificado en el codigo):
    - `team_staff` se lee desde `app/api/clubes/cuerpo-tecnico/route.ts:79,102` y
      `app/club/page.tsx:196`, las dos con la sesion del panel de club. No hay ninguna pantalla publica
      que muestre el cuerpo tecnico de un equipo: no aparece en el portal del torneo ni en la app sin
      sesion.
    - Las actas y las confirmaciones se leen SOLO desde el panel de administracion
      (`app/admin/page.tsx:150` y `app/api/admin/match-results/review/route.ts:33,130`), y se cargan
      desde la app con sesion (`components/arena-actions.tsx:1743`).
    - Ninguna de las tres politicas llama a una funcion, asi que el rol anonimo simplemente deja de ver
      filas: no puede aparecer el error 42501 que aparecio en P0.3.

  POR QUE LOS NOMBRES QUEDAN COMO ESTABAN, aunque digan "public": renombrar una politica obliga a
  eliminarla y volver a crearla, y en el medio hay un instante sin politica de lectura para esa tabla.
  Se prefiere un cambio atomico (`alter policy`) y que el nombre quede como historia. Si algun dia se
  renombran, que sea en una migracion propia y con esta nota.

  LO QUE SIGUE ABIERTO (para P0.5b, anotado, NO incluido aca): un usuario con sesion todavia puede leer
  el cuerpo tecnico de cualquier equipo y las actas de cualquier partido. Acotarlo a "los mios o los que
  administro" necesita las condiciones con ayudantes (`app_private.puede_dirigir`, 
  `app_private.can_manage_match`) y por lo tanto el mismo cuidado de roles que en P0.3.

  REVERSION (volver exactamente a como estaba):

      alter policy "team staff is public" on public.team_staff to public;
      alter policy "public can read result submissions" on public.match_result_submissions to public;
      alter policy "public can read confirmations" on public.result_confirmations to public;
*/

alter policy "team staff is public"
  on public.team_staff
  to authenticated;

alter policy "public can read result submissions"
  on public.match_result_submissions
  to authenticated;

alter policy "public can read confirmations"
  on public.result_confirmations
  to authenticated;
