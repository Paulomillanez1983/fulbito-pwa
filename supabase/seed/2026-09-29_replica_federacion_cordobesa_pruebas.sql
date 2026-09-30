-- ============================================================================
-- LAS DOS PRUEBAS NEGATIVAS DE LA REPLICA — SE CORREN DE A UNA
-- ============================================================================
--
-- COMO SE USAN
--
-- Cada statement de este archivo se pega y se corre POR SEPARADO, en el SQL Editor de Supabase, y
-- LAS DOS TIENEN QUE FALLAR. El error es la prueba: si alguna devuelve "Success", el sistema dejo
-- pasar algo que no puede pasar y hay que arreglarlo, no celebrarlo.
--
-- POR QUE NO VAN DENTRO DEL SCRIPT DE CARGA
--
-- Ahi adentro si estan —adentro de bloques `begin ... exception when others` que las atrapan y
-- guardan el veredicto—, pero un error atrapado se ve poco: el SQL Editor no dibuja los NOTICE. Por
-- eso el resultado queda tambien en una grilla (`replica.prueba1` y `replica.prueba2`). Este archivo
-- es la tercera via, la mas dificil de discutir: el error crudo, sin nadie que lo atrape.
--
-- QUE COMPRUEBAN
--
--   PRUEBA 1 — LA CATEGORIA. La seleccion Sub 15 de la Liga Cordobesa (nacidos 2011 y 2012) intenta
--   entrar en la copa Sub 13 (nacidos 2013 y 2014). Son dos anos de distancia y el organizador no
--   habilito la excepcion de un ano, asi que el trigger `tournament_teams_categoria` tiene que
--   rechazarla con P0001.
--
--   PRUEBA 2 — EL CUPO. La copa Sub 13 tiene 16 lugares y los 16 estan ocupados. La seleccion Sub 13
--   de la Liga de Punilla es real —es una de las dos ligas afiliadas que NO juegan el Provincial— y
--   tiene que quedar afuera por cupo, con P0001, via el trigger `tournament_teams_cupo`.
--
-- Los dos statements son `insert ... select` de una sola fila: si fallan, no escriben nada. Si
-- alguno pasara, habria que borrar la fila que entro antes de volver a correr el script de carga.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- PRUEBA 1 — CATEGORIA: un Sub 15 no entra en la copa Sub 13
-- ----------------------------------------------------------------------------
-- Se espera: ERROR: P0001: Ese equipo no juega la categoria de esta copa, y el organizador no
-- habilito la excepcion de un ano.

insert into public.tournament_teams (tournament_id, team_id)
select t.id, s.id
from public.tournaments t
join public.teams s on true
join public.professors l on l.id = s.organization_id
where t.slug = 'provincial-selecciones-sub-13-2026'
  and l.slug = 'liga-cordobesa-de-futbol'
  and s.age_group_key = 'juvenil-sub-15';


-- ----------------------------------------------------------------------------
-- PRUEBA 2 — CUPO: la 17ma seleccion no entra en una copa de 16
-- ----------------------------------------------------------------------------
-- Se espera: ERROR: P0001: Esta copa ya tiene sus 16 equipos: no entra uno mas.

insert into public.tournament_teams (tournament_id, team_id)
select t.id, s.id
from public.tournaments t
join public.teams s on true
join public.professors l on l.id = s.organization_id
where t.slug = 'provincial-selecciones-sub-13-2026'
  and l.slug = 'liga-de-futbol-de-punilla'
  and s.age_group_key = 'juvenil-sub-13';
