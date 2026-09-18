-- Profesores: actor de autoservicio con el mismo beneficio que las sedes.
--
-- Una sede se anota y, con Cancha PRO activa, crea torneos sin pagar
-- (commercial_origin = 'venue_pro_included'). Los profesores reciben el
-- equivalente: Professor PRO habilita crear torneos sin pagar.

-- ---------------------------------------------------------------------------
-- 1. Roles de autoservicio y alta de usuario
-- ---------------------------------------------------------------------------

-- El trigger de alta resuelve el rol pedido desde el metadata de Google. Si no
-- se agrega 'professor' aca, elegir Profesor en el login cae silenciosamente a
-- 'player' y el registro nunca obtiene el rol.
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

-- 'referee' y 'admin' siguen fuera del autoservicio. 'professor' entra.
drop policy if exists "users can choose allowed roles" on public.user_roles;

create policy "users can choose allowed roles"
on public.user_roles for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and role = any (array[
    'player'::public.app_role,
    'captain'::public.app_role,
    'venue_owner'::public.app_role,
    'organizer'::public.app_role,
    'professor'::public.app_role
  ])
);

-- ---------------------------------------------------------------------------
-- 2. Tabla de profesores
-- ---------------------------------------------------------------------------

create table if not exists public.professors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  name text not null,
  slug text not null unique,
  neighborhood text not null default 'Barrio a confirmar',
  disciplines text[] not null default array['futbol']::text[],
  bio text,
  phone text,
  phone_country_iso text,
  phone_country_code text,
  phone_national text,
  photo_url text,
  instagram_url text,
  google_maps_url text,
  status text not null default 'pending_pro'
    check (status in ('pending_pro', 'verified', 'suspended')),
  verification_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists professors_owner_idx on public.professors(owner_id);
create index if not exists professors_public_idx on public.professors(status, neighborhood);

drop trigger if exists professors_touch_updated_at on public.professors;
create trigger professors_touch_updated_at
before update on public.professors
for each row execute function app_private.touch_updated_at();

alter table public.professors enable row level security;

create policy "public can read verified professors"
on public.professors for select
using (status = 'verified');

create policy "owners can read own professors"
on public.professors for select
to authenticated
using (owner_id = (select auth.uid()));

-- El alta entra siempre en revision: el estado no lo elige el cliente.
-- No se exige el rol `professor` aca a proposito: una cuenta que ya inicio sesion
-- puede anotarse sin volver a entrar, y la pantalla le suma el rol al publicarse.
create policy "owners can create own professors"
on public.professors for insert
to authenticated
with check (
  owner_id = (select auth.uid())
  and status = 'pending_pro'
);

create policy "owners can update own professors"
on public.professors for update
to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

create policy "admins can manage professors"
on public.professors for all
to authenticated
using (app_private.has_role('admin'))
with check (app_private.has_role('admin'));

-- RLS no puede comparar la fila vieja con la nueva, asi que los campos internos
-- se protegen con trigger. Sin esto, el dueno podia ponerse 'verified' solo.
create or replace function app_private.protect_professor_internal_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() = 'service_role' or app_private.has_role('admin') then
    return new;
  end if;
  if new.status is distinct from old.status then
    raise exception 'El estado del profesor lo define Fulbito.';
  end if;
  if new.owner_id is distinct from old.owner_id then
    raise exception 'No podes cambiar el titular del profesor.';
  end if;
  if new.verification_note is distinct from old.verification_note then
    raise exception 'La nota de verificacion es interna.';
  end if;
  return new;
end;
$$;

drop trigger if exists professors_protect_internal_fields on public.professors;
create trigger professors_protect_internal_fields
before update on public.professors
for each row execute function app_private.protect_professor_internal_fields();

revoke all on function app_private.protect_professor_internal_fields() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Tipo de objetivo del pago
-- ---------------------------------------------------------------------------

alter table public.payment_requests drop constraint if exists payment_requests_target_type_check;
alter table public.payment_requests add constraint payment_requests_target_type_check
  check (target_type in ('team', 'tournament', 'sponsor', 'venue', 'professor'));

alter table public.account_entitlements drop constraint if exists account_entitlements_target_type_check;
alter table public.account_entitlements add constraint account_entitlements_target_type_check
  check (target_type in ('team', 'tournament', 'sponsor', 'venue', 'professor'));

-- ---------------------------------------------------------------------------
-- 4. Beneficio: crear torneos sin pagar
-- ---------------------------------------------------------------------------

alter table public.tournaments
  add column if not exists commercial_source_professor_id uuid references public.professors(id) on delete set null;

create or replace function app_private.has_active_professor_pro(target_professor_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.account_entitlements ae
    join public.professors p on p.id = target_professor_id
    where ae.plan_code = 'professor_pro'
      and ae.target_type = 'professor'
      and ae.target_id = target_professor_id
      and ae.owner_id = auth.uid()
      and p.owner_id = auth.uid()
      and (ae.expires_at is null or ae.expires_at > now())
  );
$$;

-- Mismo patron que has_active_venue_pro: app_private se revoca y se habilita por funcion.
revoke all on function app_private.has_active_professor_pro(uuid) from public, anon, authenticated;
grant execute on function app_private.has_active_professor_pro(uuid) to authenticated;

-- Las politicas de INSERT de torneos enumeran los modos comerciales permitidos.
-- Sin esta politica, el insert del torneo incluido por profesor es rechazado por RLS.
drop policy if exists "professor pro owners can create included tournaments" on public.tournaments;

create policy "professor pro owners can create included tournaments"
on public.tournaments for insert
to authenticated
with check (
  organizer_id = auth.uid()
  and commercial_source_professor_id is not null
  and commercial_origin = 'professor_pro_included'
  and commercial_status = 'active'
  and app_private.has_active_professor_pro(commercial_source_professor_id)
);
