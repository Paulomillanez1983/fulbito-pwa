-- Tiendas pasa a ser SOLO directorio de datos: se van las promociones, los cupones
-- y el cobro.
--
-- Por que: el riesgo legal de publicar ofertas de terceros depende del grado de
-- participacion de la plataforma. Cobrar por la publicacion es el argumento central
-- con el que se condeno a Mercado Libre ("Claps"), y "destacar" ofertas es lo que la
-- Camara Federal llamo rol activo en "Nike". Un directorio de hechos, declarados por
-- el comercio, sin oferta, sin cobro y sin cupon, queda del lado del "mero canal"
-- neutral que la Justicia protege ("Kosten", "Vergara").
--
-- Las tablas `store_offers` y `offer_redemptions` NO se borran: quedan vacias y sin
-- uso por si algun dia se retoma la funcion. Borrar tablas es irreversible y no aporta
-- nada al objetivo.

-- ---------------------------------------------------------------------------
-- 1. Identidad legal del comerciante
-- ---------------------------------------------------------------------------
-- Es el dato que hace que un reclamo tenga a quien ir a buscar. Sin razon social ni
-- CUIT, el consumidor no tiene responsable identificado y el reclamo termina en Fulbito.

alter table public.stores add column if not exists legal_name text not null default '';
alter table public.stores add column if not exists tax_id text not null default '';
-- Link a la tienda del comerciante (MercadoLibre, tiendanube o la suya). Es un dato
-- que el comerciante declara, no una oferta de Fulbito.
alter table public.stores add column if not exists mercadolibre_url text;

-- NOT VALID a proposito: la restriccion se aplica a las filas nuevas y a las
-- modificadas, sin hacer fallar la migracion si ya hubiera alguna fila vieja con vacio.
alter table public.stores drop constraint if exists stores_legal_identity_check;
alter table public.stores add constraint stores_legal_identity_check
  check (btrim(legal_name) <> '' and btrim(tax_id) <> '') not valid;

-- ---------------------------------------------------------------------------
-- 2. Reportes de la comunidad
-- ---------------------------------------------------------------------------
-- La defensa principal de un intermediario es la baja rapida ante un aviso: la
-- responsabilidad deja de ser subjetiva cuando hubo conocimiento efectivo y no se
-- actuo. Sin canal de reporte, esa diligencia no existe.

create table if not exists public.store_reports (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  reporter_id uuid references public.profiles(id) on delete set null,
  reason text not null check (reason in ('no_existe', 'datos_falsos', 'cerrado', 'contenido', 'otro')),
  note text,
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists store_reports_store_idx on public.store_reports(store_id, status);
create index if not exists store_reports_open_idx on public.store_reports(status, created_at desc);

alter table public.store_reports enable row level security;

-- Se exige sesion: permite seguir el caso y evita que un anonimo inunde la tabla.
create policy "signed in users can report stores"
on public.store_reports for insert
to authenticated
with check (
  reporter_id = (select auth.uid())
  and status = 'open'
);

create policy "reporters can read own reports"
on public.store_reports for select
to authenticated
using (reporter_id = (select auth.uid()));

create policy "admins can manage store reports"
on public.store_reports for all
to authenticated
using (app_private.has_role('admin'))
with check (app_private.has_role('admin'));
