-- Referee is an operational tournament assignment, not a self-service account role.
-- Keep the enum value for compatibility, but remove every global privilege path.

create or replace function app_private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_role text;
  safe_role public.app_role;
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1), 'Jugador Fulbito'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;

  requested_role = coalesce(new.raw_user_meta_data ->> 'selected_role', 'player');
  if requested_role in ('player', 'captain', 'venue_owner', 'organizer') then
    safe_role = requested_role::public.app_role;
  else
    safe_role = 'player'::public.app_role;
  end if;

  insert into public.user_roles (user_id, role)
  values (new.id, safe_role)
  on conflict do nothing;

  return new;
end;
$$;

drop policy if exists "users can choose allowed roles" on public.user_roles;

create policy "users can choose allowed roles"
on public.user_roles for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and role = any (array[
    'player'::public.app_role,
    'captain'::public.app_role,
    'venue_owner'::public.app_role,
    'organizer'::public.app_role
  ])
);

delete from public.user_roles
where role = 'referee'::public.app_role;

create or replace function app_private.can_manage_match(target_match_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select app_private.has_role('admin')
    or exists (
      select 1
      from public.matches m
      where m.id = target_match_id
        and app_private.can_manage_tournament(m.tournament_id)
    )
    or exists (
      select 1
      from public.matches m
      join public.venues v on v.id = m.venue_id
      where m.id = target_match_id
        and v.owner_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.matches m
      join public.tournament_staff staff on staff.tournament_id = m.tournament_id
      where m.id = target_match_id
        and staff.user_id = (select auth.uid())
        and staff.status = 'active'
        and staff.role in ('owner', 'admin', 'referee', 'scorekeeper')
    );
$$;

drop policy if exists "officials and captains can submit results" on public.match_result_submissions;

create policy "officials and captains can submit results"
on public.match_result_submissions for insert
to authenticated
with check (
  submitted_by = (select auth.uid())
  and (
    (select app_private.can_manage_match(match_id))
    or exists (
      select 1
      from public.matches m
      where m.id = match_result_submissions.match_id
        and ((select app_private.owns_team(m.home_team_id)) or (select app_private.owns_team(m.away_team_id)))
    )
  )
);
