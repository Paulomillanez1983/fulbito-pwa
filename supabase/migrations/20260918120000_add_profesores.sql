-- ============================================================================
-- Profesores — personas que dictan clases o entrenamientos
-- ----------------------------------------------------------------------------
-- Dos cosas:
--   1) Agrega el valor 'profesor' al enum public.app_role, para que una cuenta
--      pueda entrar con ese rol desde /auth/callback.
--   2) Crea public.professors: la ficha publica del profesor, con RLS de
--      lectura publica y escritura restringida al dueno de cada fila.
--
-- OJO: en Postgres un valor de enum recien agregado NO puede usarse dentro de
-- la misma transaccion que lo agrega. Por eso este archivo no menciona
-- 'profesor' en ninguna policy: las policies se apoyan en el rol
-- `authenticated` y en owner_id = auth.uid().
-- ============================================================================

alter type public.app_role add value if not exists 'profesor';

create table if not exists public.professors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null,
  headline text not null,
  specialty text not null,
  venue_id uuid references public.venues(id) on delete set null,
  neighborhood text,
  availability text,
  price_note text,
  phone text,
  photo_url text,
  status text not null default 'published',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Una sola ficha por cuenta: evita duplicados si se reenvia el formulario.
create unique index if not exists professors_owner_unique
  on public.professors (owner_id);

create index if not exists professors_status_idx
  on public.professors (status);

create index if not exists professors_specialty_idx
  on public.professors (specialty);

create index if not exists professors_venue_idx
  on public.professors (venue_id);

alter table public.professors enable row level security;

-- Lectura publica: el directorio de profes es visible sin iniciar sesion,
-- igual que las canchas.
create policy "professors are public"
  on public.professors for select
  using (true);

create policy "users can publish their own professor profile"
  on public.professors for insert
  to authenticated
  with check (owner_id = auth.uid());

create policy "professors can update their own profile"
  on public.professors for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy "professors can delete their own profile"
  on public.professors for delete
  to authenticated
  using (owner_id = auth.uid());

grant select on public.professors to anon, authenticated;
grant insert, update, delete on public.professors to authenticated;

-- Reutiliza el helper que ya existe desde la migracion inicial.
drop trigger if exists professors_touch_updated_at on public.professors;
create trigger professors_touch_updated_at
  before update on public.professors
  for each row execute function app_private.touch_updated_at();
