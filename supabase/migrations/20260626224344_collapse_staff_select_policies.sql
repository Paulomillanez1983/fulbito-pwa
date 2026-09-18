-- Keep one SELECT policy per table and split staff write access by action.
-- Supabase advisors flag FOR ALL policies because they also create SELECT checks.

drop policy if exists "tournament staff can manage posts" on public.tournament_posts;
drop policy if exists "tournament staff can create posts" on public.tournament_posts;
drop policy if exists "tournament staff can update posts" on public.tournament_posts;
drop policy if exists "tournament staff can delete posts" on public.tournament_posts;

create policy "tournament staff can create posts"
on public.tournament_posts for insert
to authenticated
with check ((select app_private.can_staff_tournament(tournament_id)));

create policy "tournament staff can update posts"
on public.tournament_posts for update
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)))
with check ((select app_private.can_staff_tournament(tournament_id)));

create policy "tournament staff can delete posts"
on public.tournament_posts for delete
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)));

drop policy if exists "tournament staff can manage documents" on public.tournament_documents;
drop policy if exists "tournament staff can create documents" on public.tournament_documents;
drop policy if exists "tournament staff can update documents" on public.tournament_documents;
drop policy if exists "tournament staff can delete documents" on public.tournament_documents;

create policy "tournament staff can create documents"
on public.tournament_documents for insert
to authenticated
with check ((select app_private.can_staff_tournament(tournament_id)));

create policy "tournament staff can update documents"
on public.tournament_documents for update
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)))
with check ((select app_private.can_staff_tournament(tournament_id)));

create policy "tournament staff can delete documents"
on public.tournament_documents for delete
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)));

drop policy if exists "tournament staff can manage sponsors" on public.tournament_sponsors;
drop policy if exists "tournament staff can create sponsors" on public.tournament_sponsors;
drop policy if exists "tournament staff can update sponsors" on public.tournament_sponsors;
drop policy if exists "tournament staff can delete sponsors" on public.tournament_sponsors;

create policy "tournament staff can create sponsors"
on public.tournament_sponsors for insert
to authenticated
with check ((select app_private.can_staff_tournament(tournament_id)));

create policy "tournament staff can update sponsors"
on public.tournament_sponsors for update
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)))
with check ((select app_private.can_staff_tournament(tournament_id)));

create policy "tournament staff can delete sponsors"
on public.tournament_sponsors for delete
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)));

drop policy if exists "tournament owners can manage staff" on public.tournament_staff;
drop policy if exists "tournament owners can create staff" on public.tournament_staff;
drop policy if exists "tournament owners can update staff" on public.tournament_staff;
drop policy if exists "tournament owners can delete staff" on public.tournament_staff;

create policy "tournament owners can create staff"
on public.tournament_staff for insert
to authenticated
with check ((select app_private.can_manage_tournament(tournament_id)));

create policy "tournament owners can update staff"
on public.tournament_staff for update
to authenticated
using ((select app_private.can_manage_tournament(tournament_id)))
with check ((select app_private.can_manage_tournament(tournament_id)));

create policy "tournament owners can delete staff"
on public.tournament_staff for delete
to authenticated
using ((select app_private.can_manage_tournament(tournament_id)));

drop policy if exists "tournament staff can manage match events" on public.match_events;
drop policy if exists "tournament staff can create match events" on public.match_events;
drop policy if exists "tournament staff can update match events" on public.match_events;
drop policy if exists "tournament staff can delete match events" on public.match_events;

create policy "tournament staff can create match events"
on public.match_events for insert
to authenticated
with check ((select app_private.can_staff_tournament(tournament_id)));

create policy "tournament staff can update match events"
on public.match_events for update
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)))
with check ((select app_private.can_staff_tournament(tournament_id)));

create policy "tournament staff can delete match events"
on public.match_events for delete
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)));

drop policy if exists "tournament staff can manage player suspensions" on public.player_suspensions;
drop policy if exists "tournament staff can create player suspensions" on public.player_suspensions;
drop policy if exists "tournament staff can update player suspensions" on public.player_suspensions;
drop policy if exists "tournament staff can delete player suspensions" on public.player_suspensions;

create policy "tournament staff can create player suspensions"
on public.player_suspensions for insert
to authenticated
with check ((select app_private.can_staff_tournament(tournament_id)));

create policy "tournament staff can update player suspensions"
on public.player_suspensions for update
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)))
with check ((select app_private.can_staff_tournament(tournament_id)));

create policy "tournament staff can delete player suspensions"
on public.player_suspensions for delete
to authenticated
using ((select app_private.can_staff_tournament(tournament_id)));
