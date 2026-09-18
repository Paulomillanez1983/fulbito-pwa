-- Notificaciones push: donde vive la direccion de cada dispositivo.
--
-- El service worker ya manejaba el evento `push` desde antes; lo que faltaba era
-- guardar la suscripcion del dispositivo y tener desde donde enviarle. Sin esta
-- tabla no hay a donde mandar el aviso: es la "direccion" del telefono.
--
-- Una fila por dispositivo: la misma persona puede tener el celular y la compu.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  failure_count integer not null default 0,
  failed_at timestamptz,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx
on public.push_subscriptions(user_id);

alter table public.push_subscriptions enable row level security;

-- Cada persona administra solo sus propios dispositivos. El envio usa el cliente
-- de servicio, que no pasa por estas politicas: por eso no hace falta una policy
-- para que el servidor lea las suscripciones de todos.
-- Se borra antes de crear para que el archivo se pueda correr las veces que
-- haga falta: `create policy` a secas falla si ya existe.
drop policy if exists "users manage own push subscriptions" on public.push_subscriptions;

create policy "users manage own push subscriptions"
on public.push_subscriptions for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- Marca de "ya se mando al telefono". El cron de respaldo busca los que quedaron
-- en null, y este indice parcial es lo que hace que esa busqueda sea barata.
alter table public.user_notifications
  add column if not exists pushed_at timestamptz;

create index if not exists user_notifications_pending_push_idx
on public.user_notifications(created_at)
where pushed_at is null;

-- Diagnostico desde el SQL Editor:
--   select count(*) from public.push_subscriptions;
--   select count(*) from public.user_notifications where pushed_at is null;
