/*
  QUIEN PIDIO EL TURNO (19/10/2026).

  Un turno `pendiente` sin nombre no le sirve al dueno: recibe el WhatsApp, pero en la lista de
  pedidos no sabe a quien confirmarle. Se guarda el nombre que el jugador escribe al pedir.

  Solo el nombre y nada mas: el telefono ya lo tiene el dueno porque el mensaje le llega por
  WhatsApp, y pedir mas datos en la puerta de la cancha hace que el jugador se vaya.
*/

alter table public.venue_slots
  add column if not exists solicitante text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'venue_slots_solicitante_largo'
      and conrelid = 'public.venue_slots'::regclass
  ) then
    alter table public.venue_slots
      add constraint venue_slots_solicitante_largo
      check (solicitante is null or char_length(solicitante) between 2 and 60);
  end if;
end $$;
