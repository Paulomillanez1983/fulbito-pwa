/* TURNOS CADA 15 MINUTOS (20/10/2026)
   Con 60 minutos de juego y 15 de recambio, los turnos caen 18:00, 19:15, 20:30. La columna
   `hora` no alcanza: se agrega inicio en minutos desde la medianoche y se conserva `hora` para
   las piezas que ya la leen. */

alter table public.venue_slots
  add column if not exists inicio_min smallint;

update public.venue_slots
set inicio_min = (hora * 60)::smallint
where inicio_min is null;

create unique index if not exists venue_slots_inicio_unico
  on public.venue_slots (venue_id, dia, inicio_min)
  where inicio_min is not null;
