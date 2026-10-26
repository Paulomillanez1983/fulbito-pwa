-- UN TORNEO SABE A QUIEN CONVOCA (26/10/2026)
--
-- EL HUECO: hoy no existe forma de distinguir un torneo que convoca CLUBES de uno que convoca EQUIPOS.
-- Verificado por tres vias sobre el esquema vivo. Sin esa distincion, el modelo del dueño no se puede
-- expresar: una federacion invita clubes, el club presenta sus categorias, y las categorias son los
-- equipos. Todo eso hoy se aplasta en una sola entidad, y por eso el cobro tambien se aplasta.
--
-- `audience = 'teams'` POR DEFECTO, Y ESO NO ES UN DETALLE: es lo que mantiene el comportamiento de hoy
-- exactamente igual. Todo torneo existente y todo torneo que se cree mientras el codigo no lea esta
-- columna convoca equipos, que es lo que pasa ahora. La columna entra sin cambiar una sola respuesta de
-- la API: es el cimiento, no el cambio.
--
-- ADITIVA: agrega una columna con valor por defecto y una restriccion. No toca filas, no reescribe
-- datos, no bloquea. Se puede aplicar antes o despues del codigo sin riesgo de romper nada, porque
-- nadie la lee todavia.
--
-- LO QUE VIENE DESPUES, Y NO ESTA EN ESTA MIGRACION:
--   1. `app/api/tournaments` acepta `audience` del organizador y lo guarda.
--   2. La inscripcion de un CLUB en un torneo con audience = 'clubs' queda gratis y sin `team_pro`.
--   3. La inscripcion de un EQUIPO sigue exigiendo `team_pro` sobre ESE equipo -el unico cobro-.
--   4. `lib/tournament-origin.ts` y `tests/security/matriz-de-cobro.test.mjs` cubren los dos caminos.
-- Se separa a proposito: el cimiento primero, el comportamiento despues, y cada uno con su verificacion.

alter table public.tournaments
  add column if not exists audience text not null default 'teams';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tournaments_audience_valida'
      and conrelid = 'public.tournaments'::regclass
  ) then
    alter table public.tournaments
      add constraint tournaments_audience_valida check (audience in ('clubs', 'teams'));
  end if;
end $$;

comment on column public.tournaments.audience is
  'A quien convoca la copa: clubs (federacion/liga invita clubes) o teams (club/cancha/profesor invita equipos). Los equipos son los que pagan team_pro (26/10/2026).';

create index if not exists tournaments_audience_idx on public.tournaments (audience);
