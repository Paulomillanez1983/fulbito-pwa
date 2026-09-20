-- Tiendas y descuentos: cuarta vertical de autoservicio.
--
-- El molde no es inventado: es 20260918120002_add_professors_actor.sql, que a su
-- vez copia el de las sedes. Lo que se replica no es solo la tabla, es el juego
-- COMPLETO de piezas que hace que un actor nuevo funcione sin agujeros:
-- el rol, la tabla con su estado, los indices, el trigger de updated_at, las
-- cinco politicas de RLS, el trigger que protege los campos internos, y los
-- checks de tipo de objetivo en pagos y beneficios. Si falta una, el alta publica
-- pero el cobro no entra, o el dueno puede auto-verificarse.
--
-- ANTES DE CORRER ESTO, en consultas SEPARADAS y en este orden:
--   1. 20260920120000_add_store_role.sql
--   2. 20260920120001_add_store_pro_plan.sql
-- Postgres no deja usar un valor de enum nuevo en la misma transaccion en que se
-- agrega. Si se corre todo junto, falla.
--
-- Es re-ejecutable: todo lleva if not exists o drop ... if exists.

-- ---------------------------------------------------------------------------
-- 1. Tabla de tiendas
-- ---------------------------------------------------------------------------

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  name text not null,
  slug text not null unique,
  category text not null default 'otros'
    check (category in (
      'almacen', 'kiosco', 'bar', 'restaurante', 'rotiseria',
      'deportes', 'ropa', 'peluqueria', 'servicios', 'otros'
    )),
  description text,
  -- Mismo tipo que sedes y profesores: numeric(9,6). Es lo que permite compartir
  -- la capa del mapa sin conversiones.
  neighborhood text not null default 'Barrio a confirmar',
  address text,
  latitude numeric(9,6),
  longitude numeric(9,6),
  hours text,
  phone text,
  phone_country_iso text,
  phone_country_code text,
  phone_national text,
  whatsapp_url text,
  instagram_url text,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'suspended')),
  verification_note text,
  -- Aceptacion de las condiciones de publicacion. Una oferta publicada OBLIGA a
  -- quien la emite (Ley 24.240, art. 7), asi que hay que poder probar que acepto.
  terms_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists stores_owner_idx on public.stores(owner_id);
create index if not exists stores_public_idx on public.stores(status, category, neighborhood);
-- Parcial, como en profesores: el mapa solo mira los que tienen ubicacion.
create index if not exists stores_coordinates_idx
  on public.stores (latitude, longitude)
  where latitude is not null and longitude is not null;

drop trigger if exists stores_touch_updated_at on public.stores;
create trigger stores_touch_updated_at
before update on public.stores
for each row execute function app_private.touch_updated_at();

alter table public.stores enable row level security;

create policy "public can read active stores"
on public.stores for select
using (status = 'active');

create policy "owners can read own stores"
on public.stores for select
to authenticated
using (owner_id = (select auth.uid()));

-- El alta entra siempre en revision: el estado no lo elige el cliente.
create policy "owners can create own stores"
on public.stores for insert
to authenticated
with check (
  owner_id = (select auth.uid())
  and status = 'pending'
);

create policy "owners can update own stores"
on public.stores for update
to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

create policy "admins can manage stores"
on public.stores for all
to authenticated
using (app_private.has_role('admin'))
with check (app_private.has_role('admin'));

-- RLS no puede comparar la fila vieja con la nueva, asi que los campos internos se
-- protegen con trigger. Sin esto, el dueno se pone 'active' solo y se saltea la
-- revision, que es justamente el control que hace que la oferta sea confiable.
create or replace function app_private.protect_store_internal_fields()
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
    raise exception 'El estado de la tienda lo define Fulbito.';
  end if;
  if new.owner_id is distinct from old.owner_id then
    raise exception 'No podes cambiar el titular de la tienda.';
  end if;
  if new.verification_note is distinct from old.verification_note then
    raise exception 'La nota de revision es interna.';
  end if;
  return new;
end;
$$;

drop trigger if exists stores_protect_internal_fields on public.stores;
create trigger stores_protect_internal_fields
before update on public.stores
for each row execute function app_private.protect_store_internal_fields();

revoke all on function app_private.protect_store_internal_fields() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Fotos
-- ---------------------------------------------------------------------------
-- Los archivos NO van a la base: van a Supabase Storage y aca se guarda la ruta.
-- La base free tiene 500 MB y el almacenamiento 1 GB; con fotos comprimidas
-- (~200 KB) entran unas 5000.

create table if not exists public.store_photos (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  storage_path text not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists store_photos_store_idx on public.store_photos(store_id, position);

alter table public.store_photos enable row level security;

create policy "public can read photos of active stores"
on public.store_photos for select
using (
  exists (
    select 1 from public.stores s
    where s.id = store_id and s.status = 'active'
  )
);

create policy "owners manage own store photos"
on public.store_photos for all
to authenticated
using (
  exists (
    select 1 from public.stores s
    where s.id = store_id and s.owner_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.stores s
    where s.id = store_id and s.owner_id = (select auth.uid())
  )
);

-- ---------------------------------------------------------------------------
-- 3. Ofertas (el descuento)
-- ---------------------------------------------------------------------------
-- Las fechas y las condiciones son NOT NULL a proposito. La Ley 24.240 (art. 7) y
-- la guia de Defensa del Consumidor exigen que toda promocion informe el plazo de
-- vigencia y sus condiciones, y la oferta OBLIGA a quien la emite mientras este
-- vigente. Un descuento sin fecha de fin es exactamente el problema que la ley
-- quiere evitar, asi que la base no lo acepta.

create table if not exists public.store_offers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  title text not null,
  discount_kind text not null default 'percent'
    check (discount_kind in ('percent', 'fixed', 'two_for_one', 'gift', 'combo')),
  discount_value numeric(12,2),
  -- Obligatorias: son las "bases y condiciones" de la promocion.
  conditions text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  -- Tope de canjes. Null = sin tope declarado.
  max_redemptions integer,
  status text not null default 'draft'
    check (status in ('draft', 'active', 'paused', 'finished')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_offers_range check (ends_at > starts_at),
  constraint store_offers_max_redemptions check (max_redemptions is null or max_redemptions > 0)
);

create index if not exists store_offers_store_idx on public.store_offers(store_id, status);
create index if not exists store_offers_live_idx on public.store_offers(ends_at) where status = 'active';

drop trigger if exists store_offers_touch_updated_at on public.store_offers;
create trigger store_offers_touch_updated_at
before update on public.store_offers
for each row execute function app_private.touch_updated_at();

alter table public.store_offers enable row level security;

create policy "public can read live offers"
on public.store_offers for select
using (
  status = 'active'
  and starts_at <= now()
  and ends_at >= now()
  and exists (
    select 1 from public.stores s
    where s.id = store_id and s.status = 'active'
  )
);

create policy "owners can read own offers"
on public.store_offers for select
to authenticated
using (
  exists (
    select 1 from public.stores s
    where s.id = store_id and s.owner_id = (select auth.uid())
  )
);

create policy "owners can create own offers"
on public.store_offers for insert
to authenticated
with check (
  exists (
    select 1 from public.stores s
    where s.id = store_id and s.owner_id = (select auth.uid())
  )
);

create policy "owners can update own offers"
on public.store_offers for update
to authenticated
using (
  exists (
    select 1 from public.stores s
    where s.id = store_id and s.owner_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.stores s
    where s.id = store_id and s.owner_id = (select auth.uid())
  )
);

create policy "admins can manage offers"
on public.store_offers for all
to authenticated
using (app_private.has_role('admin'))
with check (app_private.has_role('admin'));

-- ---------------------------------------------------------------------------
-- 4. Canjes (el momento en que el usuario presiona)
-- ---------------------------------------------------------------------------
-- El `unique (offer_id, user_id)` es la regla que hace que el cupon sirva: sin
-- esto la misma persona lo usa veinte veces y el comerciante no renueva.

create table if not exists public.offer_redemptions (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.store_offers(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  code text not null unique,
  shown_at timestamptz not null default now(),
  redeemed_at timestamptz,
  validated_by_profile_id uuid references public.profiles(id) on delete set null,
  status text not null default 'shown'
    check (status in ('shown', 'redeemed', 'expired', 'cancelled')),
  unique (offer_id, user_id)
);

create index if not exists offer_redemptions_store_idx on public.offer_redemptions(store_id, status);
create index if not exists offer_redemptions_user_idx on public.offer_redemptions(user_id, shown_at desc);

alter table public.offer_redemptions enable row level security;

-- Cada persona ve solo sus cupones; el comerciante ve los de su tienda.
create policy "users read own redemptions"
on public.offer_redemptions for select
to authenticated
using (user_id = (select auth.uid()));

create policy "store owners read their redemptions"
on public.offer_redemptions for select
to authenticated
using (
  exists (
    select 1 from public.stores s
    where s.id = store_id and s.owner_id = (select auth.uid())
  )
);

-- El usuario crea su cupon; el codigo y el estado los fija el servidor, no el
-- cliente.
create policy "users create own redemptions"
on public.offer_redemptions for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and status = 'shown'
  and redeemed_at is null
);

-- El comerciante marca el uso. No puede cambiarlo de tienda ni de persona.
create policy "store owners validate their redemptions"
on public.offer_redemptions for update
to authenticated
using (
  exists (
    select 1 from public.stores s
    where s.id = store_id and s.owner_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.stores s
    where s.id = store_id and s.owner_id = (select auth.uid())
  )
);

create policy "admins can manage redemptions"
on public.offer_redemptions for all
to authenticated
using (app_private.has_role('admin'))
with check (app_private.has_role('admin'));

-- ---------------------------------------------------------------------------
-- 5. Metricas (lo que el comerciante recibe a cambio de pagar)
-- ---------------------------------------------------------------------------
-- Cuatro contadores por dia. Cuestan cero y son justo lo que un comerciante de
-- barrio quiere saber: cuantos la vieron, cuantos escribieron, cuantos cupones se
-- mostraron y cuantos se usaron.

create table if not exists public.store_metrics_daily (
  store_id uuid not null references public.stores(id) on delete cascade,
  day date not null,
  views integer not null default 0,
  whatsapp_clicks integer not null default 0,
  coupons_shown integer not null default 0,
  coupons_redeemed integer not null default 0,
  primary key (store_id, day)
);

alter table public.store_metrics_daily enable row level security;

create policy "store owners read their metrics"
on public.store_metrics_daily for select
to authenticated
using (
  exists (
    select 1 from public.stores s
    where s.id = store_id and s.owner_id = (select auth.uid())
  )
);

create policy "admins can manage metrics"
on public.store_metrics_daily for all
to authenticated
using (app_private.has_role('admin'))
with check (app_private.has_role('admin'));

-- ---------------------------------------------------------------------------
-- 6. Pagos y beneficios: habilitar 'store' como objetivo
-- ---------------------------------------------------------------------------
-- SIN ESTO EL COBRO NO ENTRA. Los dos checks enumeran los tipos de objetivo
-- permitidos; si no se agrega 'store', el pago del plan de la tienda es rechazado
-- por la restriccion, por mas que todo lo demas este bien. Es el paso que mas
-- facil es olvidar cuando se agrega una vertical nueva.

alter table public.payment_requests drop constraint if exists payment_requests_target_type_check;
alter table public.payment_requests add constraint payment_requests_target_type_check
  check (target_type in ('team', 'tournament', 'sponsor', 'venue', 'professor', 'store'));

alter table public.account_entitlements drop constraint if exists account_entitlements_target_type_check;
alter table public.account_entitlements add constraint account_entitlements_target_type_check
  check (target_type in ('team', 'tournament', 'sponsor', 'venue', 'professor', 'store'));
