-- Federacion entra en los tipos de ficha del directorio.
--
-- 20260923190000_professors_kind.sql dejo el check en ('profe','club','escuela'), pero el codigo
-- ya ofrece cuatro puertas: la pantalla de Profes dibuja "Buscar federacion" y tanto el alta como
-- el panel "Mi perfil" dejan elegir Federacion. Con el check viejo, elegir Federacion falla con
-- violacion de constraint (23514) y el alta no se guarda: justo la puerta que se acaba de sumar.
--
-- Se reemplaza el constraint en vez de editar la migracion anterior a proposito: la anterior ya
-- puede estar aplicada, y una migracion aplicada no se reescribe.
--
-- Diagnostico desde el SQL Editor:
--   select conname, pg_get_constraintdef(oid)
--   from pg_constraint
--   where conrelid = 'public.professors'::regclass and conname = 'professors_kind_check';

alter table public.professors
  drop constraint if exists professors_kind_check;

alter table public.professors
  add constraint professors_kind_check check (kind in ('profe', 'club', 'escuela', 'federacion'));

comment on column public.professors.kind is
  'profe | club | escuela | federacion. Lo elige quien se anota y es lo que permite separar "solamente profes".';
