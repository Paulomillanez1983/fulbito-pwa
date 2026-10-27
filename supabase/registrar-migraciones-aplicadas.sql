-- REGISTRAR LAS 9 MIGRACIONES QUE SE APLICARON A MANO (27/10/2026)
--
-- QUE PASA. La base tiene los objetos, pero `supabase_migrations.schema_migrations` no tiene la fila
-- de 9 migraciones. Medido el 27/10/2026 objeto por objeto: `venue_slots` (14 columnas),
-- `venue_court_types` (6), `venues.slot_minutes`, `tournaments.audience`, el valor de enum
-- `organizacion_included` y los cuerpos de las funciones reemplazadas COINCIDEN con los archivos.
-- O sea: el esquema esta bien; el registro miente.
--
-- POR QUE HAY QUE ARREGLARLO. Mientras el registro mienta:
--   - `npm run drift` va a reportar 9 pendientes para siempre, y un aviso permanente deja de ser aviso;
--   - el proximo `supabase db push` va a intentar reaplicar 9 migraciones que la base ya tiene;
--   - y la sincronia queda siendo una coincidencia verificada a mano, no una garantia.
--
-- POR QUE ES SEGURO. Solo escribe en la tabla de registro. No toca ninguna tabla del producto.
-- Es idempotente: `on conflict do nothing`. Se puede correr dos veces sin efecto.
-- Para revertirlo: `delete from supabase_migrations.schema_migrations where version in (...)`.
--
-- COMO SE CORRE. Una sola vez, en el SQL editor del proyecto `tlggovsdkeptwsyytbsz`, o:
--   psql "$DATABASE_URL" -f supabase/registrar-migraciones-aplicadas.sql
--
-- DESPUES: `npm run drift` tiene que decir 0 pendientes. Si dice otra cosa, no estaba todo aplicado
-- y hay que mirar la diferencia antes de seguir.

begin;

insert into supabase_migrations.schema_migrations (version, name) values
  ('20261019200000', 'add_venue_slots'),
  ('20261019220000', 'add_venue_slot_solicitante'),
  ('20261020090000', 'add_venue_slot_codigo'),
  ('20261020120000', 'add_venue_slot_inicio_min'),
  ('20261020180000', 'add_venue_court_types'),
  ('20261026120000', 'la_acreditacion_a_mano_no_quema_el_primer_mes'),
  ('20261026190000', 'beneficios_no_quedan_colgados'),
  ('20261026220000', 'federacion_y_liga_crean_gratis'),
  ('20261027000000', 'torneos_saben_a_quien_convocan')
on conflict (version) do nothing;

-- Control: tienen que quedar 143 filas despues de correrlo.
select count(*) as migraciones_registradas from supabase_migrations.schema_migrations;

commit;
