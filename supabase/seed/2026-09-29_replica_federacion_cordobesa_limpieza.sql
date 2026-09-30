-- ============================================================================
-- DEJAR LA FEDERACION CON SUS 18 LIGAS, Y NINGUNA DE PRUEBA
-- ============================================================================
--
-- QUE HACE
--
-- La cuenta del telefono ya tenia una liga de prueba ("Liga Regional del Centro", con dos clubes de
-- prueba colgando) apuntando a esta misma federacion. Con eso, el panel muestra 19 afiliados y el
-- cruce por categoria arma 20 equipos Sub 15: dos clubes de prueba entran en la misma banda que las
-- 18 selecciones.
--
-- Este statement la DESPRENDE (le pone `parent_id` nulo). NO borra nada: la ficha sigue existiendo,
-- con sus clubes, y se puede volver a colgar de donde estaba con otro `update` de una linea. La
-- federacion se queda con lo que la Federacion Cordobesa de Futbol tiene de verdad: 18 ligas, 36
-- selecciones (18 Sub 13 + 18 Sub 15) y los 3 clubes que prestan las canchas.
--
-- Se corre UNA vez. Devuelve la fila que desprendio, para que quede en la grilla que se desprendio y
-- no haya que creerle a nadie.
-- ============================================================================

update public.professors
   set parent_id = null
 where kind = 'liga'
   and parent_id = (select id from public.professors where slug = 'federacion-cordobesa-de-futbol')
   and slug <> all (array[
     'liga-bellvillense-de-futbol',
     'liga-cordobesa-de-futbol',
     'liga-cruzdelejena-de-futbol',
     'liga-regional-de-futbol-san-alberto',
     'liga-de-futbol-de-punilla',
     'liga-dolorense-de-futbol',
     'liga-independiente-de-futbol',
     'liga-ischilin-de-futbol',
     'liga-regional-de-futbol-de-colon',
     'liga-regional-de-futbol-de-canals',
     'liga-regional-de-futbol-de-laboulaye',
     'liga-regional-de-futbol-de-rio-cuarto',
     'liga-regional-de-futbol-dr-adrian-beccar-varela',
     'liga-regional-de-futbol-general-roca',
     'liga-regional-de-futbol-de-san-francisco',
     'liga-regional-de-futbol-del-sur',
     'liga-riotercerense-de-futbol',
     'liga-villamariense-de-futbol'
   ])
returning id, name, slug, kind, parent_id;
