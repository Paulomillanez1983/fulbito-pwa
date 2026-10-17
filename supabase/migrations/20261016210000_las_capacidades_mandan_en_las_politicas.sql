-- =====================================================================================
-- LAS CAPACIDADES MANDAN EN LAS POLITICAS (pero se AGREGA, no se reemplaza)
-- =====================================================================================
--
-- SEGUNDO PASO, Y EL MAS DELICADO
--
-- El paso anterior dejo el dato: `public.organization_capabilities` dice que PUEDE HACER cada
-- organizador, poblado desde su `kind`. Tambien dejo las funciones
-- `app_private.es_mi_organizacion(org)` -- pertenencia sin lista de tipos -- y
-- `app_private.tiene_capacidad(org, capacidad)`.
--
-- Este paso hace que las politicas las consulten. Pero NO reemplaza ninguna politica
-- existente, y eso es una decision, no una omision:
--
--     EN POSTGRES LAS POLITICAS PERMISIVAS SE SUMAN CON `OR`.
--
-- Agregar una politica solo puede AMPLIAR el acceso; borrar o reescribir una puede
-- QUITARLO, y un permiso quitado no se nota hasta que alguien legitimo no puede trabajar.
-- Asi que aca se AGREGA, se verifica con datos reales, y las viejas se retiran DESPUES,
-- en una migracion aparte, cuando las nuevas esten probadas.
--
-- QUE CAMBIA, EXACTAMENTE (y es una sola cosa)
--
--   `liga` es un `kind` valido en la base y hoy no tiene NINGUNA capacidad: `es_mi_club` no
--   la acepta, `es_mi_federacion` tampoco, y `cuelga_de_mi_institucion` la evalua solo
--   DESDE la federacion, nunca desde la liga duena. El resultado medido leyendo el SQL: una
--   liga no puede leer sus propios clubes, ni invitarlos, ni gestionar sus equipos.
--
-- Con estas tres politicas, `liga` pasa a poder. Y nadie mas gana ni pierde nada:
--
--   club_invites   viejo: kind in (institucion, escuela, club)
--                  nuevo: es mia + tiene 'agrupa_equipos'
--                  => institucion y escuela: pasan igual. federacion y profe: no pasan
--                     (no tienen 'agrupa_equipos'). liga: PASA (es lo unico nuevo).
--
--   teams          identico al anterior, misma capacidad.
--
--   professors     viejo: es_mi_federacion(parent_id)  -> solo la federacion dueña
--                  nuevo: es_mi_organizacion(parent_id) -> cualquier ficha mia es padre
--                  => la federacion sigue leyendo lo mismo, y ademas la LIGA lee sus
--                     clubes, y un club/escuela lee lo que cuelgue de el. Es la lectura
--                     que la relacion `parent_id` ya declara: si un club te apunta como
--                     padre, sos su padre.
--
-- POR QUE `tournaments` NO SE TOCA ACA
--
-- La puerta del torneo tiene TRES politicas de INSERT y decide si el torneo es GRATIS
-- (`club_included`), si viene con un plan (`professor_pro_included`) o si se paga
-- (`paid_tournament_pro`). Eso es una regla de NEGOCIO, no una de permisos: quien la
-- cambie tiene que decidir a quien se le regala una copa. Una migracion de refactor no es
-- el lugar. Va en el paso siguiente, con la puerta unica y la decision escrita.
--
-- Lo mismo con `commercial_source_professor_id` y `commercial_source_venue_id`: no se
-- borra ninguna columna. Pasan a ser dato de facturacion, documentado, en el paso
-- siguiente.
--
-- Es aditiva e idempotente: se puede correr dos veces sin error.
-- =====================================================================================


-- -------------------------------------------------------------------------------------
-- 1. `professors`: quien te apunta como padre, es tu afiliado
-- -------------------------------------------------------------------------------------
--
-- La relacion ya existe (`professors.parent_id`, con su FK y su `professors_padre_distinto`).
-- Lo que faltaba era el permiso de LEERLA desde el lado del padre. `es_mi_federacion` solo
-- cubria el caso de una federacion; `cuelga_de_mi_institucion` cubria el de una federacion a
-- traves de sus ligas. Ninguna cubria a la liga duena leyendo sus clubes.
--
-- `parent_id is not null` no es decorativo: sin el, la funcion se llamaria con `null`, que
-- devuelve `false` igual, pero el planner recorre la tabla entera en vez de usar
-- `professors_parent_id_idx`. Con el filtro, la politica usa el indice.
drop policy if exists "owners of an organization read their affiliates" on public.professors;
create policy "owners of an organization read their affiliates"
on public.professors for select
to authenticated
using (
  parent_id is not null
  and app_private.es_mi_organizacion(parent_id)
);

comment on policy "owners of an organization read their affiliates" on public.professors is
  'El dueño de una ficha lee las fichas que la apuntan como padre. Es la que le faltaba a la liga: antes solo la federacion podia leer sus afiliadas.';


-- -------------------------------------------------------------------------------------
-- 2. `club_invites`: invitar equipos lo hace quien AGRUPA EQUIPOS
-- -------------------------------------------------------------------------------------
--
-- Esta es la tabla que decide quien puede sumar un equipo ajeno a una de sus categorias.
-- La regla vieja preguntaba por el `kind`; la nueva pregunta por la capacidad, que es la
-- misma pregunta pero escrita una sola vez.
--
-- `agrupa_equipos` y NO `organiza_torneos` a proposito: una federacion organiza torneos,
-- pero no tiene categorias con equipos propios -- cruza los de sus clubes. Si aca se
-- preguntara por `organiza_torneos`, una federacion podria absorber el equipo de
-- cualquiera, que no es lo que su ficha significa.
drop policy if exists "organizations that group teams manage their invites" on public.club_invites;
create policy "organizations that group teams manage their invites"
on public.club_invites for all
to authenticated
using (
  app_private.es_mi_organizacion(organization_id)
  and app_private.tiene_capacidad(organization_id, 'agrupa_equipos')
)
with check (
  app_private.es_mi_organizacion(organization_id)
  and app_private.tiene_capacidad(organization_id, 'agrupa_equipos')
);

comment on policy "organizations that group teams manage their invites" on public.club_invites is
  'Invitar un equipo a una categoria: lo hace un organizador propio que agrupa equipos. Es la que habilita a la liga.';


-- -------------------------------------------------------------------------------------
-- 3. `teams`: gestionar los equipos de una organizacion
-- -------------------------------------------------------------------------------------
--
-- Mismo criterio y misma capacidad que la anterior. El `with check` repite la condicion a
-- proposito, igual que la politica vieja: sin el, el organizador podria usar el UPDATE para
-- DESVINCULAR un equipo ajeno o para mudarlo a una organizacion que no es suya.
--
-- No se concede DELETE: sigue siendo la regla del proyecto que un equipo no se borra. Dar de
-- baja una categoria se hace desvinculandola, que es un UPDATE.
drop policy if exists "organizations that group teams manage their teams" on public.teams;
create policy "organizations that group teams manage their teams"
on public.teams for update
to authenticated
using (
  organization_id is not null
  and app_private.es_mi_organizacion(organization_id)
  and app_private.tiene_capacidad(organization_id, 'agrupa_equipos')
)
with check (
  organization_id is not null
  and app_private.es_mi_organizacion(organization_id)
  and app_private.tiene_capacidad(organization_id, 'agrupa_equipos')
);

comment on policy "organizations that group teams manage their teams" on public.teams is
  'El dueño de una organizacion que agrupa equipos corrige los datos de esos equipos. Sin DELETE: un equipo no se borra.';
