-- QUE EQUIPOS TIENEN EQUIPO PRO — PARA CUALQUIERA QUE MIRA (28/10/2026)
--
-- EL DEFECTO QUE ARREGLA. `lib/arena-data.ts` decide si muestra el escudo de un equipo y las fotos de su
-- plantel mirando `equiposConPro`. Ese conjunto se armaba solo con los beneficios que la persona PODIA
-- VER, y la politica `owners and admins can read entitlements` solo deja leer:
--
--   * mis propios beneficios (`owner_id = auth.uid()`), o
--   * los de un equipo que yo manejo (`owns_team(target_id)`), o
--   * todos, si soy admin.
--
-- Consecuencia medida el 28/10/2026: "Pechera legendaria" tiene `team_pro` vigente hasta el 21/10/2027,
-- pagado por la cuenta de Millanez Maximo. Al mirar ese equipo desde otra cuenta, la fila del beneficio es
-- invisible, el equipo parece "sin plan" y la app le borra el escudo y las fotos del plantel. O sea: el
-- que paga deja de verse justo donde queria verse —del lado del rival— y la pantalla parece rota.
--
-- QUE HACE ESTA FUNCION. Responde la unica pregunta que la pantalla necesita —que equipos tienen Equipo
-- Pro vigente— sin exponer nada mas: ni quien pago, ni cuanto, ni cuando. Devuelve ids de equipo; eso es
-- informacion publica por diseno, porque es exactamente lo que se ve cuando el escudo aparece.
--
-- POR QUE `security definer`. Para leer beneficios ajenos hay que saltear la politica de fila, y eso solo
-- se hace desde una funcion controlada: no recibe parametros, no filtra por usuario y devuelve una sola
-- columna. No hay forma de usarla para sacar un dato que no sea "este equipo es Pro".
--
-- POR QUE NO SE TOCA LA POLITICA EXISTENTE. Abrir `account_entitlements` al resto expondria pagos,
-- vencimientos y compradores. La funcion es la puerta angosta: abre la respuesta, no la tabla.
--
-- La firma es estable y sin argumentos a proposito: el cliente la llama igual que a
-- `equipos_con_pro_del_usuario`, sin tener que pasar la lista de equipos que esta mirando.

create or replace function public.equipos_con_pro_visibles()
returns setof uuid
language sql
stable
security definer
set search_path to ''
as $function$
  select ae.target_id
    from public.account_entitlements ae
   where ae.target_type::text = 'team'
     and ae.plan_code::text = 'team_pro'
     and ae.target_id is not null
     and (ae.expires_at is null or ae.expires_at > now());
$function$;

revoke all on function public.equipos_con_pro_visibles() from public;

/* `anon` tambien: las fichas publicas de equipo y de torneo se miran sin sesion, y ahi el escudo tiene
   que verse igual. La funcion no dice nada de nadie, solo que equipos tienen el plan. */
grant execute on function public.equipos_con_pro_visibles() to authenticated, anon;

comment on function public.equipos_con_pro_visibles() is
  'Ids de equipo con Equipo Pro vigente, para que el escudo y las fotos se vean aunque quien mire no sea el dueño.';
