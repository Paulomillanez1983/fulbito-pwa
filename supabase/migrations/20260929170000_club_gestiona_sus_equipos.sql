-- EL DUENO DEL CLUB PUEDE GESTIONAR LOS EQUIPOS DEL CLUB.
--
-- QUE PASA HOY (medido sobre las politicas de `teams`)
--
-- `teams` tiene tres politicas: INSERT para cualquier cuenta con sesion, SELECT publico y UPDATE
-- unicamente para el DUENO DEL EQUIPO (`owner_id = auth.uid()`). No hay DELETE.
--
-- El agujero es concreto: el club puede crear una categoria, pero si esa categoria la cargo otra
-- persona —un profe, un coordinador, alguien que ya no esta— el club NO puede corregirle la banda, la
-- etiqueta ni la disciplina. El panel del club muestra el dato y no lo puede arreglar, que es la peor
-- combinacion posible: se ve el error y no hay con que sacarlo.
--
-- QUE HACE ESTA MIGRACION
--
-- Suma UNA politica de UPDATE: el dueno de la ficha del club puede actualizar los equipos cuyo
-- `organization_id` es ese club. En Postgres las politicas permisivas se suman con OR, asi que la del
-- dueno del equipo sigue valiendo igual. No toca ninguna fila.
--
-- El `with check` repite la condicion a proposito: sin el, el club podria usar el update para
-- DESVINCULAR un equipo ajeno o para mudarlo a un club que no es suyo.
--
-- POR QUE UNA FUNCION `security definer`
--
-- La politica se evalua sobre `teams` y necesita leer `professors` para saber quien es el dueno del
-- club. Hecho con una funcion, esa lectura no depende de las reglas de `professors` de quien consulta;
-- si dependiera, un club con la ficha sin verificar no podria leer su propia ficha y el permiso no
-- valdria nada. Es el mismo patron que `app_private.owns_team` y que `es_mi_federacion`.
--
-- NO AGREGA DELETE, Y ES UNA DECISION
--
-- Que nadie pueda borrar un equipo sigue siendo la regla del proyecto. Dar de baja una categoria no
-- deberia borrar su historia (plantel, partidos, inscripciones): para eso esta desvincularla del club,
-- que es un update y ya queda permitido.
--
-- Es idempotente: se puede correr dos veces sin error.

create or replace function app_private.es_mi_club(club uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.professors
    where id = club
      and owner_id = auth.uid()
      and kind in ('institucion', 'escuela', 'club')
  );
$$;

revoke all on function app_private.es_mi_club(uuid) from public;
revoke all on function app_private.es_mi_club(uuid) from anon;
grant execute on function app_private.es_mi_club(uuid) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'teams'
      and policyname = 'club owners can manage their teams'
  ) then
    create policy "club owners can manage their teams"
    on public.teams for update
    to authenticated
    using (organization_id is not null and app_private.es_mi_club(organization_id))
    with check (organization_id is not null and app_private.es_mi_club(organization_id));
  end if;
end $$;
