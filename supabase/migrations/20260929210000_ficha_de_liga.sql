-- LA LIGA, COMO TIPO DE FICHA.
--
-- QUE FALTABA Y POR QUE ES EL CAMBIO DE MODELO
--
-- Una federacion de futbol argentina NO agrupa clubes: agrupa LIGAS. La Federacion Cordobesa de Futbol
-- publica 18 ligas afiliadas (Bellvillense, Cordobesa, Cruzdelejena, San Alberto, Punilla, Dolorense,
-- Independiente, Ischilin y las regionales de Colon, Canals, Laboulaye, Rio Cuarto, Beccar Varela,
-- General Roca, San Francisco, del Sur, Riotercerense y Villamariense) y son las ligas las que afilian
-- a los clubes.
--
-- Nuestro modelo tenia DOS niveles: institucion -> clubes (`professors.parent_id`). La realidad tiene
-- TRES: federacion -> liga -> club. Faltaba el del medio.
--
-- QUE HACE ESTA MIGRACION
--
-- Suma 'liga' a los valores validos de `professors.kind`. Nada mas: la jerarquia no necesita columnas
-- nuevas porque `parent_id` ya es la relacion —una liga apunta a su federacion, un club apunta a su
-- liga— y las reglas de quien puede apuntar a quien viven en la API, donde se pueden explicar.
--
-- POR QUE SE BORRA Y SE VUELVE A CREAR EL CHECK
--
-- Es la unica forma de ampliar un CHECK en Postgres, y es el mismo camino que ya usaron
-- 20260923230000_professors_kind_federacion.sql y 20260925090000_professors_institucion_y_adaptado.sql.
-- Se reproduce la definicion ACTUAL —leida del repositorio, no supuesta:
--   kind in ('profe', 'institucion', 'escuela', 'federacion')— y se le agrega 'liga'.
--
-- No toca datos: las filas que existen tienen los valores viejos, que siguen siendo validos.

alter table public.professors drop constraint if exists professors_kind_check;
alter table public.professors add constraint professors_kind_check
  check (kind in ('profe', 'institucion', 'escuela', 'federacion', 'liga'));

comment on column public.professors.kind is
  'Que es la ficha: profe (una persona), institucion (un club), escuela, federacion o liga. La liga
   agrupa clubes y suele depender de una federacion; la federacion agrupa ligas (y tambien clubes
   sueltos). El default es profe, que es el valor canonico: el directorio nacio siendo de profes.';

-- El indice `professors_una_por_tipo` (una ficha por tipo y dueno) sigue valiendo tal cual: una misma
-- cuenta puede tener un club, una escuela, una federacion y una liga, porque son cuatro fichas.

-- ---------------------------------------------------------------------------
-- Y EL PERMISO QUE LA CADENA NECESITA
-- ---------------------------------------------------------------------------
--
-- La politica que ya existe deja que una federacion lea las fichas que la APUNTAN
-- (`es_mi_federacion(parent_id)`, de la migracion 20260929160000). Con dos niveles eso no alcanza:
-- el club de una liga apunta a la LIGA, no a la federacion, asi que la federacion no lo podria leer y
-- su panel mostraria la liga vacia —la liga con sus clubes invisibles—.
--
-- Se resuelve con una funcion que camina la cadena y una politica nueva. Las politicas permisivas de
-- Postgres se suman con OR, asi que la que ya existe sigue valiendo igual y esto solo AGREGA lectura:
-- nunca escritura. Una federacion agrupa, no administra.
--
-- Es `security definer` y consulta `professors` desde una politica sobre `professors`: sin la funcion,
-- una subconsulta directa se vuelve a evaluar con las reglas de la propia tabla y Postgres corta con
-- "infinite recursion detected in policy for relation".
create or replace function app_private.cuelga_de_mi_institucion(padre uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.professors p
    where p.id = padre
      and (
        /* Es una federacion mia. */
        (p.kind = 'federacion' and p.owner_id = auth.uid())
        /* O es una liga que depende de una federacion mia: sus clubes tambien son mis afiliados. */
        or (
          p.kind = 'liga'
          and p.parent_id is not null
          and exists (
            select 1
            from public.professors f
            where f.id = p.parent_id
              and f.owner_id = auth.uid()
              and f.kind = 'federacion'
          )
        )
      )
  );
$$;

revoke all on function app_private.cuelga_de_mi_institucion(uuid) from public;
revoke all on function app_private.cuelga_de_mi_institucion(uuid) from anon;
grant execute on function app_private.cuelga_de_mi_institucion(uuid) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'professors'
      and policyname = 'a federation reads its leagues and their clubs'
  ) then
    create policy "a federation reads its leagues and their clubs"
    on public.professors for select
    to authenticated
    using (app_private.cuelga_de_mi_institucion(parent_id));
  end if;
end $$;
