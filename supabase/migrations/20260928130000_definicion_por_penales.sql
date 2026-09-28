-- DEFINICION POR PENALES.
--
-- EL PROBLEMA QUE RESUELVE
--
-- Un partido de eliminacion directa que termina empatado en los 90 se define desde los doce
-- pasos. El sistema no tenia DONDE guardar esa definicion, y el motor de llaves hacia esto:
--
--     if (match.home_score === match.away_score) return null;   // <- sin ganador
--
-- y con un solo partido sin ganador, la ronda siguiente NO se llenaba:
--
--     if (currentRound.some((m) => !matchWinnerId(m))) return;  // <- return mudo
--
-- El torneo quedaba TRABADO EN SILENCIO: el organizador veia un cuadro a medio pintar, sin
-- error, sin cartel y sin aviso. Y como los penales no existian en ningun lado del sistema,
-- tampoco habia forma de destrabarlo desde la app. Es el peor tipo de falla: la que no se ve.
--
-- Datos que lo confirman: `matches` no tenia ninguna columna de penales, y el proyecto tampoco
-- tenia pruebas de comportamiento de `lib/fixtures.ts` (la parte que arma y avanza el cuadro).
--
-- POR QUE DOS COLUMNAS Y NO UNA
--
-- Guardar "quien gano" seria guardar una interpretacion. Guardar los penales de cada lado es
-- guardar el DATO: con el dato se puede mostrar el resultado completo ("2-2, 4-3 en penales")
-- y recalcular el ganador si algun dia hace falta. Con un booleano, no.
--
-- POR QUE SON NULLABLE
--
-- La enorme mayoria de los partidos no llega a penales: toda la fase de zonas y las llaves que
-- se definen en los 90 minutos. `null` significa "este partido no se definio por penales", que
-- es distinto de "se definio 0-0".

alter table public.matches
  add column if not exists home_penalties integer,
  add column if not exists away_penalties integer;

-- El resultado de un partido se carga PRIMERO como una presentacion a revisar
-- (`match_result_submissions`) y el admin la aprueba despues. Los penales viajan por el mismo
-- camino, asi que la presentacion tambien tiene que poder llevarlos: si no, el dato se pierde
-- entre que el organizador lo carga y el admin lo aprueba.
alter table public.match_result_submissions
  add column if not exists home_penalties integer,
  add column if not exists away_penalties integer;

do $$
begin
  alter table public.matches
    add constraint matches_penalties_range_check
    check (
      (home_penalties is null or home_penalties between 0 and 30)
      and (away_penalties is null or away_penalties between 0 and 30)
    );
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter table public.match_result_submissions
    add constraint match_result_submissions_penalties_range_check
    check (
      (home_penalties is null or home_penalties between 0 and 30)
      and (away_penalties is null or away_penalties between 0 and 30)
    );
exception
  when duplicate_object then null;
end $$;

-- LOS DOS LADOS VAN JUNTOS, SIEMPRE.
--
-- O se cargan los penales de los dos equipos, o no se carga ninguno. Media definicion no existe:
-- un 4-? no dice quien paso, y si se guardara asi el motor volveria a no saber el ganador y el
-- cuadro volveria a trabarse. La restriccion convierte ese error en un error de escritura, que
-- se ve, en vez de en un torneo trabado, que no se ve.
do $$
begin
  alter table public.matches
    add constraint matches_penalties_pair_check
    check ((home_penalties is null) = (away_penalties is null));
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter table public.match_result_submissions
    add constraint match_result_submissions_penalties_pair_check
    check ((home_penalties is null) = (away_penalties is null));
exception
  when duplicate_object then null;
end $$;

-- UNA DEFINICION POR PENALES TIENE GANADOR.
--
-- Si se cargaron los dos lados, no pueden ser iguales: un 4-4 desde los doce pasos no existe en
-- el reglamento, y si entrara, el motor otra vez no sabria quien paso. Misma logica que arriba:
-- mejor un error visible al guardar que un cuadro trabado en silencio.
do $$
begin
  alter table public.matches
    add constraint matches_penalties_decide_check
    check (home_penalties is null or away_penalties is null or home_penalties <> away_penalties);
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter table public.match_result_submissions
    add constraint match_result_submissions_penalties_decide_check
    check (home_penalties is null or away_penalties is null or home_penalties <> away_penalties);
exception
  when duplicate_object then null;
end $$;
