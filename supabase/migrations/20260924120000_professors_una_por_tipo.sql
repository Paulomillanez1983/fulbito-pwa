-- Una ficha por tipo y por cuenta.
--
-- POR QUE HACE FALTA: el alta inserta una fila nueva y no habia NINGUNA restriccion sobre owner_id.
-- Ocultar el boton no alcanza: la clave publica de Supabase permite llamar a la API directamente y la
-- politica autoriza el insert mientras owner_id = auth.uid(), asi que un usuario podia publicarse
-- veinte veces en un segundo. La unica defensa real es esta.
--
-- POR QUE POR TIPO Y NO UNA SOLA: la app PROMETE que un profe puede cargar ademas su club, escuela o
-- federacion (el alta inserta una fila nueva con otro `kind` a proposito, y hay una seccion
-- "¿Tenes club, escuela o federacion?"). `unique (owner_id)` rompe eso: deja al profe sin poder
-- cargar su club. Con `(owner_id, kind)` el tope es 4, uno por tipo, y el abuso sigue frenado.
--
-- POR QUE EXCLUYE `rejected`: sin ese filtro, una ficha rechazada ocupa el lugar para siempre y el
-- usuario no se puede volver a presentar nunca mas. Si `rejected` no es un estado que exista, el
-- filtro no cambia nada.

-- 1) `kind` no puede quedar nulo. En un indice unico, dos nulos NO chocan entre si (SQL los considera
--    distintos), asi que un `kind` nulo dejaria pasar fichas ilimitadas y la restriccion no serviria.
update public.professors set kind = 'profe' where kind is null;

-- El default va en 'profe', que es el valor canonico: el check de `professors_kind_check` exige
-- kind in ('profe','club','escuela','federacion') y el alta usa 'profe'. Poner 'profesor' no era
-- solo un valor distinto: era un valor que el propio check RECHAZA, asi que cualquier insert que
-- omitiera `kind` habria fallado. Ya lo tenia en 'profe' desde 20260923190000; esto lo reafirma.
alter table public.professors alter column kind set default 'profe';
alter table public.professors alter column kind set not null;

-- 2) La restriccion.
create unique index if not exists professors_una_por_tipo
  on public.professors (owner_id, kind)
  where owner_id is not null
    and status <> 'rejected';
