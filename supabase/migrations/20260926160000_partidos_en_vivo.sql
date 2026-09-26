-- EL PORTAL DEL TORNEO ESCUCHA LOS PARTIDOS
--
-- POR QUE
--
-- Hasta ahora la unica tabla publicada para tiempo real era `user_notifications`. El portal del
-- torneo -fixture y tabla de posiciones- no se enteraba de nada: el organizador cargaba un gol y
-- quien estaba mirando seguia viendo el marcador viejo hasta recargar a mano.
--
-- Se publica `matches` y nada mas, por dos razones:
--
--  1. Es la tabla que cambia cuando pasa algo que importa. Un gol se guarda en `match_events` Y
--     deja el marcador en `matches`, asi que escuchar los partidos alcanza para ver los goles,
--     las tarjetas que cambian el resultado y el cierre de un partido. Publicar tambien
--     `match_events` seria escuchar el mismo hecho dos veces, y esa tabla no tiene
--     `tournament_id`, asi que habria que escuchar los eventos de TODOS los torneos para filtrar
--     despues en el navegador.
--
--  2. Es de lectura publica: el portal lo lee sin sesion, asi que las politicas ya dejan pasar el
--     SELECT, que es lo que Realtime necesita para entregar los cambios.
--
-- El cliente usa esto como SEÑAL, no como fuente de datos: cuando llega un aviso, vuelve a pedir la
-- pantalla al servidor. La tabla se sigue calculando en un solo lugar, `lib/standings.ts`.
--
-- La publicacion se toca envuelta en un chequeo porque `alter publication ... add table` falla si la
-- tabla ya estaba agregada, y esta migracion puede correr en una base que ya la tenga.

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'matches'
  ) then
    alter publication supabase_realtime add table public.matches;
  end if;
end $$;
