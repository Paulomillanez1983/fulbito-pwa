-- El tipo de ficha del directorio.
--
-- Quien aparece en Profes puede ser tres cosas distintas: un profe particular, un club con
-- inferiores o una escuelita. Hasta ahora la base no lo decia, y por eso no se podia ofrecer
-- "solamente profes": el filtro habria sido un boton que no filtra nada.
--
-- Va con valor por defecto 'profe' a proposito: las fichas que ya existen son todas de profes (el
-- directorio nacio asi), y con el default ninguna queda sin clasificar. El check deja solo los tres
-- valores validos, para que no entre un typo y despues no haya forma de filtrarlo.
alter table public.professors
  add column if not exists kind text not null default 'profe';

alter table public.professors
  drop constraint if exists professors_kind_check;

alter table public.professors
  add constraint professors_kind_check check (kind in ('profe', 'club', 'escuela'));

comment on column public.professors.kind is
  'profe | club | escuela. Lo elige quien se anota y es lo que permite separar "solamente profes".';
