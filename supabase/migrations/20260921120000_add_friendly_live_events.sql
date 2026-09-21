-- Un amistoso no cuelga de un torneo, asi que su vivo no puede exigir `tournament_id`. En vez de
-- torneo, la fila guarda a que partido amistoso pertenece: es la columna que reemplaza a
-- `tournament_id` + `match_id` sin tocar el camino de torneos, que sigue usando las dos de siempre.
alter table public.live_stream_events
  alter column tournament_id drop not null,
  add column if not exists friendly_match_id uuid references public.friendly_matches(id) on delete cascade;

-- Todo vivo sale de un torneo o de un amistoso: nunca de los dos, nunca de ninguno.
do $$
begin
  alter table public.live_stream_events
    add constraint live_stream_events_origin_check
    check (tournament_id is not null or friendly_match_id is not null);
exception
  when duplicate_object then null;
end $$;

create index if not exists live_stream_events_friendly_match_idx
on public.live_stream_events(friendly_match_id, lifecycle_status);

-- Quien maneja el amistoso puede crear su vivo: el creador, los dueños de los dos equipos o un
-- admin. Es el mismo criterio que ya usa `friendly_match_stream_safety`.
create policy "friendly managers can create live stream events"
on public.live_stream_events for insert
to authenticated
with check (
  created_by_user_id = (select auth.uid())
  and tournament_id is null
  and exists (
    select 1
    from public.friendly_matches fm
    where fm.id = friendly_match_id
      and (
        (select app_private.has_role('admin'))
        or fm.created_by = (select auth.uid())
        or (select app_private.owns_team(fm.home_team_id))
        or (fm.away_team_id is not null and (select app_private.owns_team(fm.away_team_id)))
      )
  )
);
