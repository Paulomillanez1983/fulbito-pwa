-- =====================================================================================
-- LAS PREFERENCIAS TIENEN QUE ACEPTAR LA QUINTA VIA: LAS INVITACIONES
-- =====================================================================================
--
-- `notification_preferences` nacio con cuatro categorias (`account`, `support`, `contact`,
-- `promo`). Despues se agrego la quinta, `social`, para las invitaciones entre personas, que
-- viaja por la via transaccional porque una invitacion de un amigo no es una promocion.
--
-- El codigo ya la reconoce (`lib/notifications/types.ts`), el repartidor ya la respeta, y la
-- base ya la usa en el buzon. Lo unico que quedo atras es esta restriccion: con ella, la
-- pantalla de preferencias no podia guardar nada para invitaciones, y el error habria
-- aparecido recien cuando alguien intentara apagarlas.
--
-- Se reemplaza la restriccion por una que incluye las cinco. No se toca ningun dato.

begin;

alter table public.notification_preferences
  drop constraint if exists notification_preferences_category_check;

alter table public.notification_preferences
  add constraint notification_preferences_category_check
  check (category in ('account', 'support', 'contact', 'promo', 'social'));

commit;
