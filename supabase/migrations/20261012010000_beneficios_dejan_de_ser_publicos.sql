/*
  P0.4 · LOS BENEFICIOS DEJAN DE SER PUBLICOS (11/10/2026)

  QUE HABIA. La politica de lectura de `account_entitlements` -la tabla que dice quien tiene Equipo Pro,
  Torneo Pro, Cancha Destacada, Profesor Pro o Tienda Pro, con su fecha de vencimiento y el pago que lo
  origino- era asi (20260621002902_optimize_rls_policy_performance.sql:77-84):

      alter policy "owners and admins can read entitlements"
      on public.account_entitlements
      using (
        owner_id = (select auth.uid())
        or (select app_private.has_role('admin'))
        or (plan_code = 'team_pro'::billing_plan_code and target_type = 'team')   <-- el problema
      );

  Dos defectos en la misma politica:
    1. El tercer termino deja leer TODAS las filas de Equipo Pro a CUALQUIERA -y, al no tener clausula
       `to`, tambien sin sesion-: con la clave publica que viaja en el navegador se puede averiguar
       quien paga, de que equipo, desde cuando y hasta cuando, y con que pago se activo.
    2. No tiene clausula `to`, asi que alcanza tambien al rol anonimo.

  POR QUE ESE TERCER TERMINO NO HACE FALTA (verificado en el codigo, las 30 lecturas de la tabla):
    - Todas las pantallas y rutas leen SOLO lo propio: filtran por `owner_id = <el usuario>`
      (`lib/arena-data.ts:227`, `app/mis-canchas/page.tsx:59`, `app/api/invite-links/route.ts:40`,
      `app/api/tournament-teams/route.ts:116`, `app/api/tournaments/route.ts:88,114`,
      `app/api/payments/mercadopago/preference/route.ts:75`, `subscription/route.ts:78`).
    - Los paneles de administracion quedan cubiertos por el termino de `has_role('admin')`
      (`app/admin/page.tsx:142`, `app/admin/canchas:75`, `app/admin/emails:68`,
      `app/admin/profesores:65`, `app/admin/torneos:140`, `app/api/admin/grants:216`,
      `app/api/admin/notifications/renewals:69`).
    - La entrega de pagos (`lib/payment-fulfillment.ts:640,657`) usa `service_role`, que no pasa por RLS.
    No hay NINGUNA pantalla publica que muestre el Pro de otra cuenta.

  QUE CAMBIA: la misma politica, con el alcance y la condicion corregidos.
    - `to authenticated`: el rol anonimo deja de poder leer nada de esta tabla.
    - Se reemplaza el termino abierto de Equipo Pro por uno atado a quien corresponde: el beneficio de un
      equipo lo ve quien MANEJA ese equipo (`app_private.owns_team(target_id)`), no cualquiera.

  POR QUE ASI Y NO CON LA FUNCION SUELTA PARA TODOS: la leccion de P0.3, que costo un error real en la
  base -`ERROR: 42501: permission denied for function owns_team`-. La politica que un rol evalua no puede
  llamar funciones que ese rol no puede ejecutar, y `owns_team` esta habilitada SOLO para `authenticated`
  (20260618213030_harden_app_private_function_grants.sql:14). Con la clausula `to authenticated`, el rol
  anonimo no la evalua y no puede fallar.

  REVERSION (volver exactamente a como estaba):

      alter policy "owners and admins can read entitlements"
      on public.account_entitlements
      to public
      using (
        owner_id = (select auth.uid())
        or (select app_private.has_role('admin'))
        or (plan_code = 'team_pro'::billing_plan_code and target_type = 'team')
      );
*/

drop policy if exists "authenticated can read team pro entitlements" on public.account_entitlements;

alter policy "owners and admins can read entitlements"
  on public.account_entitlements
  to authenticated
  using (
    owner_id = (select auth.uid())
    or (select app_private.has_role('admin'))
    or (target_type = 'team' and (select app_private.owns_team(target_id)))
  );
