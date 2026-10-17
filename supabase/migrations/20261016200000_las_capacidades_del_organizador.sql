-- =====================================================================================
-- LAS CAPACIDADES DEL ORGANIZADOR, DECLARADAS EN UN SOLO LUGAR
-- =====================================================================================
--
-- QUE PASA HOY (verificado contra la base de produccion, no supuesto)
--
-- "quien es un organizador y que puede hacer" esta escrito EN TRECE LUGARES, y las copias
-- ya divergen entre si:
--
--   SQL  app_private.es_mi_club              kind in ('institucion','escuela','club')
--        app_private.es_mi_federacion        kind = 'federacion'
--        app_private.cuelga_de_mi_institucion kind = 'federacion' | 'liga'
--
--   TS   TIPOS_CON_EQUIPOS      (definicion, lib/team-category-input.ts)
--        TIPOS_CON_EQUIPOS      (copia literal en 2 archivos mas)
--        TIPOS_ORGANIZADORES    app/api/tournaments/route.ts
--        TIPOS_AFILIADOS        app/federacion/page.tsx
--        TIPOS_CABEZA           app/federacion/page.tsx
--        PADRES_DE              app/api/clubes/afiliacion/route.ts
--        KIND_DOORS             components/professors-screen.tsx   <-- SIN 'liga'
--        professorKindDoors     lib/professors.ts                  <-- CON 'liga'
--
-- Y hay dos consecuencias medidas:
--
--   1. 'liga' es un kind VALIDO en la base (el check lo acepta) y no tiene NINGUNA
--      capacidad: es_mi_club no la acepta, es_mi_federacion tampoco, y
--      cuelga_de_mi_institucion la evalua SOLO desde la federacion (¿esta liga cuelga de
--      una federacion mia?), nunca desde la liga duena. Una liga no puede leer sus clubes,
--      ni invitarlos, ni gestionar sus equipos, ni crear su torneo.
--
--   2. 'club' es un valor MUERTO: se renombro a 'institucion' el 25/09/2026 y el check
--      vivo ya no lo acepta, pero sigue escrito en es_mi_club y en TIPOS_CON_EQUIPOS.
--
-- POR QUE ESTA MIGRACION NO TOCA NINGUNA POLITICA
--
-- Porque es el paso que AGREGA, y el que re-apunta las politicas va DESPUES, con
-- verificacion. En Postgres las politicas permisivas se suman con OR: agregar una
-- politica nueva nunca rompe la vieja, pero REEMPLAZARLA si puede. Asi que este archivo
-- no crea, no borra ni modifica una sola politica, y no toca una sola fila existente.
--
-- Lo que si hace es dejar el DATO listo: cada organizador queda con sus capacidades
-- declaradas, pobladas desde su `kind` actual. Eso significa que el dia que se re-apunten
-- las politicas, ninguna ficha pierde lo que ya tenia -- y 'liga' GANA, porque pasa a
-- tener capacidades declaradas como cualquier otra.
--
-- TAMPOCO AGREGA UNA CAPA NUEVA DE ROL
--
-- `federacion` NO entra a `public.app_role`. El rol de la cuenta se sigue DEDUCIENDO
-- (`lib/rol-predeterminado.ts`), que es una decision del dueno del 07/10/2026 y no se
-- toca. Lo que se separa aca es otra cosa: QUE ES la ficha (identidad, sigue en `kind`)
-- de QUE PUEDE HACER (capacidad, pasa a estar declarada). Es la distincion que hoy no
-- existe y por la que una federacion se muestra igual que una cancha.
--
-- ES ADITIVA E IDEMPOTENTE: se puede correr dos veces sin error, y no cambia el
-- comportamiento de nada de lo que hoy funciona.
-- =====================================================================================


-- -------------------------------------------------------------------------------------
-- 1. Las capacidades declaradas
-- -------------------------------------------------------------------------------------
--
-- Cuatro capacidades alcanzan para los cinco organizadores que el dueno nombro:
--
--   agrupa_equipos       tiene categorias propias con equipos    -> club, escuela
--   agrupa_instituciones afilia clubes (o ligas)                 -> federacion, liga
--   organiza_torneos     puede crear competencia en su nombre    -> todas menos cancha-hoy
--   cede_cancha          presta su sede                          -> cancha
--
-- Son DOS capacidades de agrupamiento y no una a proposito, y no es un capricho de
-- normalizacion: un club tiene equipos; una federacion NO tiene equipos, tiene clubes (y
-- en Argentina tiene ligas, y las ligas tienen clubes). Confundirlas es lo que hoy hace
-- que /club y /federacion sean dos pantallas con dos listas distintas.
--
-- La capacidad va en `text` con CHECK y no en un enum de Postgres: ampliar un enum obliga
-- a recrear el tipo en una ejecucion aparte (el mismo motivo por el que
-- `professors_kind_check` se recreo cuatro veces). Si manana aparece una quinta
-- capacidad, aca es un `drop constraint` + `add constraint` en una sola migracion.
create table if not exists public.organization_capabilities (
  organization_id uuid not null references public.professors(id) on delete cascade,
  capability text not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, capability)
);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'organization_capabilities_valida'
      and conrelid = 'public.organization_capabilities'::regclass
  ) then
    alter table public.organization_capabilities
      add constraint organization_capabilities_valida
      check (capability in ('agrupa_equipos', 'agrupa_instituciones', 'organiza_torneos', 'cede_cancha'));
  end if;
end $$;

-- "quienes pueden organizar un torneo" es la consulta que hoy se escribe tres veces.
create index if not exists organization_capabilities_capacidad_idx
  on public.organization_capabilities (capability);

comment on table public.organization_capabilities is
  'Que PUEDE HACER cada organizador, declarado aparte de que ES (`professors.kind`). Una fila por capacidad.';
comment on column public.organization_capabilities.capability is
  'agrupa_equipos | agrupa_instituciones | organiza_torneos | cede_cancha.';


-- -------------------------------------------------------------------------------------
-- 2. La pertenencia, SIN lista de tipos
-- -------------------------------------------------------------------------------------
--
-- Esta es la pieza que reemplaza a `es_mi_club` y a `es_mi_federacion`, que tienen la
-- MISMA forma y solo se diferencian en la lista de `kind` que aceptan. Aca no hay lista:
-- cualquier ficha cuyo `owner_id` sea el de la sesion es mia.
--
-- `security definer` por el mismo motivo que `es_mi_club`: se la llama desde politicas de
-- OTRAS tablas, y si dependiera de las reglas de `professors` de quien consulta, un
-- organizador con la ficha sin verificar no podria leer su propia ficha y el permiso no
-- valdria nada.
create or replace function app_private.es_mi_organizacion(org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.professors
    where id = org
      and owner_id = auth.uid()
  );
$$;

comment on function app_private.es_mi_organizacion(uuid) is
  '¿Esta ficha de organizador es de la cuenta? Sin lista de tipos: cualquier `professors` propio. Reemplaza a es_mi_club y es_mi_federacion.';


-- -------------------------------------------------------------------------------------
-- 3. La capacidad, consultable desde una politica
-- -------------------------------------------------------------------------------------
--
-- `org` viaja explicito a proposito: una politica de `tournaments` pregunta por la
-- organizacion DEL TORNEO, no por una organizacion cualquiera. Si la funcion tomara la
-- organizacion de la sesion, un organizador con dos fichas (un club y una escuela, que
-- `professors_una_por_tipo` permite) pasaria el control con la que no corresponde.
create or replace function app_private.tiene_capacidad(org uuid, capacidad text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_capabilities
    where organization_id = org
      and capability = capacidad
  );
$$;

comment on function app_private.tiene_capacidad(uuid, text) is
  '¿Esta organizacion declarada tiene esta capacidad? Se pregunta por una organizacion EXPLICITA, no por la de la sesion.';


-- -------------------------------------------------------------------------------------
-- 4. Permisos de las funciones, con el criterio del resto de `app_private`
-- -------------------------------------------------------------------------------------
-- Nada para el publico ni para `anon`; ejecucion explicita para quien tiene sesion. Es el
-- mismo criterio de `es_mi_club`, `es_mi_federacion` y `owns_team`.
revoke all on function app_private.es_mi_organizacion(uuid) from public;
revoke all on function app_private.es_mi_organizacion(uuid) from anon;
grant execute on function app_private.es_mi_organizacion(uuid) to authenticated;

revoke all on function app_private.tiene_capacidad(uuid, text) from public;
revoke all on function app_private.tiene_capacidad(uuid, text) from anon;
grant execute on function app_private.tiene_capacidad(uuid, text) to authenticated;


-- -------------------------------------------------------------------------------------
-- 5. POBLAR DESDE EL `kind` ACTUAL: nadie pierde lo que ya tiene
-- -------------------------------------------------------------------------------------
--
-- Este es el punto que hace que la migracion sea segura: las capacidades se DEDUCEN del
-- `kind` que cada ficha ya tiene. Ninguna ficha queda sin lo suyo, y 'liga' -- que hoy no
-- tiene nada -- pasa a tener dos capacidades declaradas.
--
-- `on conflict do nothing` la hace idempotente: correrla dos veces no duplica ni pisa una
-- capacidad que alguien haya dado a mano despues.
--
-- La cancha NO entra en este poblado, y es correcto: todavia no existe `kind = 'cancha'`.
-- Cuando entre (paso siguiente), la ficha de cancha se crea con `cede_cancha` y
-- `organiza_torneos`. Esta tabla no necesita cambiar una linea para eso.
insert into public.organization_capabilities (organization_id, capability)
select p.id, c.capability
from public.professors p
join (
  values
    ('institucion', 'agrupa_equipos'),
    ('institucion', 'organiza_torneos'),
    ('escuela',     'agrupa_equipos'),
    ('escuela',     'organiza_torneos'),
    ('federacion',  'agrupa_instituciones'),
    ('federacion',  'organiza_torneos'),
    ('liga',        'agrupa_instituciones'),
    ('liga',        'organiza_torneos'),
    ('profe',       'organiza_torneos')
) as c(kind, capability) on c.kind = p.kind
on conflict (organization_id, capability) do nothing;


-- -------------------------------------------------------------------------------------
-- 6. Lectura de la tabla nueva
-- -------------------------------------------------------------------------------------
--
-- RLS encendida y DOS politicas, con el mismo par que usan las fichas: el dueno lee lo
-- suyo, el admin administra todo. Sin politica de escritura para el dueno A PROPOSITO:
-- una capacidad no la declara quien la tiene, la otorga la plataforma. Si el dueno pudiera
-- escribirla, cualquiera se daria `organiza_torneos` y la puerta del torneo quedaria
-- abierta de par en par -- el mismo agujero que hoy tiene `venues`, donde el dueno puede
-- escribir su propio `status = 'verified'` porque le falta el trigger que si tienen
-- `professors` y `stores`.
alter table public.organization_capabilities enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'organization_capabilities'
      and policyname = 'owners can read their organization capabilities'
  ) then
    create policy "owners can read their organization capabilities"
    on public.organization_capabilities for select
    to authenticated
    using (app_private.es_mi_organizacion(organization_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'organization_capabilities'
      and policyname = 'admins can manage organization capabilities'
  ) then
    create policy "admins can manage organization capabilities"
    on public.organization_capabilities for all
    to authenticated
    using (app_private.has_role('admin'::public.app_role))
    with check (app_private.has_role('admin'::public.app_role));
  end if;
end $$;
