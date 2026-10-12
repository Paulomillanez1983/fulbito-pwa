/*
  P0.2 · PROFILES DEJA DE SER UNA LISTA PUBLICA (11/10/2026)

  QUE HABIA. La politica de lectura de `profiles` era:

      create policy "profiles are public arena cards"
      on public.profiles for select
      using (true)
                                              -- supabase/migrations/20260608133909_init_fulbito_arena_schema.sql:377-379

  Esa politica NO tiene clausula `to`, y en Postgres eso significa `to public`: aplica a TODOS los
  roles, incluido `anon`. La clave publica de Supabase viaja en el navegador (es publica por diseno),
  asi que cualquiera podia pedir la tabla completa y obtener, sin sesion iniciada, el `display_name`,
  `avatar_url`, `bio`, `neighborhood` y `favorite_position` de TODAS las cuentas. No es que un usuario
  viera datos de otro: es que cualquiera -sin cuenta- podia descargar el directorio de personas.

  QUE CAMBIA. Nada mas que el alcance de esa misma politica: ahora SOLO para `authenticated`.

      alter policy ... to authenticated

  No se agrega ninguna condicion por fila, asi que ninguna pantalla cambia de comportamiento: lo unico
  que desaparece es la puerta que no pedia sesion.

  POR QUE ALCANZA Y NO ROMPE. Verificado en el codigo antes de escribir esto (informe completo en
  `informe-profiles-lecturas.md`, del workspace del 11/10/2026):

    - Las 15 lecturas de `profiles` que existen en el proyecto usan la sesion o `service_role`
      (`lib/payment-fulfillment.ts` usa `service_role`, que no pasa por RLS). No hay NINGUNA lectura
      anonima; el unico cliente sin cookies (`app/sitemap.ts`) no toca `profiles`.
    - Los listados de personas NO salen de `profiles`: los planteles traen nombre y avatar copiados en
      `team_members` (`display_name`, `avatar_url`), el cuerpo tecnico en `team_staff.display_name` y las
      resenas en `app_reviews.author_name`; cada una con su propia politica de lectura publica. Es decir:
      lo que tiene que verse publicamente ya vive en otra tabla, a proposito.
    - El `update` de la fila propia sigue funcionando: la politica de escritura es
      `to authenticated using (auth.uid() = id)`, y para el rol autenticado la lectura sigue permitida.

  LO QUE QUEDA PARA P0.2b (anotado, NO incluido aca, para no mezclar cambios). Hoy un usuario
  autenticado tampoco deberia poder enumerar a todos los demas. Eso pide reemplazar `using (true)` por
  algo como "yo, o el panel de administracion, o compartimos equipo", y tiene dos dependencias que hay
  que resolver antes, cada una con su prueba:
      - `app/api/admin/grants/route.ts` corta con "No se encontro la persona." si no lee el perfil.
      - `app/club/page.tsx:179` muestra "Responsable de la ficha: sin cargar" si no lo lee.

  REVERSION (volver exactamente a como estaba):

      alter policy "profiles are public arena cards" on public.profiles to public;

  (Es la misma sentencia, sin clausula `to`: vuelve a aplicar a todos los roles.)
*/

alter policy "profiles are public arena cards"
  on public.profiles
  to authenticated;
