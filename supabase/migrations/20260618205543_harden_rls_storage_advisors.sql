drop policy if exists "public can read ad assets" on storage.objects;

drop policy if exists "admins can read ad assets" on storage.objects;
create policy "admins can read ad assets"
on storage.objects for select
to authenticated
using (
  bucket_id = 'ad-assets'
  and (select app_private.has_role('admin'))
);

drop policy if exists "admins can create commercial tournaments" on public.tournaments;
drop policy if exists "users can create pending paid tournaments" on public.tournaments;
drop policy if exists "venue pro owners can create included tournaments" on public.tournaments;

create policy "authenticated can create commercial tournaments"
on public.tournaments for insert
to authenticated
with check (
  (
    organizer_id = (select auth.uid())
    and venue_id is null
    and commercial_source_venue_id is null
    and commercial_origin = 'paid_tournament_pro'
    and commercial_status = 'pending_payment'
  )
  or (
    organizer_id = (select auth.uid())
    and venue_id is not null
    and commercial_source_venue_id = venue_id
    and commercial_origin = 'venue_pro_included'
    and commercial_status = 'active'
    and (select app_private.has_active_venue_pro(venue_id))
  )
  or (select app_private.has_role('admin'))
);

drop policy if exists "creators and admins can manage invite links" on public.invite_links;
create policy "creators and admins can manage invite links"
on public.invite_links for all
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

drop policy if exists "admins can read invite acceptances" on public.invite_acceptances;
create policy "admins can read invite acceptances"
on public.invite_acceptances for select
to authenticated
using (
  (select app_private.has_role('admin'))
  or accepted_by = (select auth.uid())
  or exists (
    select 1
    from public.invite_links il
    where il.id = invite_link_id
      and (
        il.created_by = (select auth.uid())
        or (il.tournament_id is not null and (select app_private.can_manage_tournament(il.tournament_id)))
        or (il.team_id is not null and (select app_private.owns_team(il.team_id)))
      )
  )
);
