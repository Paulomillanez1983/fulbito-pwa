-- EL TORNEO ES DE UNA INSTITUCION Y ES DE UNA CATEGORIA.
--
-- QUE FALTABA (medido, no supuesto)
--
-- `public.tournaments` tenia `organizer_id -> profiles` y nada mas: el torneo era de UNA PERSONA. Un
-- club, una escuela o una federacion no podian organizar nada en su nombre, y sus paneles no tenian
-- donde listar "mis torneos". El club entraba solo como fuente comercial del plan
-- (`commercial_source_professor_id`), que es un campo de facturacion, no de autoria: si la cuenta que
-- lo creo se va, la copa queda sin institucion detras.
--
-- Y el torneo no sabia de QUE CATEGORIA era: no habia una sola columna de edad, genero ni banda. Un
-- club no organiza "un torneo": organiza LA 2013, LA 2012 y LA PRIMERA. Una federacion no organiza
-- "una copa": cruza ESA CATEGORIA entre sus clubes. Sin estas columnas, el cruce por banda que ya
-- existe en el panel de la federacion no tenia donde guardarse.
--
-- QUE HACE ESTA MIGRACION
--
-- 1) `organization_id`: la institucion que organiza (club, escuela o federacion).
-- 2) La categoria, con LAS MISMAS COLUMNAS QUE `teams` y las mismas restricciones: la banda de anos es
--    el dato duro, la etiqueta local es como la nombra quien organiza.
-- 3) `allow_one_year_exception`: la regla de los clubes de pueblo, que el organizador prende o apaga.
-- 4) Un guardia de CUPO en `tournament_teams`: hasta hoy `max_teams` no se miraba en NINGUNA de las dos
--    vias de inscripcion, asi que una copa de 4 podia recibir 30 equipos y el motor jugaba otra cosa
--    (se adapta al numero real). El cupo era decorativo.
--
-- POR QUE EL CUPO VA EN UN TRIGGER Y NO EN LAS RUTAS
--
-- Porque la politica de `tournament_teams` deja insertar al dueno del equipo
-- (`with check (app_private.owns_team(team_id) or app_private.can_manage_tournament(tournament_id))`):
-- o sea que hay MAS de una puerta de entrada, y la que no pase por la API no veria el control. Un
-- trigger se evalua en la tabla y no se puede esquivar, ni desde la API ni desde un cliente suelto.
--
-- EL TRIGGER MIRA LA BANDA, NO TODO
--
-- La regla completa —banda, genero y disciplina— vive en `compitenEnLaMismaCategoria`
-- (`lib/categories.ts`), que es donde tiene la doctrina y las pruebas de comportamiento, y la API la
-- aplica con su mensaje. Aca va SOLO la banda, que es la parte simple y la que hace imposible jugar
-- contra la edad equivocada. Queda dicho para que nadie crea que este trigger es toda la regla: es el
-- piso, no el techo.
--
-- Aditiva: agrega columnas nulas, un indice y una funcion con su trigger. No toca una sola fila.

alter table public.tournaments
  add column if not exists organization_id uuid references public.professors(id) on delete set null;

-- El modelo con nombre que eligio el organizador ("copa_con_zonas", "liga_corta"). No se guardaba en
-- ningun lado: quedaba el formato (world_cup/knockout/league) y el tamano, y con eso el panel no puede
-- decir "Copa con zonas" —que es lo que la persona eligio— ni distinguir dos copas del mismo formato.
alter table public.tournaments
  add column if not exists model_key text;

alter table public.tournaments
  add column if not exists age_group_key text,
  add column if not exists birth_year_from integer,
  add column if not exists birth_year_to integer,
  add column if not exists gender text,
  add column if not exists discipline text,
  add column if not exists category_label text,
  add column if not exists allow_one_year_exception boolean not null default false;

-- Los mismos limites que `teams`: una banda con las dos puntas al reves no es una banda.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tournaments_categoria_banda_coherente'
      and conrelid = 'public.tournaments'::regclass
  ) then
    alter table public.tournaments
      add constraint tournaments_categoria_banda_coherente
      check (
        (birth_year_from is null or (birth_year_from >= 1930 and birth_year_from <= 2100))
        and (birth_year_to is null or (birth_year_to >= 1930 and birth_year_to <= 2100))
        and (birth_year_from is null or birth_year_to is null or birth_year_from <= birth_year_to)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'tournaments_categoria_genero_valido'
      and conrelid = 'public.tournaments'::regclass
  ) then
    alter table public.tournaments
      add constraint tournaments_categoria_genero_valido
      check (gender is null or gender in ('masculino', 'femenino', 'mixto'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'tournaments_categoria_disciplina_valida'
      and conrelid = 'public.tournaments'::regclass
  ) then
    alter table public.tournaments
      add constraint tournaments_categoria_disciplina_valida
      check (
        discipline is null
        or discipline in ('futbol', 'futsal', 'futbol-playa', 'arqueros', 'preparacion-fisica', 'escuela')
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'tournaments_categoria_etiqueta_larga'
      and conrelid = 'public.tournaments'::regclass
  ) then
    alter table public.tournaments
      add constraint tournaments_categoria_etiqueta_larga
      check (category_label is null or char_length(category_label) <= 40);
  end if;
end $$;

create index if not exists tournaments_organization_id_idx
  on public.tournaments (organization_id, created_at desc);

create index if not exists tournaments_categoria_banda_idx
  on public.tournaments (birth_year_from, birth_year_to);

-- ---------------------------------------------------------------------------
-- LA CATEGORIA: QUIEN PUEDE JUGAR ESTA COPA
-- ---------------------------------------------------------------------------
--
-- Una banda "se toca" cuando es la misma o cuando esta a un ano de distancia: es la excepcion de los
-- clubes de pueblo, y la prende o la apaga quien organiza. Ojo con los NULL, que es donde una regla
-- como esta se rompe sola: una banda SIN TECHO (los historicos: 1970 o despues) no se compara contra un
-- numero, se compara contra la nada, y `birth_year_to` nulo tiene que significar "sin limite" y no
-- "cero".
create or replace function app_private.validar_categoria_de_la_copa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  la_copa public.tournaments;
  el_equipo public.teams;
  cruce_por_banda boolean;
begin
  select * into la_copa from public.tournaments where id = new.tournament_id;

  /* Una copa de amigos no tiene categoria: no hay nada que validar. */
  if la_copa.id is null
     or (la_copa.birth_year_from is null and la_copa.birth_year_to is null) then
    return new;
  end if;

  select * into el_equipo from public.teams where id = new.team_id;

  if el_equipo.id is null then
    raise exception 'No encontramos ese equipo.' using errcode = 'P0002';
  end if;

  /* Sin banda no se puede afirmar que el equipo juegue esta categoria: que la cargue primero. */
  if el_equipo.birth_year_from is null and el_equipo.birth_year_to is null then
    raise exception 'Ese equipo no tiene categoria por edad: cargala antes de inscribirlo en una copa por categoria.'
      using errcode = 'P0001';
  end if;

  cruce_por_banda :=
    el_equipo.birth_year_from is not distinct from la_copa.birth_year_from
    and el_equipo.birth_year_to is not distinct from la_copa.birth_year_to;

  if not cruce_por_banda and la_copa.allow_one_year_exception then
    /* Se ensancha la banda del equipo un ano y se pregunta si ahora se cruzan (misma idea que
       `bandsSeTocan` en lib/categories.ts). */
    cruce_por_banda :=
      (el_equipo.birth_year_from is null or el_equipo.birth_year_from - 1 <= coalesce(la_copa.birth_year_to, 2100))
      and (el_equipo.birth_year_to is null or el_equipo.birth_year_to + 1 >= coalesce(la_copa.birth_year_from, 1930));
  end if;

  if not cruce_por_banda then
    raise exception 'Ese equipo no juega la categoria de esta copa, y el organizador no habilito la excepcion de un ano.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create or replace function app_private.validar_cupo_de_la_copa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  el_cupo integer;
  anotados integer;
begin
  select max_teams into el_cupo from public.tournaments where id = new.tournament_id;
  if el_cupo is null then
    return new;
  end if;

  /* El mismo equipo volviendo a entrar (un upsert) no ocupa un lugar nuevo. */
  select count(*) into anotados
    from public.tournament_teams
   where tournament_id = new.tournament_id
     and team_id <> new.team_id;

  if anotados >= el_cupo then
    raise exception 'Esta copa ya tiene sus % equipos: no entra uno mas.', el_cupo using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function app_private.validar_categoria_de_la_copa() from public;
revoke all on function app_private.validar_cupo_de_la_copa() from public;

drop trigger if exists tournament_teams_categoria on public.tournament_teams;
create trigger tournament_teams_categoria
  before insert on public.tournament_teams
  for each row execute function app_private.validar_categoria_de_la_copa();

drop trigger if exists tournament_teams_cupo on public.tournament_teams;
create trigger tournament_teams_cupo
  before insert on public.tournament_teams
  for each row execute function app_private.validar_cupo_de_la_copa();
