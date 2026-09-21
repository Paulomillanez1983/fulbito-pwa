-- Logo de la tienda.
--
-- La vidriera tiene que mostrar TIENDAS, no solo productos: la unidad de navegacion es
-- el comercio (con su logo y su nombre) y adentro estan sus publicaciones. Sin logo la
-- grilla no tiene con que identificarse y todas las tiendas se ven iguales.
--
-- Es nullable a proposito: la ficha se muestra igual sin logo, usando la primera foto de
-- sus productos y, si tampoco hay, las iniciales del nombre. Obligarlo demoraria el alta
-- de los primeros vendedores.

alter table public.stores add column if not exists logo_url text;
