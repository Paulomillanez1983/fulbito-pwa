-- Direccion y clave del canal de Kick.
--
-- Hasta ahora esta tabla guardaba solo el refresh token de OAuth. Pero para Kick hay un camino
-- mas corto: la direccion y la clave del canal se pueden copiar una vez del panel de Kick y
-- guardarlas aca, y **no rotan** (a diferencia del refresh token). Con eso la app puede darle la
-- direccion y la clave a quien transmite sin depender de la aplicacion de la API (que exige 2FA).
--
-- Sigue sin politicas de acceso: solo lo lee y escribe el servidor con la clave de servicio.
alter table public.live_stream_credentials
  add column if not exists stream_url text,
  add column if not exists stream_key text;
