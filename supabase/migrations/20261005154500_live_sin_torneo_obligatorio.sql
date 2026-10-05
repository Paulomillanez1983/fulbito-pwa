-- INDICE PARA ENCONTRAR EL EVENTO ABIERTO DE UN AMISTOSO.
--
-- QUE PASO ACA, PARA QUE NO SE REPITA (correccion honesta del 2026-10-05):
-- Este archivo nacio con un `alter table ... alter column tournament_id drop not null`, porque leí la
-- migracion que CREO la tabla (`live_stream_events`) y vi `tournament_id uuid NOT NULL`. Concluí que la
-- tabla exigia un torneo y que por eso un amistoso no se podia asentar. **Estaba equivocado**: al
-- aplicar el cambio y sacar la foto del estado "antes", la columna YA figuraba como `is_nullable = YES`.
-- La migracion `20260921120000_add_friendly_live_events.sql` (del 21/09) ya habia hecho exactamente ese
-- `drop not null` — esta en su linea 5.
--
-- Leer la migracion que crea una tabla NO dice como esta hoy: hay que mirar las que vinieron despues, o
-- preguntarle a la base. Se dejo escrito para que el proximo no vuelva a deducirlo del archivo viejo.
--
-- Lo que SI hacía falta de este archivo es el indice: el evento abierto de un amistoso se busca por
-- `friendly_match_id` (ver `lib/live-evento.ts`), y ese camino no tenia indice.
create index if not exists live_stream_events_friendly_match_id_idx
  on public.live_stream_events (friendly_match_id)
  where friendly_match_id is not null;

comment on column public.live_stream_events.tournament_id is
  'Torneo del evento. Puede estar vacio SOLO en amistosos (que no tienen torneo); en torneos y sorteos sigue siendo obligatorio por convencion de la app.';
