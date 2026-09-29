-- LA FEDERACION PUEDE LEER LOS CLUBES QUE LA APUNTAN.
--
-- QUE FALTA HOY, MEDIDO
--
-- `professors` tiene tres puertas de lectura: la ficha propia (`owner_id = auth.uid()`), las fichas
-- verificadas (`status = 'verified'`, publica) y todo para los administradores. O sea: una federacion
-- puede leer SU ficha y las fichas verificadas, pero NO las de sus clubes afiliados, que son fichas de
-- otras cuentas y en general todavia no estan verificadas.
--
-- Consecuencia concreta: el panel de la federacion (`/federacion`) muestra vacio o incompleto aunque
-- los clubes ya la apunten con `parent_id`. El panel lo dice en pantalla en vez de parecer roto, pero
-- el dato tiene que poder leerse para que la funcion sirva.
--
-- QUE HACE ESTA MIGRACION
--
-- Suma UNA politica de lectura: el dueno de una federacion lee las fichas cuyo `parent_id` es su
-- federacion. No quita ninguna politica existente (en Postgres las politicas permisivas se suman con
-- OR, asi que las tres de arriba siguen valiendo igual) y no toca una sola fila.
--
-- POR QUE UNA FUNCION `security definer` Y NO UN SUBCONSULTA DIRECTA
--
-- La politica se evalua sobre `professors` y necesita consultar `professors` para saber quien es el
-- dueno del padre. Una subconsulta directa se vuelve a evaluar con las reglas de la propia tabla y
-- Postgres corta con "infinite recursion detected in policy for relation". Es el error clasico de este
-- tipo de politica. La funcion `security definer` consulta por fuera de las reglas —como el dueno de
-- la base, que es lo que hace `app_private.owns_team`— y devuelve un booleano sin recursion.
--
-- SIGUE SIN PODER ESCRIBIR. Es solo lectura: la federacion AGRUPA a sus clubes, no los administra.
-- Crear o editar los equipos de un club sigue siendo del club.
--
-- Es idempotente: se puede correr dos veces sin error.

create or replace function app_private.es_mi_federacion(padre uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.professors
    where id = padre
      and owner_id = auth.uid()
      and kind = 'federacion'
  );
$$;

-- Mismo criterio de permisos que el resto de `app_private`: nada para el publico, ejecucion explicita
-- para quien tiene sesion.
revoke all on function app_private.es_mi_federacion(uuid) from public;
revoke all on function app_private.es_mi_federacion(uuid) from anon;
grant execute on function app_private.es_mi_federacion(uuid) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'professors'
      and policyname = 'federations can read their affiliates'
  ) then
    create policy "federations can read their affiliates"
    on public.professors for select
    to authenticated
    using (app_private.es_mi_federacion(parent_id));
  end if;
end $$;
