-- Perfil del profesor: foto, baja propia y borrado propio.
--
-- Hasta aca el profesor se anotaba y no podia tocar nada mas: ni la foto, ni un dato escrito
-- mal, ni darse de baja. Todo pasaba por Fulbito. Estas son las tres cosas que faltaban, con el
-- mismo criterio que la tienda del vendedor: uno administra lo propio, y lo interno (el estado
-- verificado, la nota de verificacion, el titular) lo sigue definiendo Fulbito.

-- ---------------------------------------------------------------------------
-- 1. Las columnas del perfil
-- ---------------------------------------------------------------------------

-- `photo_url` ya existe desde el alta de la tabla; se repite por si en algun entorno falto.
alter table public.professors add column if not exists photo_url text;
alter table public.professors add column if not exists latitude numeric(9,6);
alter table public.professors add column if not exists longitude numeric(9,6);

-- ---------------------------------------------------------------------------
-- 2. La baja que elige el profesor
-- ---------------------------------------------------------------------------

-- `paused` es distinto de `suspended`: el primero lo elige el profesor y se puede deshacer; el
-- segundo lo decide Fulbito y no. La lista publica solo muestra `verified`, asi que un perfil
-- dado de baja sale del directorio y del mapa sin borrar nada.
alter table public.professors drop constraint if exists professors_status_check;
alter table public.professors add constraint professors_status_check
  check (status in ('pending_pro', 'verified', 'suspended', 'paused'));

-- RLS no puede comparar la fila vieja con la nueva, asi que las transiciones permitidas se
-- controlan con el trigger. Se reemplaza el que ya existia: el dueno sigue sin poder ponerse
-- `verified` desde cero ni tocar su titular, y ahora si puede darse de baja y volver.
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
    if not (
      (old.status = 'verified' and new.status = 'paused')
      or (old.status = 'paused' and new.status = 'verified')
    ) then
      raise exception 'El estado del profesor lo define Fulbito.';
    end if;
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

-- CREATE OR REPLACE conserva los permisos, pero se repiten para que el archivo se lea solo.
revoke all on function app_private.protect_professor_internal_fields() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Borrar el propio perfil
-- ---------------------------------------------------------------------------

-- Sin politica de DELETE, la pantalla podia ofrecer el boton pero la base lo rechazaba: el
-- profesor quedaba atrapado en el directorio. Cada uno borra lo suyo; el admin puede todo.
drop policy if exists "owners can delete own professors" on public.professors;
create policy "owners can delete own professors"
on public.professors for delete
to authenticated
using (owner_id = (select auth.uid()));

-- Las fotos no necesitan nada nuevo: van al bucket `player-photos`, que ya es publico para
-- lectura y deja que cada usuario suba, reemplace y borre lo suyo.
