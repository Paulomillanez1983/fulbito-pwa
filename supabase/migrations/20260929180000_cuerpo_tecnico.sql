-- EL CUERPO TECNICO DE UNA CATEGORIA: quien dirige cada equipo del club.
--
-- QUE FALTA HOY (verificado en las 103 migraciones)
--
-- La tabla no existe. Lo que hay es `team_members` (el PLANTEL: los jugadores) y `tournament_staff`
-- (el cuerpo tecnico de UN TORNEO, que se arma para una copa y se termina con ella).
--
-- O sea: un club puede cargar los jugadores de cada categoria y no puede decir quien la dirige. Es el
-- dato que el club toca cada temporada —cambia el DT de la 2013 y hay que decirlo— y es lo que hace
-- que un profe figure por su trabajo y no solo por tener una ficha.
--
-- POR QUE `team_staff` Y NO `organization_members` TAMBIEN
--
-- Son dos preguntas distintas y solo una hace falta para que el panel funcione:
--
--   - `team_staff` contesta "quien dirige ESTA categoria". Cambia cada temporada. Es esto.
--   - `organization_members` contesta "quien manda en la institucion" (director, coordinador, coach),
--     que es el modelo de permisos por rol y la parte delicada de RLS. Es una etapa aparte: hoy el club
--     funciona con su dueno, que es quien tiene la ficha.
--
-- EL NOMBRE SIEMPRE, EL PERFIL SI SE PUEDE
--
-- Mismo criterio que `team_members`: `display_name` es obligatorio y `profile_id` es opcional. En un
-- club de barrio hay un DT que no tiene cuenta en la app, y obligarlo a crearla para poder figurar
-- dejaria el dato sin cargar —que es justo el problema que esta tabla viene a resolver—.
--
-- DEPENDE DE LA MIGRACION ANTERIOR: usa `app_private.es_mi_club` (20260929170000). Va despues.

create table if not exists public.team_staff (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 60),
  role text not null default 'coach' check (role in ('coach', 'assistant', 'delegate', 'kinesiologist', 'staff')),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists team_staff_team_id_idx on public.team_staff (team_id);

-- La misma persona no puede figurar dos veces en el mismo rol del mismo equipo. Se compara sin
-- distinguir mayusculas porque "Juan Perez" y "juan perez" son la misma persona cargada dos veces.
create unique index if not exists team_staff_equipo_persona_rol_idx
  on public.team_staff (team_id, lower(display_name), role);

-- Quien puede cargar el cuerpo tecnico de un equipo: el dueno del equipo (el caso de un equipo de
-- amigos, que tambien tiene quien lo dirige) o el dueno del club al que el equipo pertenece.
create or replace function app_private.puede_dirigir(equipo uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teams t
    where t.id = equipo
      and (
        t.owner_id = auth.uid()
        or (t.organization_id is not null and app_private.es_mi_club(t.organization_id))
      )
  );
$$;

revoke all on function app_private.puede_dirigir(uuid) from public;
revoke all on function app_private.puede_dirigir(uuid) from anon;
grant execute on function app_private.puede_dirigir(uuid) to authenticated;

alter table public.team_staff enable row level security;

-- Leer: todos. Quien dirige una categoria es informacion publica, igual que el plantel: se dice en la
-- cancha y se publica en la ficha del equipo.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'team_staff' and policyname = 'team staff is public'
  ) then
    create policy "team staff is public"
    on public.team_staff for select
    using (true);
  end if;
end $$;

-- Escribir: solo quien dirige ese equipo hoy. Sirve para alta, correccion y baja.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'team_staff' and policyname = 'team staff is loaded by its team'
  ) then
    create policy "team staff is loaded by its team"
    on public.team_staff for all
    to authenticated
    using (app_private.puede_dirigir(team_id))
    with check (app_private.puede_dirigir(team_id));
  end if;
end $$;
