-- CATEGORIA DE UN EQUIPO, DISCIPLINA Y DEPENDENCIA DE UNA INSTITUCION.
--
-- QUE PASA HOY (verificado en el repo, no supuesto)
--
-- Un equipo es `teams` con un `owner_id` y nada mas: no sabe de que club depende, ni que categoria
-- juega, ni en que disciplina. Los unicos `alter table teams` de las migraciones anteriores son de
-- insignias. Los actores institucionales SI existen (`professors.kind` = profe | institucion |
-- escuela | federacion, con ficha publica, verificacion y plan), pero estan aislados: no hay ninguna
-- relacion entre una federacion y sus clubes, ni entre un club y sus equipos.
--
-- POR QUE HACIA FALTA INVESTIGAR ANTES DE ESCRIBIR ESTO
--
-- La investigacion de las categorias del futbol argentino (temporada 2026, fuentes AFA y ligas)
-- encontro tres cosas que deciden el disenio y que NO son obvias:
--
-- 1) LA MISMA PALABRA SIGNIFICA EDADES DISTINTAS. La "4ta" es 2006/07 en AFA futbol 11, 2009/10 en
--    AFA futsal, 2009/10 en la Liga Pehuajense y 2006/07 en la Liga Cordobesa. O sea: el ordinal
--    ("4ta", "5ta") NO puede ser la clave del sistema.
-- 2) LA AFA NO USA "SUB". Su Futbol Infantil 2026 se juega en categorias 2013, 2014, 2015 y 2016
--    (nombradas por ano de nacimiento) y sus juveniles son divisiones 4ta a 9na definidas por ano
--    ("no mas de 20 anos al 31-12-2026"). El "Sub" es vocabulario del Consejo Federal y de las ligas.
-- 3) EL FEMENINO JUEGA EN BANDAS DE TRES ANOS. AFA 2026: Sub 12 (nacidas 2014-2016), Sub 14, Sub 16
--    y Sub 19. O sea: hace falta una BANDA (desde/hasta), no un ano suelto.
--
-- LA DECISION
--
-- El dato duro de la categoria son LOS ANOS, no la etiqueta, y por eso se guardan dos anos
-- (`birth_year_from` y `birth_year_to`). La etiqueta con la que cada liga la nombra ("7ma",
-- "Decima", "Sub 13", "2013") va aparte, en `category_label`, porque es cosmetica: sirve para
-- mostrarla, nunca para comparar. La regla que hace que esto no envejezca mal:
--
--     SE GUARDAN LOS ANOS, SE CALCULA LA ETIQUETA.
--     Los nacidos en 2013 son "infantil 2013" en 2026 y "infantil 2014" en 2027: el equipo no cambia,
--     cambia el nombre de la categoria. Si guardaramos la etiqueta como identidad, habria que
--     reescribir todos los equipos todos los anos.
--
-- Con la banda guardada, dos clubes de ligas distintas que llaman distinto a la misma categoria se
-- encuentran igual, y eso es lo que le permite a una federacion armar un torneo entre sus clubes.
--
-- QUE NO HACE ESTA MIGRACION
--
-- No toca una sola fila: todas las columnas nacen nulas. Un equipo de amigos queda con
-- `organization_id` nulo y funciona EXACTAMENTE como hoy. No cambia ninguna politica de acceso
-- (RLS), no agrega pantallas y la app todavia no lee estas columnas: es el cimiento, no la casa.
--
-- Es idempotente: se puede correr dos veces sin error.

-- ---------------------------------------------------------------------------
-- 1. La institucion de la que depende el equipo (nulo = equipo de amigos)
-- ---------------------------------------------------------------------------
alter table public.teams
  add column if not exists organization_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'teams_organization_id_fkey' and conrelid = 'public.teams'::regclass
  ) then
    alter table public.teams
      add constraint teams_organization_id_fkey
      foreign key (organization_id) references public.professors(id) on delete set null;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. La categoria: la banda de anos (el dato duro), el genero y la disciplina
-- ---------------------------------------------------------------------------
alter table public.teams
  add column if not exists birth_year_from integer,
  add column if not exists birth_year_to integer,
  add column if not exists gender text,
  add column if not exists discipline text,
  add column if not exists age_group_key text,
  add column if not exists category_label text;

do $$
begin
  -- La banda: las dos nulas (sin categoria), las dos cargadas y en orden (un solo ano es from = to),
  -- o ABIERTA de un lado. El caso abierto es real y no un capricho: los "Historicos" de los
  -- veteranos son 56 anos o mas (nacidos hasta un ano, sin piso), y una escuelita puede decir
  -- "de 2018 en adelante" (sin techo). Forzar un piso o un techo inventado seria falsear el dato.
  if not exists (select 1 from pg_constraint where conname = 'teams_categoria_banda_coherente') then
    alter table public.teams
      add constraint teams_categoria_banda_coherente
      check (
        (birth_year_from is null or birth_year_from between 1930 and 2100)
        and (birth_year_to is null or birth_year_to between 1930 and 2100)
        and (birth_year_from is null or birth_year_to is null or birth_year_from <= birth_year_to)
      );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'teams_categoria_genero_valido') then
    alter table public.teams
      add constraint teams_categoria_genero_valido
      check (gender is null or gender in ('masculino', 'femenino', 'mixto'));
  end if;

  -- Mismas disciplinas que el directorio de profesores usa hoy (lib/professors.ts), mas las que la
  -- investigacion confirmo que existen en el futbol argentino y la app todavia no nombra.
  if not exists (select 1 from pg_constraint where conname = 'teams_categoria_disciplina_valida') then
    alter table public.teams
      add constraint teams_categoria_disciplina_valida
      check (
        discipline is null or discipline in (
          'futbol', 'futsal', 'futbol-playa', 'arqueros', 'preparacion-fisica', 'escuela'
        )
      );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'teams_categoria_etiqueta_larga') then
    alter table public.teams
      add constraint teams_categoria_etiqueta_larga
      check (category_label is null or char_length(category_label) <= 40);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. La federacion y sus clubes
-- ---------------------------------------------------------------------------
alter table public.professors
  add column if not exists parent_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'professors_parent_id_fkey' and conrelid = 'public.professors'::regclass
  ) then
    alter table public.professors
      add constraint professors_parent_id_fkey
      foreign key (parent_id) references public.professors(id) on delete set null;
  end if;

  -- Una institucion no puede ser su propio padre. Es un chequeo barato que evita un dato imposible.
  if not exists (select 1 from pg_constraint where conname = 'professors_padre_distinto') then
    alter table public.professors
      add constraint professors_padre_distinto
      check (parent_id is null or parent_id <> id);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Indices: los que van a usar las consultas de la federacion y del club
-- ---------------------------------------------------------------------------
-- "los equipos de este club"
create index if not exists teams_organization_id_idx on public.teams (organization_id);
-- "los equipos de esta banda de anos" (armar un torneo Sub 13 entre clubes)
create index if not exists teams_categoria_banda_idx on public.teams (birth_year_from, birth_year_to);
-- "los clubes de esta federacion"
create index if not exists professors_parent_id_idx on public.professors (parent_id);
-- "la clasificacion vigente del equipo" (para listar por categoria y genero)
create index if not exists teams_categoria_clave_idx on public.teams (age_group_key, gender);
