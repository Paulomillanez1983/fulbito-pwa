-- =====================================================================================
-- LAS CATEGORIAS DEL DIRECTORIO: INSTITUCION, Y EL FUTBOL ADAPTADO A LA VISTA
-- =====================================================================================
--
-- DOS CAMBIOS, POR DOS RAZONES DISTINTAS
--
-- 1. "Club" pasa a llamarse "Institucion". Un club entra perfecto en la palabra institucion, y
--    ademas entran las ligas, los complejos y los organizadores: es la palabra que cubre a
--    todos los que hoy tienen que elegir "club" sin serlo.
--
-- 2. El FUTBOL ADAPTADO entra como marca, no como categoria aparte. Es una decision pensada:
--    quien da futbol para personas ciegas (futbol B1, "Los Murcielagos", FADeC) o futbol talla
--    baja, en general TAMBIEN da futbol convencional. Si fuera una categoria mas, obligaria a
--    elegir una de las dos y a perder la otra. Como marca, cualquier ficha puede decir "ademas,
--    futbol adaptado", y en el directorio se puede buscar SOLO eso.
--
--    Los datos de referencia, para que quede claro de que se habla: en Argentina el futbol para
--    ciegos esta organizado por FADeC (Federacion Argentina de Deportes para Ciegos), juega la
--    seleccion nacional (Los Murcielagos) y se compite por categorias B1 (ciego total) y B2
--    (baja vision). Tambien existe el futbol talla baja.

begin;

-- ---------------------------------------------------------------------------------
-- 1. Club -> Institucion
-- ---------------------------------------------------------------------------------

update public.professors set kind = 'institucion' where kind = 'club';

alter table public.professors drop constraint if exists professors_kind_check;

alter table public.professors
  add constraint professors_kind_check check (kind in ('profe', 'institucion', 'escuela', 'federacion'));

comment on column public.professors.kind is
  'profe | institucion | escuela | federacion. Lo elige quien se anota, y es lo que permite separar "solamente profes".';

-- ---------------------------------------------------------------------------------
-- 2. Futbol adaptado
-- ---------------------------------------------------------------------------------

alter table public.professors add column if not exists adaptado boolean not null default false;

comment on column public.professors.adaptado is
  'Marca aparte: la ficha tambien ofrece futbol adaptado (ciegos B1/B2, talla baja). No es una categoria, porque quien lo ofrece suele ofrecer tambien futbol convencional.';

-- Para poder filtrar "solo quien da adaptado" sin recorrer toda la tabla.
create index if not exists professors_adaptado_idx
  on public.professors (adaptado)
  where adaptado;

commit;
