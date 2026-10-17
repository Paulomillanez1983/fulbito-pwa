-- =====================================================================================
-- LA CANCHA, ORGANIZADORA: se le SUMA el padron, no se le cambia nada
-- =====================================================================================
--
-- PEDIDO DEL DUENO: "dejes perfectos los organizadores y canchas, asi como esta actualmente,
-- pero que sea organizador tambien".
--
-- LO QUE HOY ES UNA CANCHA (verificado contra la base de produccion)
--
--   `public.venues`: price_per_hour, inscription_fee, commission_rate, format_prices,
--   field_modes, surface, gallery_urls, cover/logo/marker/card/hero, media_frame,
--   latitude/longitude + indice parcial, open_hours, google_maps_url, phone compuesto.
--   Dueño: `owner_id -> profiles`. Lectura publica total (`using(true)`). Ficha publica en
--   `/v/[slug]`, con la misma CSS que `/p/[slug]` a proposito.
--
--   NADA DE ESO SE TOCA. Ni una columna, ni una politica, ni el precio, ni el mapa, ni la
--   lectura publica. La cancha sigue siendo exactamente la cancha que ya es.
--
-- LO QUE LE FALTABA (ocho distancias, medidas una por una)
--
--   1. Identidad de organizador: `venues` no tiene `kind` y no puede ser `organization_id`
--      de nada. Una ficha de cancha tiene que existir en el padron (`professors`).
--   2. Autoria: el torneo de una cancha nace con `organizer_id = auth.uid()` -- la PERSONA,
--      no la cancha. Lo unico que la liga es `commercial_source_venue_id`.
--   3. Proteccion de campos internos: `venues` es la UNICA de las tres tablas de actor SIN
--      trigger `protect_*_internal_fields`. `professors` y `stores` lo tienen; `venues` no.
--      Sin el, y con una politica de UPDATE sobre la fila propia, **el dueño de una cancha
--      puede escribirse `status = 'verified'`**. Esta es la brecha de seguridad mas concreta
--      del area, y se cierra en esta migracion.
--   4. Rol propio: hoy es `venue_owner`, igual que un colegio, una escuela y una federacion.
--      Eso NO se toca aca: el rol se deduce (`lib/rol-predeterminado.ts`) y su granularidad
--      va en el paso de presentacion.
--   5. Via de otorgamiento automatico del plan: los profesores verificados reciben
--      `professor_pro` por trigger; la cancha no tiene equivalente. **Tampoco se toca aca**:
--      otorgar un plan es una decision comercial, no de modelo.
--   6. Puerta de torneo por ficha: su camino es `venue_pro_included`. Sigue igual: cambiarlo
--      es decidir quien tiene derecho a una copa gratis, y eso va aparte.
--   7. Lectura con estado: `venues` es publica total; `professors` expone solo `verified`.
--      **La asimetria se conserva Y ES CORRECTA**: un profe es una persona y su direccion es
--      privada; una cancha es un lugar y que la encuentren ES el producto. Restringir esa
--      lectura romperia `/v/[slug]` y el directorio para arreglar un problema que no es de
--      lectura. Se protege la ESCRITURA, no se cierra la lectura.
--   8. Nomenclatura: `featured_venue` (plan) vs `venue_pro_included` (origen de torneo). No
--      se toca: renombrar un enum obliga a recrear el tipo, con riesgo real y ganancia cero.
--
-- COMO SE RESUELVE: UNA FICHA QUE ESPEJA A LA CANCHA
--
--   `venues.organization_id -> professors(id)`, y esa ficha es `kind = 'cancha'`.
--   Un FK real (no una referencia polimorfica sin integridad), y una sola tabla de padron
--   para los cinco organizadores. La cancha conserva TODOS sus datos comerciales donde
--   estan; la ficha aporta la identidad que le faltaba.
--
--   El costo, dicho sin maquillaje: `name` y `neighborhood` quedan en dos lugares. Se paga
--   con un trigger de sincronia, y es preferible a mover el `slug` de las canchas y romper
--   `/v/[slug]`. Con cuatro canchas, la duplicacion de un campo es la opcion barata.
--
--   La ficha nace `pending_pro`, igual que cualquier otra: la politica de INSERT de
--   `professors` exige ese estado y NO se cambia. Una cancha no se auto-verifica.
--
-- Es aditiva e idempotente. No borra una sola fila ni una sola politica.
-- =====================================================================================


-- -------------------------------------------------------------------------------------
-- 1. EL UNICO MAPA DE `kind` -> CAPACIDADES
-- -------------------------------------------------------------------------------------
--
-- El paso anterior poblo las capacidades con una lista `values` escrita a mano. Eso dejaba
-- DOS lugares diciendo lo mismo -- exactamente la enfermedad que se esta curando. Aca se
-- centraliza en una funcion, y el poblado pasa a usarla.
--
-- `immutable` a proposito: no lee tablas, solo traduce un texto. Asi el planner la puede
-- evaluar una vez.
create or replace function app_private.capacidades_del_tipo(p_kind text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_kind
    when 'institucion' then array['agrupa_equipos', 'organiza_torneos']
    when 'escuela'     then array['agrupa_equipos', 'organiza_torneos']
    when 'federacion'  then array['agrupa_instituciones', 'organiza_torneos']
    when 'liga'        then array['agrupa_instituciones', 'organiza_torneos']
    when 'profe'       then array['organiza_torneos']
    /* La cancha presta su sede y organiza competencia; NO agrupa equipos: no tiene
       categorias propias con plantel, tiene canchas. */
    when 'cancha'      then array['cede_cancha', 'organiza_torneos']
    else array[]::text[]
  end;
$$;

comment on function app_private.capacidades_del_tipo(text) is
  'kind -> capacidades. Es el UNICO lugar donde vive esa traduccion.';


-- -------------------------------------------------------------------------------------
-- 2. `cancha` entra al padron
-- -------------------------------------------------------------------------------------
alter table public.professors drop constraint if exists professors_kind_check;
alter table public.professors add constraint professors_kind_check
  check (kind in ('profe', 'institucion', 'escuela', 'federacion', 'liga', 'cancha'));

comment on column public.professors.kind is
  'Que es la ficha: profe (una persona), institucion (un club), escuela, federacion, liga o cancha. La cancha espeja una fila de `venues` (1:1) y existe para que pueda organizar en su nombre.';


-- -------------------------------------------------------------------------------------
-- 3. La unicidad por tipo, con la cancha afuera
-- -------------------------------------------------------------------------------------
--
-- `professors_una_por_tipo` impide que una cuenta tenga dos fichas del mismo tipo. Para el
-- directorio esta bien: un club es uno, una escuela es una.
--
-- Para la cancha NO sirve: una cuenta puede tener varias canchas, y cada una necesita SU
-- ficha, porque `organization_id` tiene que distinguir cual organiza. El tope de canchas ya
-- lo pone `venues` (cada fila es una cancha de alguien); aca no hace falta un segundo tope.
--
-- Se REDEFINE la regla, no se elimina: los otros cinco tipos siguen con una ficha cada uno.
drop index if exists professors_una_por_tipo;
create unique index professors_una_por_tipo
  on public.professors (owner_id, kind)
  where owner_id is not null
    and status <> 'rejected'
    and kind <> 'cancha';


-- -------------------------------------------------------------------------------------
-- 4. El vinculo
-- -------------------------------------------------------------------------------------
alter table public.venues
  add column if not exists organization_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'venues_organization_id_fkey' and conrelid = 'public.venues'::regclass
  ) then
    alter table public.venues
      add constraint venues_organization_id_fkey
      foreign key (organization_id) references public.professors(id) on delete set null;
  end if;
end $$;

-- `on delete set null` y no `cascade`: borrar la ficha del organizador NO puede borrar la
-- cancha. La cancha existia antes del padron y tiene que seguir existiendo si la ficha se va.
create index if not exists venues_organization_id_idx
  on public.venues (organization_id);

comment on column public.venues.organization_id is
  'La ficha de organizador (professors.kind=cancha) que espeja esta cancha. 1:1. on delete set null: la cancha sobrevive a su ficha.';


-- -------------------------------------------------------------------------------------
-- 5. Retro-poblar las canchas que ya existen
-- -------------------------------------------------------------------------------------
--
-- Se corre ANTES de crear los triggers de proteccion: asi la escritura de esta migracion no
-- depende de ellos.
--
-- El slug se resuelve con un bucle porque `professors.slug` es unico y el de la cancha puede
-- chocar con el de un club. Es el mismo criterio que usaria cualquiera: si esta tomado, se
-- le agrega un sufijo estable.
do $$
declare
  v_venue record;
  v_ficha uuid;
  v_slug text;
begin
  for v_venue in
    select id, owner_id, name, slug, neighborhood
    from public.venues
    where organization_id is null
    order by created_at
  loop
    /* Una cancha sin dueño no puede tener ficha: `owner_id` es lo que la hace "mia", y sin
       el la ficha no le serviria a nadie. Se saltea y se deja dicho. */
    if v_venue.owner_id is null then
      continue;
    end if;

    v_slug := coalesce(nullif(btrim(v_venue.slug), ''), 'cancha');
    while exists (select 1 from public.professors p where p.slug = v_slug) loop
      v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
    end loop;

    insert into public.professors (owner_id, name, slug, neighborhood, kind, status)
    values (
      v_venue.owner_id,
      coalesce(nullif(btrim(v_venue.name), ''), 'Cancha'),
      v_slug,
      coalesce(nullif(btrim(v_venue.neighborhood), ''), 'Barrio a confirmar'),
      'cancha',
      'pending_pro'
    )
    returning id into v_ficha;

    update public.venues
       set organization_id = v_ficha
     where id = v_venue.id;
  end loop;
end $$;


-- -------------------------------------------------------------------------------------
-- 6. Converger las capacidades con el mapa unico
-- -------------------------------------------------------------------------------------
--
-- Repite el poblado del paso anterior, ahora desde `capacidades_del_tipo`. Es el mismo
-- resultado para las fichas que ya estaban, MAS las canchas recien creadas. `on conflict do
-- nothing` lo hace idempotente y no pisa una capacidad dada a mano.
insert into public.organization_capabilities (organization_id, capability)
select p.id, c.capability
from public.professors p
cross join lateral unnest(app_private.capacidades_del_tipo(p.kind)) as c(capability)
on conflict (organization_id, capability) do nothing;


-- -------------------------------------------------------------------------------------
-- 7. La cancha nace con su ficha (hacia adelante)
-- -------------------------------------------------------------------------------------
--
-- Para que el padron no se vuelva a llenar de huecos: toda cancha nueva crea su ficha.
--
-- Es BEFORE INSERT y no AFTER a proposito: asi `new.organization_id` se setea en la MISMA
-- fila que se esta insertando, sin un UPDATE extra y sin disparar triggers de update. Si el
-- INSERT de la cancha falla despues, la transaccion se lleva la ficha: no queda huerfana.
create or replace function app_private.ficha_de_cancha_antes_de_insertar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ficha uuid;
  v_slug text;
begin
  /* Ya viene con ficha (retro-poblado o importacion): no se toca. */
  if new.owner_id is null or new.organization_id is not null then
    return new;
  end if;

  v_slug := coalesce(nullif(btrim(new.slug), ''), 'cancha');
  while exists (select 1 from public.professors p where p.slug = v_slug) loop
    v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
  end loop;

  insert into public.professors (owner_id, name, slug, neighborhood, kind, status)
  values (
    new.owner_id,
    coalesce(nullif(btrim(new.name), ''), 'Cancha'),
    v_slug,
    coalesce(nullif(btrim(new.neighborhood), ''), 'Barrio a confirmar'),
    'cancha',
    'pending_pro'
  )
  returning id into v_ficha;

  insert into public.organization_capabilities (organization_id, capability)
  select v_ficha, c.capability
  from unnest(app_private.capacidades_del_tipo('cancha')) as c(capability)
  on conflict (organization_id, capability) do nothing;

  new.organization_id := v_ficha;
  return new;
end;
$$;

drop trigger if exists venues_ficha_de_cancha on public.venues;
create trigger venues_ficha_de_cancha
before insert on public.venues
for each row execute function app_private.ficha_de_cancha_antes_de_insertar();


-- -------------------------------------------------------------------------------------
-- 8. La ficha sigue a la cancha cuando cambia el nombre
-- -------------------------------------------------------------------------------------
--
-- El costo de espejar un campo: si el dueño cambia el nombre de la cancha desde
-- `/mis-canchas` (que hace un PATCH sobre `venues`), la ficha quedaria vieja y el
-- organizador apareceria con el nombre anterior en los torneos. Este trigger lo evita.
create or replace function app_private.sincronizar_ficha_de_cancha()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.organization_id is null then
    return new;
  end if;

  if new.name is distinct from old.name
     or new.neighborhood is distinct from old.neighborhood then
    update public.professors
       set name = coalesce(nullif(btrim(new.name), ''), 'Cancha'),
           neighborhood = coalesce(nullif(btrim(new.neighborhood), ''), 'Barrio a confirmar')
     where id = new.organization_id;
  end if;

  return new;
end;
$$;

drop trigger if exists venues_sincronizar_ficha on public.venues;
create trigger venues_sincronizar_ficha
after update on public.venues
for each row execute function app_private.sincronizar_ficha_de_cancha();


-- -------------------------------------------------------------------------------------
-- 9. CERRAR LA BRECHA: la cancha tambien protege sus campos internos
-- -------------------------------------------------------------------------------------
--
-- Antes de esta migracion, `venues` era la UNICA de las tres tablas de actor sin este
-- trigger (verificado: `professors` y `stores` lo tienen). Con la politica de UPDATE sobre
-- la fila propia -- `owner_id = auth.uid()` -- el dueño podia escribir su propio
-- `status = 'verified'`, su `verification_note`, y regalarse la cancha la aprobacion que la
-- plataforma tiene que dar.
--
-- Es el MISMO cuerpo y el MISMO criterio que `protect_professor_internal_fields` y
-- `protect_store_internal_fields`. Se repite en vez de generalizarse porque los tres
-- protegen columnas distintas de tablas distintas; generalizarlo seria una funcion que
-- recibe nombres de columna por texto, que es mas fragil que tres funciones explicitas.
--
-- `service_role` y el admin siguen pudiendo: la aprobacion y la sancion son de la
-- plataforma, y sus paneles ya escriben con esos permisos.
create or replace function app_private.protect_venue_internal_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() = 'service_role' or app_private.has_role('admin') then
    return new;
  end if;
  if new.status is distinct from old.status then
    raise exception 'El estado de la cancha lo define Fulbito.';
  end if;
  if new.owner_id is distinct from old.owner_id then
    raise exception 'No podes cambiar el titular de la cancha.';
  end if;
  if new.verification_note is distinct from old.verification_note then
    raise exception 'La nota de verificacion es interna.';
  end if;
  return new;
end;
$$;

revoke all on function app_private.protect_venue_internal_fields() from public, anon, authenticated;

drop trigger if exists venues_protect_internal_fields on public.venues;
create trigger venues_protect_internal_fields
before update on public.venues
for each row execute function app_private.protect_venue_internal_fields();


-- -------------------------------------------------------------------------------------
-- 10. Permisos de las funciones de trigger
-- -------------------------------------------------------------------------------------
-- Son funciones de trigger: nadie las llama a mano. Mismo criterio que el resto.
revoke all on function app_private.ficha_de_cancha_antes_de_insertar() from public, anon, authenticated;
revoke all on function app_private.sincronizar_ficha_de_cancha() from public, anon, authenticated;
revoke all on function app_private.capacidades_del_tipo(text) from public, anon;
grant execute on function app_private.capacidades_del_tipo(text) to authenticated;
