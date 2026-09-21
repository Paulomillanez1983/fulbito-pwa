-- Credenciales de los canales de transmision (hoy solo Kick).
--
-- Guarda el refresh token del canal autorizado. **Kick rota el refresh token en cada uso**, asi
-- que no puede vivir en una variable de entorno: las variables son de solo lectura para la app y
-- el token viejo quedaria invalido al primer refresco. Con la fila en la base, la app guarda el
-- nuevo y la conexion no se corta.
--
-- Sin politicas de acceso a proposito: la leen y la escriben solo las rutas del servidor con la
-- clave de servicio (que no pasa por RLS). Ninguna sesion de usuario puede ver el token.
create table if not exists public.live_stream_credentials (
  provider text primary key,
  refresh_token text not null,
  updated_at timestamptz not null default now()
);

alter table public.live_stream_credentials enable row level security;

revoke all on public.live_stream_credentials from anon, authenticated;
