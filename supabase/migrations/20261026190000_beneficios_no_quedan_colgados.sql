-- LOS BENEFICIOS NO QUEDAN COLGADOS CUANDO SE BORRA UN EQUIPO (26/10/2026)
--
-- Medido contra la base viva el 26/10/2026: `account_entitlements` tenia OCHO filas que la consulta de
-- huerfanos traia juntas, y no eran lo mismo:
--   - SEIS apuntaban a un `teams.id` que ya no existia (creadas entre el 04-oct y el 15-oct).
--   - DOS tenian `target_id` NULL, o sea, un beneficio de equipo sin equipo asignado. Una de ellas era
--     del mismo dia: borrarlas habria sacado un beneficio que alguien acaba de pagar.
-- Las seis se respaldaron en `respaldo_entitlements_20261026` y se borraron. Las dos NULL quedaron.
--
-- POR QUE PASA: `account_entitlements` tiene exactamente dos claves foraneas, `owner_id -> profiles` y
-- `source_payment_request_id -> payment_requests`. **`target_id` no tiene ninguna.** Nada impide que
-- quede apuntando a un equipo que ya no esta, y nada lo limpia al borrar el equipo.
--
-- POR QUE UN TRIGGER Y NO UNA FOREIGN KEY: agregar la FK obliga a validar todas las filas existentes en
-- el momento de crearla. El trigger no valida nada que ya este mal y cubre el caso desde el primer dia.
-- El dia que la tabla este limpia, la FK `on delete cascade` sigue siendo mejor invariante: queda como
-- decision aparte, no se mezcla con este arreglo.
--
-- ALCANCE DELIBERADO: borra SOLO los beneficios de equipo (`target_type = 'team'`). Los de cancha,
-- torneo y profesor no se tocan: un equipo borrado no puede invalidarlos.

create or replace function app_private.borrar_beneficios_del_equipo()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.account_entitlements
  where target_type = 'team'
    and target_id = old.id;
  return old;
end;
$$;

drop trigger if exists teams_limpia_beneficios on public.teams;

create trigger teams_limpia_beneficios
after delete on public.teams
for each row
execute function app_private.borrar_beneficios_del_equipo();

comment on function app_private.borrar_beneficios_del_equipo() is
  'Borra los beneficios de equipo cuando se borra el equipo. Causa raiz: account_entitlements.target_id no tiene clave foranea (26/10/2026).';
