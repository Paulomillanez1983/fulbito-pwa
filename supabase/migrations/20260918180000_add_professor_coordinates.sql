-- Ubicacion de los profesores, para poder mostrarlos en el mapa.
--
-- Los profesores solo tenian `neighborhood` (texto) y un link de Google Maps. Sin
-- coordenadas no se pueden dibujar en el mapa, y sin coordenadas no hay forma de
-- mostrar "profes cerca tuyo" como si hacen las canchas.
--
-- Se replica EXACTAMENTE el mismo patron que ya usan las sedes desde junio en
-- 20260609121457_add_venue_coordinates.sql: mismos tipos, mismo indice parcial.
-- Reutilizar el patron existente es lo que permite compartir el selector de
-- ubicacion y la capa del mapa sin escribir nada nuevo.

alter table public.professors
  add column if not exists latitude numeric(9,6),
  add column if not exists longitude numeric(9,6);

-- Indice parcial: el mapa y el "cerca de mi" solo miran los que tienen ubicacion.
create index if not exists professors_coordinates_idx
  on public.professors (latitude, longitude)
  where latitude is not null and longitude is not null;

-- Se dejan NULL a proposito: un profe que no cargo su ubicacion sigue apareciendo
-- en la lista de tarjetas, solo que no se dibuja en el mapa. Inventarle un punto
-- seria mandar gente a una direccion equivocada.
--
-- Diagnostico desde el SQL Editor:
--   select count(*) filter (where latitude is not null) as con_ubicacion,
--          count(*) as total
--   from public.professors;
