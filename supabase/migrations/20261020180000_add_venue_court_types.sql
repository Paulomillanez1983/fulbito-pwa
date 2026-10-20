/* VARIOS COMPLEJOS, VARIOS TIPOS DE CANCHA (20/10/2026)

   Un dueno puede tener 1, 5 o 10 sedes, y cada sede puede ofrecer futbol 5, 7, 11 y futsal con
   precio y duracion distintos. El tipo no es una etiqueta decorativa: define cuanto dura el turno
   y cuanto sale.

   El turnero sigue perteneciendo a la SEDE (venues), no al tipo: si dos tipos comparten el mismo
   espacio fisico, sus turnos caen en el mismo calendario y no se pueden pisar. Eso se valida por
   venue_id, no por tipo.
*/

create table if not exists public.venue_court_types (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  tipo text not null check (tipo in ('f5', 'f7', 'f11', 'futsal')),
  precio numeric(12, 2),
  duracion_min smallint not null default 60 check (duracion_min between 15 and 240),
  created_at timestamptz not null default now(),
  unique (venue_id, tipo)
);

create index if not exists venue_court_types_venue on public.venue_court_types (venue_id);

alter table public.venue_court_types enable row level security;

drop policy if exists "cualquiera ve los tipos de cancha" on public.venue_court_types;
create policy "cualquiera ve los tipos de cancha"
  on public.venue_court_types for select using (true);

drop policy if exists "el dueno administra sus tipos de cancha" on public.venue_court_types;
create policy "el dueno administra sus tipos de cancha"
  on public.venue_court_types for all to authenticated
  using (exists (select 1 from public.venues v where v.id = venue_id and v.owner_id = auth.uid()))
  with check (exists (select 1 from public.venues v where v.id = venue_id and v.owner_id = auth.uid()));

/* Cada turno recuerda que se alquilo: f5, f7, f11 o futsal. */
alter table public.venue_slots
  add column if not exists tipo text;

/* Backfill: lo que hoy existe se declara como su primer tipo, con la duracion vigente. */
insert into public.venue_court_types (venue_id, tipo, duracion_min)
select v.id, 'f5', coalesce(v.slot_minutes, 60)
from public.venues v
on conflict (venue_id, tipo) do nothing;
