/*
  P0.3 · LOS AMISTOSOS DEJAN DE SER UNA LISTA PUBLICA (11/10/2026)

  QUE HABIA. La politica de lectura era `for select using (true)`, SIN clausula `to`, o sea para todos
  los roles. Comprobado en la base el 11/10/2026:

      public can read friendly matches | SELECT | roles {} (PUBLIC) | condicion: true

  Con la clave publica de Supabase -que viaja en el navegador- cualquiera podia listar la tabla
  completa, y cada fila trae `invite_code`: el codigo que ABRE el amistoso y deja entrar al rival. Y no
  son cadenas aleatorias largas: los codigos reales son cortos y legibles (`bn15-mv1k8gxn-zc2f`). O sea
  que listar la tabla era, en la practica, quedarse con todas las invitaciones.

  QUE CAMBIA.
    1. La lectura pasa a ser: los amistosos ABIERTOS siguen siendo publicos -son los que se ofrecen
       para que alguien los acepte, y la pantalla sin sesion los muestra, comprobado- y cada uno ve los
       suyos: los que creo, los de sus equipos, y el panel de administracion.
    2. Se agrega `public.resolver_amistoso_por_codigo(codigo)`, `security definer`, que resuelve el
       amistoso EXACTAMENTE por su codigo, para cualquier estado y sin sesion. Es el mismo patron que
       el proyecto ya usa en los enlaces de invitacion (`resolve_invite_link`). Con esto, quien tiene el
       codigo entra igual que antes; lo que se termina es poder listar la tabla para cosechar codigos.

  POR QUE NO ROMPE (comprobado antes de escribir esto, con el cliente que usa cada pantalla).
    - `lib/friendly-preview.ts` (la vista previa del enlace de WhatsApp) usa `service_role`; no pasa
      por RLS.
    - `app/consentimiento/[token]/page.tsx` y `app/api/stream-consents/[token]/route.ts` usan
      `service_role`; no pasan por RLS.
    - `lib/arena-data.ts` lee por codigo con el cliente de la sesion, y es el camino de `/f/<codigo>`
      sin sesion: por eso ese camino pasa a usar la funcion nueva, y asi sigue funcionando con
      cualquier estado, igual que hoy.
    - El listado de amistosos de la app sigue funcionando: para quien no tiene sesion se ve lo que
      corresponde -los abiertos-, y con sesion se suman los propios.

  LO QUE CAMBIA DE COMPORTAMIENTO, dicho claro: un usuario comun deja de ver en la lista los amistosos
  de OTROS equipos que ya estan arreglados o terminados. Los ve solo quien participa. Es la parte del
  arreglo que se nota, y es la que se quiere.

  REVERSION (volver exactamente a como estaba):

      drop policy "los amistosos abiertos son publicos y cada uno ve los suyos" on public.friendly_matches;
      create policy "public can read friendly matches" on public.friendly_matches for select using (true);
      drop function if exists public.resolver_amistoso_por_codigo(text);
*/

drop policy if exists "public can read friendly matches" on public.friendly_matches;

create policy "los amistosos abiertos son publicos y cada uno ve los suyos"
  on public.friendly_matches
  for select
  using (
    status = 'open'
    or created_by = (select auth.uid())
    or (select app_private.owns_team(home_team_id))
    or (away_team_id is not null and (select app_private.owns_team(away_team_id)))
    or (select app_private.has_role('admin'))
  );

create or replace function public.resolver_amistoso_por_codigo(codigo text)
returns setof public.friendly_matches
language sql
security definer
set search_path = public, pg_temp
as $$
  select *
  from public.friendly_matches
  where invite_code = codigo
  limit 1;
$$;

grant execute on function public.resolver_amistoso_por_codigo(text) to anon, authenticated;
