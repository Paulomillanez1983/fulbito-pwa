-- El mapa pide por zona, no el directorio entero.
--
-- Hasta ahora la pantalla de Profes bajaba TODAS las fichas publicadas al telefono:
--   select id, name, neighborhood, kind, disciplines, bio, phone, instagram_url, photo_url,
--          latitude, longitude
--   from professors where status = 'verified'
-- sin `limit`, sin paginacion y sin filtro geografico.
--
-- Con 40 fichas eso anda. Con 4.000, el telefono se queda sin memoria antes de dibujar el primer
-- chinche — y el problema no es el mapa: es que se pide el pais entero para mirar el barrio.
--
-- Esta funcion devuelve lo que hay en un radio y nada mas. El prefiltro por caja (`between`) usa
-- el indice parcial professors_coordinates_idx, que ya existe desde
-- 20260918180000_add_professor_coordinates.sql; la distancia exacta se calcula despues, sobre las
-- pocas filas que sobrevivieron al prefiltro, y el `limit` es la red de seguridad final.
--
-- POR QUE NO POSTGIS: la base no lo tiene habilitado y para 25 km no hace falta. La formula de
-- aca es LA MISMA haversine que usa el cliente en lib/professors.ts (distanceKm), asi que el
-- numero que se filtra y el que se muestra son el mismo. Si algun dia el mapa crece a nivel pais o
-- aparecen consultas por forma, ahi si conviene PostGIS (geography + GiST); hoy seria sumarle una
-- extension a la base para ahorrar una multiplicacion.
--
-- SECURITY INVOKER (el default) A PROPOSITO: la tabla ya permite leer solo las fichas verificadas
-- por RLS (`using (status = 'verified')`), y esta funcion filtra por lo mismo. Con SECURITY
-- DEFINER se saltearia RLS y cualquier error en el `where` filtraria fichas no publicas.
--
-- COMO SE APLICA: pegar en el SQL Editor de Supabase, o `supabase db push`.

create or replace function public.professors_mapa(
  p_lat double precision,
  p_lng double precision,
  p_radio_km double precision default 25,
  p_kinds text[] default null,
  p_limit int default 2000
)
returns table (
  id uuid,
  name text,
  neighborhood text,
  kind text,
  disciplines text[],
  bio text,
  phone text,
  instagram_url text,
  photo_url text,
  latitude numeric,
  longitude numeric,
  km double precision
)
language sql
stable
as $$
  with origen as (
    select
      p_lat::double precision as lat,
      p_lng::double precision as lng,
      -- Un radio absurdo (0 o 5.000 km) rompe el prefiltro por caja o trae el mundo entero.
      greatest(least(coalesce(p_radio_km, 25), 200), 1)::double precision as radio
  ),
  caja as (
    select
      lat,
      lng,
      radio,
      -- Un grado de latitud son ~111 km. El de longitud se acorta con el coseno de la latitud:
      -- en Buenos Aires un grado de longitud son ~92 km, no 111. El `greatest(..., 0.01)` evita
      -- dividir por cero en los polos.
      lat - (radio / 111.0) as lat_min,
      lat + (radio / 111.0) as lat_max,
      lng - (radio / (111.0 * greatest(cos(radians(lat)), 0.01))) as lng_min,
      lng + (radio / (111.0 * greatest(cos(radians(lat)), 0.01))) as lng_max
    from origen
  )
  select
    p.id,
    p.name,
    p.neighborhood,
    p.kind,
    p.disciplines,
    p.bio,
    p.phone,
    p.instagram_url,
    p.photo_url,
    p.latitude,
    p.longitude,
    2 * 6371 * asin(sqrt(
      power(sin(radians(p.latitude::double precision - c.lat) / 2), 2)
      + cos(radians(c.lat)) * cos(radians(p.latitude::double precision))
        * power(sin(radians(p.longitude::double precision - c.lng) / 2), 2)
    )) as km
  from public.professors p
  cross join caja c
  where p.status = 'verified'
    and p.latitude is not null
    and p.longitude is not null
    and p.latitude::double precision between c.lat_min and c.lat_max
    and p.longitude::double precision between c.lng_min and c.lng_max
    and (p_kinds is null or p.kind = any (p_kinds))
    and 2 * 6371 * asin(sqrt(
      power(sin(radians(p.latitude::double precision - c.lat) / 2), 2)
      + cos(radians(c.lat)) * cos(radians(p.latitude::double precision))
        * power(sin(radians(p.longitude::double precision - c.lng) / 2), 2)
    )) <= c.radio
  order by km
  limit greatest(least(coalesce(p_limit, 2000), 5000), 1);
$$;

comment on function public.professors_mapa(double precision, double precision, double precision, text[], int) is
  'Fichas publicadas dentro de un radio, ordenadas por cercania. Es lo que usa el mapa de Profes para no bajar el directorio entero al telefono.';

grant execute on function public.professors_mapa(double precision, double precision, double precision, text[], int) to anon, authenticated;

-- Prueba rapida (Plaza de Mayo):
--   select count(*), min(km), max(km)
--   from public.professors_mapa(-34.6083, -58.3712, 25);
