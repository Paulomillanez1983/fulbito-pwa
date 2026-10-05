-- LA TABLA DEL VIVO EXIGIA UN TORNEO, Y POR ESO UN AMISTOSO NO SE PODIA ASENTAR NUNCA.
--
-- Medido el 2026-10-05: `live_stream_events` estaba en CERO filas, y la app transmite todos los dias.
-- La pantalla que transmite desde el telefono manda el video, dibuja la placa y cierra la publicacion
-- del canal, pero no dejaba registro del partido. Al agregar el asiento desde el servidor aparecio esta
-- traba: la tabla se creo con `tournament_id uuid NOT NULL`, asi que un partido de torneo se puede
-- asentar pero **un amistoso no** (no tiene torneo), y el insert lo rechaza la base.
--
-- El amistoso ya tenia su columna (`friendly_match_id`, agregada despues). Lo unico que faltaba era que
-- el torneo pudiera estar vacio.
--
-- POR QUE ESTO ES SEGURO: aflojar una restriccion de "no nulo" es una AMPLIACION. No puede romper
-- ninguna fila existente (y hoy no hay ninguna: la tabla esta vacia). No se borra ni se cambia ningun
-- dato; solo se permite una fila que antes no entraba.
--
-- OJO: NO se agrega una restriccion de "tiene que estar atado a un partido o a un amistoso". La tabla
-- tambien guarda los SORTEOS, que no tienen partido: solo torneo. Una restriccion asi romperia el
-- sorteo en vivo, que es una funcion que anda.
alter table public.live_stream_events
  alter column tournament_id drop not null;

-- Un indice para encontrar rapido el evento abierto de un amistoso (el de los partidos ya existe).
create index if not exists live_stream_events_friendly_match_id_idx
  on public.live_stream_events (friendly_match_id)
  where friendly_match_id is not null;

comment on column public.live_stream_events.tournament_id is
  'Torneo del evento. Puede estar vacio SOLO en amistosos (que no tienen torneo); en torneos y sorteos sigue siendo obligatorio por convencion de la app.';
