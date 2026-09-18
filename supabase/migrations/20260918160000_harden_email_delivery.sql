-- Envio real de los emails del admin.
--
-- Por que existe esta migracion: la de campañas se corrio a mano en el SQL
-- Editor y por partes. `create table if not exists` no agrega columnas a una
-- tabla que ya existe, asi que si alguna corrida quedo a medias el panel falla
-- al insertar. Aca se repara de forma idempotente: se puede correr las veces
-- que haga falta.
--
-- No hay cambios de permisos: las politicas de admin ya existen y no se tocan.

alter table public.email_campaigns
  add column if not exists notify_in_app boolean not null default true,
  add column if not exists notified_count integer not null default 0,
  add column if not exists sent_at timestamptz;

alter table public.email_campaign_messages
  add column if not exists error text,
  add column if not exists sent_at timestamptz;

-- El reintento busca solo los pendientes; el indice parcial evita recorrer toda
-- la tabla cuando el historial de campañas crezca.
create index if not exists email_campaign_messages_pending_idx
on public.email_campaign_messages(created_at)
where status = 'pending';

-- Diagnostico rapido desde el SQL Editor: cuantos mails quedaron sin salir.
-- No se crea una vista a proposito: agregar un objeto con permisos propios es
-- superficie nueva de seguridad para una consulta que se corre a mano.
--
--   select status, count(*) from public.email_campaign_messages group by status;
