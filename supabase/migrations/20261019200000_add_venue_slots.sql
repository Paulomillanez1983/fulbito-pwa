/*
  HORARIOS DE LA CANCHA (19/10/2026)

  El problema: la ficha dice el precio y el telefono, pero no QUE HORARIOS ESTAN LIBRES. El
  jugador escribe "tenes cancha el sabado?", el dueno contesta uno por uno, y la mitad de las
  consultas muere ahi. El dato existe -el dueno sabe que turnos tiene tomados- pero vive en su
  cabeza o en un cuaderno.

  Esta tabla es ese cuaderno, en el backend. Una fila = un turno que NO esta libre.
  Lo que no tiene fila, esta libre: asi el dueno solo carga lo que ocupa y no tiene que
  mantener una grilla entera.

  Estados:
    ocupado     el dueno lo marco (turno viejo, cancha en reparacion, fecha bloqueada)
    pendiente   alguien lo pidio y todavia no hay confirmacion
    confirmado  el dueno acepto y el turno quedo tomado

  `pendiente` existe para que la UI pueda mostrarlo sin mentir: un turno pedido no es un turno
  libre, pero tampoco es una reserva confirmada. Sin ese estado, el jugador vuelve a pedir el
  mismo horario que ya pidio otro.
*/

create table if not exists public.venue_slots (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  dia date not null,
  hora smallint not null check (hora between 0 and 23),
  duracion_min smallint not null default 60 check (duracion_min between 30 and 240),
  estado text not null default 'ocupado' check (estado in ('ocupado', 'pendiente', 'confirmado')),
  nota text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

/* Un solo estado por cancha, dia y hora: dos filas para el mismo turno es la forma mas facil
   de que el calendario muestre dos verdades distintas. */
create unique index if not exists venue_slots_turno_unico
  on public.venue_slots (venue_id, dia, hora);

create index if not exists venue_slots_por_cancha_y_dia
  on public.venue_slots (venue_id, dia);

alter table public.venue_slots enable row level security;

/* El jugador necesita ver que esta tomado para no pedir dos veces lo mismo: es dato publico,
   igual que el precio. No se expone `nota` ni quien lo cargo en la vista publica (eso lo
   resuelve la app al consultar), pero la fila en si no tiene nada privado. */
create policy "cualquiera ve los turnos de una cancha"
on public.venue_slots for select
using (true);

create policy "el dueno carga turnos de su cancha"
on public.venue_slots for insert
to authenticated
with check (
  exists (
    select 1 from public.venues v
    where v.id = venue_id and v.owner_id = auth.uid()
  )
);

create policy "el dueno actualiza turnos de su cancha"
on public.venue_slots for update
to authenticated
using (
  exists (
    select 1 from public.venues v
    where v.id = venue_id and v.owner_id = auth.uid()
  )
);

create policy "el dueno borra turnos de su cancha"
on public.venue_slots for delete
to authenticated
using (
  exists (
    select 1 from public.venues v
    where v.id = venue_id and v.owner_id = auth.uid()
  )
);

/* updated_at a mano: no hay trigger generico en el proyecto y agregar uno solo para esto
   mete una dependencia que despues nadie recuerda. */
create or replace function app_private.tocar_venue_slot()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists venue_slots_tocar on public.venue_slots;
create trigger venue_slots_tocar
before update on public.venue_slots
for each row execute function app_private.tocar_venue_slot();

/*
  LA DURACION LA DEFINE CADA CANCHA (19/10/2026).

  Un futbol 5 se alquila por hora; un 7 vs 7 o un 11 vs 11 suelen ser 90 minutos, y hay complejos
  que venden bloques de 2 horas. Fijar 60 en el codigo obliga al dueno a mentir en su calendario.
  Por eso el valor vive en la cancha, no en la tabla de turnos: un solo lugar para cambiarlo.
*/
alter table public.venues
  add column if not exists slot_minutes smallint not null default 60;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'venues_slot_minutes_rango'
      and conrelid = 'public.venues'::regclass
  ) then
    alter table public.venues
      add constraint venues_slot_minutes_rango
      check (slot_minutes between 30 and 240);
  end if;
end $$;