-- La vitrina es para la comunidad con cuenta.
--
-- Decision de Fulbito: la tienda que publica un vecino la ve la comunidad que entro a la app,
-- no cualquiera que pase por la portada. Adentro de la ficha de una tienda esta su identidad
-- legal (razon social y CUIT), que es el dato que le da destino a un reclamo: eso no tiene por
-- que quedar publicado en abierto.
--
-- Por que se cambia la POLITICA y no solo la pantalla: la pantalla ya no dibuja la grilla sin
-- sesion, pero eso es una decision de la interfaz. La clave publica de Supabase viaja en el
-- navegador, asi que sin este cambio los datos seguian saliendo por la API para quien armara
-- la consulta a mano. La regla tiene que estar en la base.
--
-- Las politicas de escritura no se tocan: siguen pidiendo sesion y dueno, y el panel de admin
-- sigue leyendo como administrador autenticado (no hay lectura de `stores` del lado del
-- servidor, asi que nadie queda afuera por este cambio).

-- 1. Tiendas activas: solo con sesion.
drop policy if exists "public can read active stores" on public.stores;
create policy "members can read active stores"
on public.stores for select
to authenticated
using (status = 'active');

-- 2. Publicaciones activas de vendedores activos: solo con sesion.
drop policy if exists "public can read live products" on public.store_products;
create policy "members can read live products"
on public.store_products for select
to authenticated
using (
  status = 'active'
  and exists (
    select 1 from public.stores s
    where s.id = store_id and s.status = 'active'
  )
);

-- 3. Fotos: el bucket sigue siendo publico (las imagenes se muestran con un <img src> y un
--    bucket publico las sirve sin firmar, que es lo que permite que el navegador las cachee),
--    pero LISTAR el bucket deja de estar permitido sin sesion. Con la politica anterior
--    cualquiera podia enumerar todas las fotos; con el bucket publico y la ruta exacta se
--    siguen viendo, que es como se ven en la pantalla.
drop policy if exists "store photos are public" on storage.objects;
create policy "store photos are visible"
on storage.objects for select
to authenticated
using (bucket_id = 'store-photos');
