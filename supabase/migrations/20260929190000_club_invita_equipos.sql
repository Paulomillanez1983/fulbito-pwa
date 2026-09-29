-- EL CLUB INVITA A UN EQUIPO A SUMARSE A UNA DE SUS CATEGORIAS.
--
-- QUE FALTABA
--
-- La app tiene invitaciones desde el principio (`invite_links`: codigo, vencimiento, revocacion,
-- maximo de usos) para dos cosas: que un equipo se sume a un torneo y que un jugador se sume a un
-- plantel. Lo que NO existia era que un club pudiera sumar un equipo que ya es de otra cuenta: hoy el
-- club solo puede crear sus propias categorias y asignarse un equipo propio. Eso deja afuera el caso
-- real —un club que absorbe la categoria que hasta ahora manejaba otra persona— y es la ultima pieza
-- que falta del modelo.
--
-- POR QUE UNA TABLA PROPIA Y NO UN TIPO NUEVO EN `invite_links`
--
-- Porque habria que tocar una tabla compartida que hoy sostiene dos funciones VIVAS: el tipo `enum`
-- (que en Postgres solo se puede ampliar en una ejecucion aparte), el CHECK `invite_links_kind_target`
-- y CUATRO politicas de RLS que hay que borrar y volver a escribir enteras —Postgres no deja cambiar
-- el `using` de una politica sin borrarla—. Reproducir a mano cuatro politicas de una tabla que
-- decide quien entra a un torneo y quien entra a un plantel es la clase de cambio donde un caracter
-- mal escrito no se nota hasta que alguien no puede invitar jugadores.
--
-- Una tabla propia no toca nada de eso: el riesgo queda adentro de la funcion nueva. Se pierde
-- heredar `invite_acceptances` (el registro de quien acepto que), y se compensa con `used_at`,
-- `used_by` y `used_team_id` en la misma fila, que para una invitacion de un solo uso alcanza.
--
-- ES DE UN SOLO USO, Y ES A PROPOSITO
--
-- Una invitacion dice "suma tu equipo a mi categoria 2013". La categoria 2013 de un club es UN equipo:
-- una vez que entro, la invitacion se consumio. Si el club quiere otra, invita de nuevo.
--
-- QUEDA SIN APLICAR HASTA QUE SE CORRA, y es aditiva: crea una tabla, sus indices, sus politicas y
-- una funcion, y no toca una sola fila de nada que ya exista.

create table if not exists public.club_invites (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  organization_id uuid not null references public.professors(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,

  -- La categoria que el club le ofrece al equipo que entre. Son las MISMAS columnas que `teams`,
  -- porque es exactamente lo que se le va a escribir al equipo que acepte: la banda de anos es el dato
  -- duro y la etiqueta local es como la nombra el club.
  age_group_key text,
  birth_year_from integer,
  birth_year_to integer,
  gender text check (gender is null or gender in ('masculino', 'femenino', 'mixto')),
  discipline text check (
    discipline is null
    or discipline in ('futbol', 'futsal', 'futbol-playa', 'arqueros', 'preparacion-fisica', 'escuela')
  ),
  category_label text check (category_label is null or char_length(category_label) <= 40),

  expires_at timestamptz,
  revoked_at timestamptz,
  used_at timestamptz,
  used_by uuid references public.profiles(id) on delete set null,
  used_team_id uuid references public.teams(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists club_invites_organization_id_idx
  on public.club_invites (organization_id, created_at desc);

-- Una sola invitacion viva por club y categoria. Sin esto, el club que toca "invitar" dos veces genera
-- dos links distintos para la misma categoria y despues no se acuerda cual mando.
create unique index if not exists club_invites_viva_idx
  on public.club_invites (organization_id, coalesce(age_group_key, ''))
  where revoked_at is null and used_at is null;

alter table public.club_invites enable row level security;

-- Escribir y leer: el dueno del club. La misma funcion que usan los equipos del club
-- (`app_private.es_mi_club`, de la migracion 20260929170000).
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'club_invites' and policyname = 'club owners manage their invites'
  ) then
    create policy "club owners manage their invites"
    on public.club_invites for all
    to authenticated
    using (app_private.es_mi_club(organization_id))
    with check (app_private.es_mi_club(organization_id));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- RESOLVER UNA INVITACION SIN SESION
-- ---------------------------------------------------------------------------
--
-- El que recibe el link puede no tener cuenta todavia: la pantalla de la invitacion tiene que poder
-- decir "el Club X te ofrece la categoria 2013" ANTES de pedirle que entre. Para eso hace falta una
-- funcion que lea por fuera de RLS (`security definer`, como el resto de `app_private`) y que devuelva
-- SOLO lo publico: nada de quien la creo ni cuantas veces se uso.
--
-- Devuelve vacio si no existe, si esta vencida, si fue revocada o si ya se uso. Es decir: si el link
-- deja de servir, deja de resolver.
create or replace function public.resolve_club_invite(club_invite_code text)
returns table (
  id uuid,
  organization_id uuid,
  club_name text,
  club_slug text,
  age_group_key text,
  birth_year_from integer,
  birth_year_to integer,
  gender text,
  discipline text,
  category_label text,
  expires_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    ci.id,
    ci.organization_id,
    p.name,
    p.slug,
    ci.age_group_key,
    ci.birth_year_from,
    ci.birth_year_to,
    ci.gender,
    ci.discipline,
    ci.category_label,
    ci.expires_at
  from public.club_invites ci
  join public.professors p on p.id = ci.organization_id
  where ci.code = club_invite_code
    and ci.revoked_at is null
    and ci.used_at is null
    and (ci.expires_at is null or ci.expires_at > now())
  limit 1;
$$;

revoke all on function public.resolve_club_invite(text) from public;
grant execute on function public.resolve_club_invite(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- ACEPTAR: TODO EN UN SOLO LUGAR, Y TODO O NADA
-- ---------------------------------------------------------------------------
--
-- Por que una funcion y no tres pasos desde la ruta de la API:
--
--  1) ATOMICIDAD. Sumar el equipo a la categoria y marcar la invitacion como usada son dos escrituras
--     que tienen que pasar juntas. Si se hace la primera y se corta antes de la segunda, queda una
--     invitacion viva que ya se uso: el mismo link entra dos veces.
--  2) PERMISOS. Marcar la invitacion como usada es escribir en `club_invites`, y ahi solo puede
--     escribir el dueno del club. El que acepta es el dueno del EQUIPO, o sea otra persona: con RLS
--     esa segunda escritura afectaria cero filas y la invitacion quedaria viva para siempre.
--  3) CARRERA. `for update` bloquea la fila de la invitacion, asi que dos personas tocando "sumar" al
--     mismo tiempo no pueden entrar las dos.
--
-- Es el mismo patron que `accept_tournament_team_invite`, que ya existe para inscribir un equipo a una
-- copa: la operacion que cruza permisos vive en una funcion, no en la ruta.
--
-- Y NO ES UNA PUERTA ABIERTA: la funcion es `security definer` para poder marcar la invitacion, pero
-- comprueba a mano —y antes de escribir nada— que el equipo sea de quien la esta aceptando.
create or replace function public.accept_club_invite(club_invite_code text, team_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  la_invitacion public.club_invites;
  el_equipo public.teams;
begin
  if auth.uid() is null then
    raise exception 'Entra para sumar tu equipo a un club.' using errcode = '42501';
  end if;

  select *
    into la_invitacion
    from public.club_invites
   where code = club_invite_code
     and revoked_at is null
     and used_at is null
     and (expires_at is null or expires_at > now())
     for update;

  if la_invitacion.id is null then
    raise exception 'Esta invitacion ya no sirve: vencio, se revoco o ya la uso alguien.' using errcode = 'P0002';
  end if;

  select * into el_equipo from public.teams where id = team_id;

  if el_equipo.id is null then
    raise exception 'No encontramos ese equipo.' using errcode = 'P0002';
  end if;

  if el_equipo.owner_id is distinct from auth.uid() then
    raise exception 'Solo el dueno del equipo puede sumarlo a un club.' using errcode = '42501';
  end if;

  update public.teams
     set organization_id = la_invitacion.organization_id,
         age_group_key = la_invitacion.age_group_key,
         birth_year_from = la_invitacion.birth_year_from,
         birth_year_to = la_invitacion.birth_year_to,
         gender = la_invitacion.gender,
         discipline = la_invitacion.discipline,
         category_label = la_invitacion.category_label
   where id = team_id;

  update public.club_invites
     set used_at = now(),
         used_by = auth.uid(),
         used_team_id = team_id
   where id = la_invitacion.id;

  return la_invitacion.organization_id;
end;
$$;

revoke all on function public.accept_club_invite(text, uuid) from public;
revoke all on function public.accept_club_invite(text, uuid) from anon;
grant execute on function public.accept_club_invite(text, uuid) to authenticated;
