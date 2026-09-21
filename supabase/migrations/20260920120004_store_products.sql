-- Vitrina de productos: cualquier usuario publica lo que vende (guantes, pelotas,
-- reflectores, camaras, indumentaria) con una foto y el link a SU tienda web
-- (MercadoLibre, Tienda Nube, Empretienda o la propia). La venta pasa alla.
--
-- Por que este modelo y no un carrito: la plataforma que cobra, entrega o intermedia
-- la operacion pasa a ser parte de la cadena comercial. Publicar el dato de un tercero
-- y mandar al comprador a donde esa persona vende de verdad mantiene a Fulbito del
-- lado del "mero canal" neutral que la Justicia protege ("Kosten", "Vergara"), con las
-- mismas condiciones que ya se aplican al alta de vendedores: identidad legal visible,
-- aviso de que Fulbito no vende, reporte y baja rapida, y ninguna promocion propia.
--
-- Las dos piezas que hacen que esto sea defendible y no un agujero:
-- 1. El producto SOLO se ve si su vendedor esta activo. El admin verifica la identidad
--    antes de publicar al vendedor, y con eso habilita todo su catalogo.
-- 2. El reporte y la baja son la defensa real del intermediario: la responsabilidad
--    deja de ser subjetiva cuando supo de algo ilicito y no lo retiro.

-- ---------------------------------------------------------------------------
-- 1. Bucket de fotos de producto
-- ---------------------------------------------------------------------------
-- Publico para lectura (las fotos se muestran en una grilla), y cada usuario solo
-- puede escribir dentro de su propia carpeta, que es la primera parte del path.

insert into storage.buckets (id, name, public)
values ('store-photos', 'store-photos', true)
on conflict (id) do nothing;

drop policy if exists "store photos are public" on storage.objects;
create policy "store photos are public"
on storage.objects for select
using (bucket_id = 'store-photos');

drop policy if exists "users upload own store photos" on storage.objects;
create policy "users upload own store photos"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'store-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "users update own store photos" on storage.objects;
create policy "users update own store photos"
on storage.objects for update
to authenticated
using (
  bucket_id = 'store-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "users delete own store photos" on storage.objects;
create policy "users delete own store photos"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'store-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- ---------------------------------------------------------------------------
-- 2. Productos
-- ---------------------------------------------------------------------------
-- `owner_id` se duplica desde `stores` a proposito: las politicas quedan sin joins y
-- sin subconsultas en el caso normal (`owner_id = auth.uid()`), que es el que corre en
-- cada lectura y en cada edicion. La coherencia la garantiza la politica de INSERT, que
-- exige que la tienda sea del mismo usuario.

create table if not exists public.store_products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  category text not null default 'otros',
  photo_url text,
  product_url text,
  status text not null default 'active' check (status in ('active', 'paused', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists store_products_store_idx on public.store_products(store_id, status);
create index if not exists store_products_public_idx on public.store_products(status, created_at desc);
create index if not exists store_products_owner_idx on public.store_products(owner_id);

drop trigger if exists store_products_touch_updated_at on public.store_products;
create trigger store_products_touch_updated_at
before update on public.store_products
for each row execute function app_private.touch_updated_at();

alter table public.store_products enable row level security;

-- El publico solo ve productos activos cuyo vendedor este activo: si el admin suspende
-- al vendedor, su catalogo entero desaparece sin tocar una sola fila de productos.
create policy "public can read live products"
on public.store_products for select
using (
  status = 'active'
  and exists (
    select 1 from public.stores s
    where s.id = store_id and s.status = 'active'
  )
);

create policy "owners can read own products"
on public.store_products for select
to authenticated
using (owner_id = (select auth.uid()));

create policy "owners can create own products"
on public.store_products for insert
to authenticated
with check (
  owner_id = (select auth.uid())
  and status in ('active', 'paused')
  and exists (
    select 1 from public.stores s
    where s.id = store_id and s.owner_id = (select auth.uid())
  )
);

-- El `with check` repite la verificacion de la tienda: sin eso, un vendedor podia
-- mover un producto suyo al catalogo de otro.
create policy "owners can update own products"
on public.store_products for update
to authenticated
using (owner_id = (select auth.uid()))
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.stores s
    where s.id = store_id and s.owner_id = (select auth.uid())
  )
);

create policy "owners can delete own products"
on public.store_products for delete
to authenticated
using (owner_id = (select auth.uid()));

create policy "admins can manage products"
on public.store_products for all
to authenticated
using (app_private.has_role('admin'))
with check (app_private.has_role('admin'));

-- ---------------------------------------------------------------------------
-- 3. Motivo de reporte para productos
-- ---------------------------------------------------------------------------
-- Se suma 'producto' a la lista original: ahora se puede avisar que un producto no
-- corresponde (falsificado, foto que no es, precio que no existe) y no solo que el
-- vendedor este mal.

alter table public.store_reports drop constraint if exists store_reports_reason_check;
alter table public.store_reports add constraint store_reports_reason_check
  check (reason in ('no_existe', 'datos_falsos', 'cerrado', 'contenido', 'producto', 'otro'));
