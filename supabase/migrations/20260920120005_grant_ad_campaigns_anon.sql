-- Permiso de lectura de anuncios para quien entra sin sesion.
--
-- La politica "public can read active ad campaigns" ya permitia leer las campanas
-- activas y dentro de fecha, pero al rol `anon` le faltaba el permiso de TABLA: en
-- Postgres la politica no alcanza, se necesita ademas el GRANT. La lectura contestaba
-- 401 (medido con la clave publica: `stores` responde, `ad_campaigns` no).
--
-- Consecuencia sin esto: los avisos no se ven para quien entra sin sesion, ni desde el
-- servidor cuando no hay usuario. La vitrina de Tiendas es publica, asi que el espacio
-- publicitario que Fulbito quiera vender no se mostraria a buena parte de la gente.
--
-- No abre nada de mas: la politica sigue limitando a `status = 'active'` y a las fechas
-- vigentes, asi que el publico solo puede leer lo que ya esta publicado.

grant select on public.ad_campaigns to anon;
