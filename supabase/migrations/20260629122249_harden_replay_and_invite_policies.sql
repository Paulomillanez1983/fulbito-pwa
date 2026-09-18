drop policy if exists "creators and admins can manage invite links" on public.invite_links;

create policy "creators and admins can read invite links"
on public.invite_links for select
to authenticated
using (
  created_by = (select auth.uid())
  or (select app_private.has_role('admin'))
  or (tournament_id is not null and (select app_private.can_manage_tournament(tournament_id)))
  or (team_id is not null and (select app_private.owns_team(team_id)))
);

create policy "creators and admins can create invite links"
on public.invite_links for insert
to authenticated
with check (
  (select app_private.has_role('admin'))
  or (
    created_by = (select auth.uid())
    and (
      (tournament_id is not null and (select app_private.can_manage_tournament(tournament_id)))
      or (team_id is not null and (select app_private.owns_team(team_id)))
    )
  )
);

create policy "creators and admins can update invite links"
on public.invite_links for update
to authenticated
using (
  created_by = (select auth.uid())
  or (select app_private.has_role('admin'))
  or (tournament_id is not null and (select app_private.can_manage_tournament(tournament_id)))
  or (team_id is not null and (select app_private.owns_team(team_id)))
)
with check (
  (select app_private.has_role('admin'))
  or (
    created_by = (select auth.uid())
    and (
      (tournament_id is not null and (select app_private.can_manage_tournament(tournament_id)))
      or (team_id is not null and (select app_private.owns_team(team_id)))
    )
  )
);

create policy "creators and admins can delete invite links"
on public.invite_links for delete
to authenticated
using (
  created_by = (select auth.uid())
  or (select app_private.has_role('admin'))
  or (tournament_id is not null and (select app_private.can_manage_tournament(tournament_id)))
  or (team_id is not null and (select app_private.owns_team(team_id)))
);

drop policy if exists "tournament managers can create live replay clips" on public.live_replay_clips;
drop policy if exists "tournament managers can update live replay clips" on public.live_replay_clips;
drop policy if exists "tournament managers can delete live replay clips" on public.live_replay_clips;

create policy "tournament managers can create live replay clips"
on public.live_replay_clips for insert
to authenticated
with check (
  created_by_user_id = (select auth.uid())
  and exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_replay_clips.live_stream_event_id
      and (
        (select app_private.has_role('admin'))
        or (select app_private.can_manage_tournament(lse.tournament_id))
      )
  )
);

create policy "tournament managers can update live replay clips"
on public.live_replay_clips for update
to authenticated
using (
  exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_replay_clips.live_stream_event_id
      and (
        (select app_private.has_role('admin'))
        or (select app_private.can_manage_tournament(lse.tournament_id))
      )
  )
)
with check (
  exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_replay_clips.live_stream_event_id
      and (
        (select app_private.has_role('admin'))
        or (select app_private.can_manage_tournament(lse.tournament_id))
      )
  )
);

create policy "tournament managers can delete live replay clips"
on public.live_replay_clips for delete
to authenticated
using (
  exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_replay_clips.live_stream_event_id
      and (
        (select app_private.has_role('admin'))
        or (select app_private.can_manage_tournament(lse.tournament_id))
      )
  )
);
