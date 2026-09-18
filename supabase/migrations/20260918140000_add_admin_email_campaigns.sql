-- Generador de emails del admin.
--
-- El email del usuario vive SOLO en auth.users, que la app no puede leer. Se copia
-- a una tabla propia para poder segmentar y escribir campañas.
--
-- IMPORTANTE: va en su propia tabla y no como columna de `profiles`, porque
-- `profiles` tiene lectura publica (`using (true)`): agregar `email` ahi habria
-- dejado el email de todos los usuarios visible para cualquiera.
--
-- Es re-ejecutable: cada politica se borra antes de crearse, asi que se puede
-- correr dos veces sin fallar.

-- 1. Emails de usuarios, solo para admin
create table if not exists public.profile_emails (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  email text not null,
  source text not null default 'signup',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profile_emails_email_idx on public.profile_emails(lower(email));

alter table public.profile_emails enable row level security;

drop policy if exists "admins can read profile emails" on public.profile_emails;
create policy "admins can read profile emails"
on public.profile_emails for select
to authenticated
using (app_private.has_role('admin'));

drop policy if exists "admins can insert profile emails" on public.profile_emails;
create policy "admins can insert profile emails"
on public.profile_emails for insert
to authenticated
with check (app_private.has_role('admin'));

drop policy if exists "admins can update profile emails" on public.profile_emails;
create policy "admins can update profile emails"
on public.profile_emails for update
to authenticated
using (app_private.has_role('admin'))
with check (app_private.has_role('admin'));

create or replace function app_private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_role text;
  safe_role public.app_role;
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1), 'Jugador Fulbito'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;

  if new.email is not null then
    insert into public.profile_emails (user_id, email, source)
    values (new.id, new.email, 'signup')
    on conflict (user_id) do update set email = excluded.email, updated_at = now();
  end if;

  requested_role = coalesce(new.raw_user_meta_data ->> 'selected_role', 'player');
  if requested_role in ('player', 'captain', 'venue_owner', 'organizer', 'professor') then
    safe_role = requested_role::public.app_role;
  else
    safe_role = 'player'::public.app_role;
  end if;

  insert into public.user_roles (user_id, role)
  values (new.id, safe_role)
  on conflict do nothing;

  return new;
end;
$$;

insert into public.profile_emails (user_id, email, source)
select p.id, u.email, 'backfill'
from public.profiles p
join auth.users u on u.id = p.id
where u.email is not null
on conflict (user_id) do nothing;

-- 2. Plantillas predeterminadas
create table if not exists public.email_templates (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  subject text not null,
  body text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.email_templates enable row level security;

drop policy if exists "admins manage email templates" on public.email_templates;
create policy "admins manage email templates"
on public.email_templates for all
to authenticated
using (app_private.has_role('admin'))
with check (app_private.has_role('admin'));

insert into public.email_templates (slug, name, description, subject, body) values
  (
    'promo_torneo',
    'Promocion de torneo',
    'Invita a sumarse a un torneo con precio promocional.',
    '{{nombre}}, tu torneo te esta esperando',
    E'Hola {{nombre}}!\n\nAbrimos inscripciones con precio promocional por tiempo limitado.\n\nArmá tu equipo, elegí la liga y jugá con fixture, tabla y resultados en Fulbito Arena.\n\nEntrá a la app y reservá tu lugar.\n\nEquipo de Fulbito Arena'
  ),
  (
    'descuento_pro',
    'Descuento en planes PRO',
    'Ofrece un descuento sobre Cancha PRO, Torneo PRO o Professor PRO.',
    '{{nombre}}, un descuento para tu proximo torneo',
    E'Hola {{nombre}}!\n\nPor esta semana tenes un descuento en los planes PRO de Fulbito Arena:\n\n- Torneo PRO: creá torneos con fixture y tabla automaticos\n- Cancha PRO: tu sede destacada con contacto directo\n- Professor PRO: perfil verificado y torneos sin costo\n\nEntrá a la app y aprovechalo antes de que termine.\n\nEquipo de Fulbito Arena'
  ),
  (
    'encuesta',
    'Encuesta de opinion',
    'Pregunta que le parecio la app y que falta.',
    '{{nombre}}, que te parecio Fulbito Arena?',
    E'Hola {{nombre}}!\n\nQueremos saber que te parecio la app: que te sirvio, que te resulto confuso y que te gustaria que agreguemos.\n\nRespondenos este mail con lo que se te ocurra. Lo leemos todo y lo usamos para mejorar.\n\nGracias por jugar en Fulbito Arena.'
  ),
  (
    'bienvenida',
    'Bienvenida',
    'Primer contacto despues del alta.',
    'Bienvenido a Fulbito Arena, {{nombre}}',
    E'Hola {{nombre}}!\n\nYa sos parte de Fulbito Arena. Desde la app podes:\n\n- Armar un amistoso y mandar la invitacion por WhatsApp\n- Crear una liga por fechas o sumarte a una\n- Anotar tu equipo con plantel y estadisticas\n- Buscar canchas o anotarte como profesor\n\nCualquier duda, respondé este mail.\n\nEquipo de Fulbito Arena'
  )
on conflict (slug) do nothing;

-- 3. Campañas generadas
create table if not exists public.email_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  template_slug text,
  subject text not null,
  body text not null,
  audience text not null default 'todos',
  status text not null default 'generated'
    check (status in ('generated', 'sent', 'cancelled')),
  recipient_count integer not null default 0,
  notify_in_app boolean not null default true,
  notified_count integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists email_campaigns_created_idx on public.email_campaigns(created_at desc);

alter table public.email_campaigns enable row level security;

drop policy if exists "admins manage email campaigns" on public.email_campaigns;
create policy "admins manage email campaigns"
on public.email_campaigns for all
to authenticated
using (app_private.has_role('admin'))
with check (app_private.has_role('admin'));

create table if not exists public.email_campaign_messages (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.email_campaigns(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  email text not null,
  display_name text,
  subject text not null,
  body text not null,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists email_campaign_messages_campaign_idx
on public.email_campaign_messages(campaign_id, status);

alter table public.email_campaign_messages enable row level security;

drop policy if exists "admins manage email campaign messages" on public.email_campaign_messages;
create policy "admins manage email campaign messages"
on public.email_campaign_messages for all
to authenticated
using (app_private.has_role('admin'))
with check (app_private.has_role('admin'));
