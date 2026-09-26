-- LA CALIFICACION DE LA APP, Y UNA PAGINA PUBLICA DONDE SE VE
--
-- POR QUE UNA TABLA PROPIA Y NO UNA COLUMNA EN ALGUN LADO
--
-- La calificacion es de la app, no de un torneo ni de un equipo: no tiene donde colgarse. Y tiene
-- que ser publica -como las resenas de Play Store o de Google Maps-, asi que necesita sus propias
-- reglas de lectura: cualquiera lee, solo la persona duena de la resena escribe la suya, y el
-- administrador modera y responde.
--
-- POR QUE EL NOMBRE SE GUARDA EN LA FILA Y NO SE LEE DEL PERFIL
--
-- La pagina publica tiene que mostrar quien opino sin depender de las politicas de `profiles`, y
-- ademas con la mitad del nombre: en una app con menores y torneos barriales, publicar el nombre y
-- apellido completo de quien opina es mas de lo que hace falta. El trigger copia **solo la primera
-- palabra** del nombre visible, en el momento de escribir. Queda una foto del nombre: si despues la
-- persona lo cambia, la resena vieja conserva el que tenia, que es como se comporta cualquier
-- sistema de resenas.
--
-- POR QUE UNA SOLA RESENA POR PERSONA
--
-- Con el promedio publico, permitir varias por persona deja el puntaje a un toque de distancia de
-- quien quiera inflarlo o hundirlo. El indice unico lo hace imposible, y la pantalla ofrece
-- **editar** la propia en vez de escribir otra.
--
-- MODERACION: SE PUBLICA AL INSTANTE Y SE OCULTA DESPUES
--
-- `hidden_at` en null significa visible. Es lo mismo que hace Play Store: la resena sale, y si
-- molesta se filtra. Ojo con la politica de lectura del rol anonimo: **no puede llamar a
-- `app_private.has_role`**, porque esa funcion esta concedida solo a `authenticated` y evaluarla
-- como anonimo haria fallar la consulta entera. Por eso hay dos politicas de lectura separadas:
-- la de anonimo mira solo `hidden_at`, y la de las personas autenticadas suma la autoria y al
-- administrador. Las politicas permisivas se suman, asi que el resultado es el que se espera.

create table if not exists public.app_reviews (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  body text check (body is null or char_length(body) <= 600),
  -- El nombre visible recortado a la primera palabra. Lo llena el trigger.
  author_name text,
  hidden_at timestamptz,
  -- `on delete set null` y no `cascade`: la moderacion es de la casa, no de quien la hizo. Si el
  -- administrador borra su cuenta, la resena tiene que seguir oculta. Sin la accion explicita,
  -- Postgres la trata como NO ACTION y el borrado de esa cuenta falla entero.
  hidden_by uuid references auth.users (id) on delete set null,
  -- La respuesta de la casa, una sola. Es lo que en Play Store aparece como "Respuesta del
  -- desarrollador".
  reply text check (reply is null or char_length(reply) <= 600),
  replied_at timestamptz,
  -- Misma razon que arriba: la respuesta queda publicada aunque quien la escribio ya no este.
  replied_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_reviews_una_por_persona unique (author_id)
);

comment on table public.app_reviews is
  'Calificacion publica de la app: una por persona, visible al instante, ocultable por el administrador.';

-- El orden de la pagina publica: las visibles mas nuevas primero.
create index if not exists app_reviews_visibles_idx
  on public.app_reviews (created_at desc)
  where hidden_at is null;

/**
 * El nombre publico y la fecha: lo unico que el cliente no puede mandar.
 *
 * Si el nombre lo mandara el navegador, cualquiera podria firmar una resena con el nombre de otro.
 * Se toma del perfil, y `security definer` es necesario para poder leer `profiles` sin depender de
 * sus politicas: aca se esta escribiendo una resena, no consultando el padron.
 */
create or replace function app_private.fill_app_review_author()
returns trigger
language plpgsql
security definer
set search_path = public, app_private
as $$
declare
  nombre_visible text;
begin
  select nullif(trim(p.display_name), '')
  into nombre_visible
  from public.profiles p
  where p.id = new.author_id;

  new.author_name := coalesce(
    nullif(split_part(coalesce(nombre_visible, ''), ' ', 1), ''),
    'Jugador de Fulbito'
  );
  new.updated_at := now();

  return new;
end;
$$;

drop trigger if exists app_reviews_fill_author on public.app_reviews;
create trigger app_reviews_fill_author
before insert or update on public.app_reviews
for each row execute function app_private.fill_app_review_author();

alter table public.app_reviews enable row level security;

-- Cualquiera, tambien sin cuenta: la pagina publica tiene que poder leer.
drop policy if exists "cualquiera lee las resenas visibles" on public.app_reviews;
create policy "cualquiera lee las resenas visibles"
on public.app_reviews for select
to anon, authenticated
using (hidden_at is null);

-- Quien tiene cuenta ve ademas la suya aunque este oculta -para saber por que no aparece- y el
-- administrador las ve todas.
drop policy if exists "la persona ve la suya y el admin ve todo" on public.app_reviews;
create policy "la persona ve la suya y el admin ve todo"
on public.app_reviews for select
to authenticated
using (
  author_id = (select auth.uid())
  or (select app_private.has_role('admin'))
);

-- Escribir: solo la propia, y solo una vez (lo garantiza el indice unico). El autor no puede
-- nacer oculta: `hidden_at` arranca en null y el `with check` no le deja mandarlo.
drop policy if exists "cada persona escribe su propia resena" on public.app_reviews;
create policy "cada persona escribe su propia resena"
on public.app_reviews for insert
to authenticated
with check (author_id = (select auth.uid()) and hidden_at is null);

-- Editar la propia. El `with check` tambien exige `hidden_at is null`: si el administrador la
-- oculto, su autor no puede revivirla editandola, y la unica forma de que vuelva a verse es que
-- el administrador la desoculte.
drop policy if exists "cada persona edita su propia resena" on public.app_reviews;
create policy "cada persona edita su propia resena"
on public.app_reviews for update
to authenticated
using (author_id = (select auth.uid()))
with check (author_id = (select auth.uid()) and hidden_at is null);

-- Moderar y responder: solo el administrador.
drop policy if exists "el admin modera y responde" on public.app_reviews;
create policy "el admin modera y responde"
on public.app_reviews for update
to authenticated
using ((select app_private.has_role('admin')))
with check ((select app_private.has_role('admin')));

grant select on public.app_reviews to anon;
grant select, insert, update on public.app_reviews to authenticated;
