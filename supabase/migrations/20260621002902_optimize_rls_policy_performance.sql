-- Optimize RLS policies flagged by Supabase advisors.
-- The access model is unchanged; auth/app_private calls are wrapped in SELECT
-- so Postgres can avoid unnecessary per-row init plan work.

alter policy "users can update own profile"
on public.profiles
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

alter policy "users can read own roles"
on public.user_roles
using (user_id = (select auth.uid()) or (select app_private.has_role('admin')));

alter policy "users can choose allowed roles"
on public.user_roles
with check (
  user_id = (select auth.uid())
  and role = any (array['player'::app_role, 'captain'::app_role, 'venue_owner'::app_role, 'organizer'::app_role, 'referee'::app_role])
);

alter policy "authenticated users can create venues"
on public.venues
with check (owner_id = (select auth.uid()));

alter policy "venue owners can update venues"
on public.venues
using (owner_id = (select auth.uid()) or (select app_private.has_role('admin')))
with check (owner_id = (select auth.uid()) or (select app_private.has_role('admin')));

alter policy "authenticated users can create teams"
on public.teams
with check (owner_id = (select auth.uid()));

alter policy "team owners can update teams"
on public.teams
using (owner_id = (select auth.uid()) or (select app_private.has_role('admin')))
with check (owner_id = (select auth.uid()) or (select app_private.has_role('admin')));

alter policy "team owners can manage members"
on public.team_members
with check ((select app_private.owns_team(team_id)) or profile_id = (select auth.uid()));

alter policy "team owners can update members"
on public.team_members
using ((select app_private.owns_team(team_id)) or profile_id = (select auth.uid()))
with check ((select app_private.owns_team(team_id)) or profile_id = (select auth.uid()));

alter policy "officials and captains can submit results"
on public.match_result_submissions
with check (
  submitted_by = (select auth.uid())
  and (
    (select app_private.can_manage_match(match_id))
    or (select app_private.has_role('referee'))
    or exists (
      select 1
      from public.matches m
      where m.id = match_result_submissions.match_id
        and ((select app_private.owns_team(m.home_team_id)) or (select app_private.owns_team(m.away_team_id)))
    )
  )
);

alter policy "captains can confirm their result"
on public.result_confirmations
with check (profile_id = (select auth.uid()) and (select app_private.owns_team(team_id)));

alter policy "captains can update their confirmation"
on public.result_confirmations
using (profile_id = (select auth.uid()) and (select app_private.owns_team(team_id)))
with check (profile_id = (select auth.uid()) and (select app_private.owns_team(team_id)));

alter policy "team staff can manage lineups"
on public.lineups
with check (submitted_by = (select auth.uid()) and (select app_private.owns_team(team_id)));

drop policy if exists "authenticated can read team pro entitlements" on public.account_entitlements;
alter policy "owners and admins can read entitlements"
on public.account_entitlements
using (
  owner_id = (select auth.uid())
  or (select app_private.has_role('admin'))
  or (plan_code = 'team_pro'::billing_plan_code and target_type = 'team')
);

alter policy "users and admins can read payment requests"
on public.payment_requests
using (requester_id = (select auth.uid()) or (select app_private.has_role('admin')));

drop policy if exists "admins can review payment requests" on public.payment_requests;
drop policy if exists "users can keep own requests pending or cancelled" on public.payment_requests;
create policy "admins or owners can update payment requests"
on public.payment_requests
for update
to authenticated
using (
  (select app_private.has_role('admin'))
  or (
    requester_id = (select auth.uid())
    and status = any (array['pending_review'::payment_request_status, 'rejected'::payment_request_status])
  )
)
with check (
  (select app_private.has_role('admin'))
  or (
    requester_id = (select auth.uid())
    and status = any (array['pending_review'::payment_request_status, 'cancelled'::payment_request_status])
  )
);

alter policy "users can create own payment requests"
on public.payment_requests
with check (
  requester_id = (select auth.uid())
  and status = 'pending_review'::payment_request_status
  and not exists (
    select 1
    from public.user_blocks ub
    where ub.blocked_user_id = (select auth.uid())
  )
);

alter policy "users and admins can read payment messages"
on public.payment_messages
using (
  (select app_private.has_role('admin'))
  or exists (
    select 1
    from public.payment_requests pr
    where pr.id = payment_messages.payment_request_id
      and pr.requester_id = (select auth.uid())
  )
);

alter policy "participants can write payment messages"
on public.payment_messages
with check (
  sender_id = (select auth.uid())
  and (
    (select app_private.has_role('admin'))
    or exists (
      select 1
      from public.payment_requests pr
      where pr.id = payment_messages.payment_request_id
        and pr.requester_id = (select auth.uid())
    )
  )
);

alter policy "admins can read user blocks"
on public.user_blocks
using ((select app_private.has_role('admin')) or blocked_user_id = (select auth.uid()));

alter policy "admins can create user blocks"
on public.user_blocks
with check ((select app_private.has_role('admin')) and blocked_by = (select auth.uid()));

drop policy if exists "admins can manage feature flags" on public.app_feature_flags;
create policy "admins can insert feature flags"
on public.app_feature_flags
for insert
to authenticated
with check ((select app_private.has_role('admin')));
create policy "admins can update feature flags"
on public.app_feature_flags
for update
to authenticated
using ((select app_private.has_role('admin')))
with check ((select app_private.has_role('admin')));
create policy "admins can delete feature flags"
on public.app_feature_flags
for delete
to authenticated
using ((select app_private.has_role('admin')));

drop policy if exists "admins can manage live stream channels" on public.live_stream_channels;
create policy "admins can insert live stream channels"
on public.live_stream_channels
for insert
to authenticated
with check ((select app_private.has_role('admin')));
create policy "admins can update live stream channels"
on public.live_stream_channels
for update
to authenticated
using ((select app_private.has_role('admin')))
with check ((select app_private.has_role('admin')));
create policy "admins can delete live stream channels"
on public.live_stream_channels
for delete
to authenticated
using ((select app_private.has_role('admin')));

drop policy if exists "admins can manage live stream permissions" on public.live_stream_permissions;
alter policy "admins and owners can read live stream permissions"
on public.live_stream_permissions
using (
  user_id = (select auth.uid())
  or (select app_private.has_role('admin'))
  or (select app_private.can_manage_tournament(tournament_id))
);
create policy "admins can insert live stream permissions"
on public.live_stream_permissions
for insert
to authenticated
with check ((select app_private.has_role('admin')));
create policy "admins can update live stream permissions"
on public.live_stream_permissions
for update
to authenticated
using ((select app_private.has_role('admin')))
with check ((select app_private.has_role('admin')));
create policy "admins can delete live stream permissions"
on public.live_stream_permissions
for delete
to authenticated
using ((select app_private.has_role('admin')));

alter policy "tournament managers can create live stream events"
on public.live_stream_events
with check (created_by_user_id = (select auth.uid()) and (select app_private.can_manage_tournament(tournament_id)));

alter policy "admins and event actors can read live stream audit logs"
on public.live_stream_audit_logs
using (
  (select app_private.has_role('admin'))
  or actor_user_id = (select auth.uid())
  or exists (
    select 1
    from public.live_stream_events lse
    where lse.id = live_stream_audit_logs.live_stream_event_id
      and (select app_private.can_manage_tournament(lse.tournament_id))
  )
);

alter policy "authenticated can create live stream audit logs"
on public.live_stream_audit_logs
with check (actor_user_id = (select auth.uid()) or (select app_private.has_role('admin')));

alter policy "organizers can create tournament draws"
on public.tournament_draws
with check (created_by = (select auth.uid()) and (select app_private.can_manage_tournament(tournament_id)));

alter policy "team owners can create friendly matches"
on public.friendly_matches
with check (created_by = (select auth.uid()) and (select app_private.owns_team(home_team_id)));

alter policy "team owners can update friendly matches"
on public.friendly_matches
using (
  (select app_private.has_role('admin'))
  or created_by = (select auth.uid())
  or (select app_private.owns_team(home_team_id))
  or (away_team_id is not null and (select app_private.owns_team(away_team_id)))
  or (status = 'open' and away_team_id is null)
)
with check (
  (select app_private.has_role('admin'))
  or created_by = (select auth.uid())
  or (select app_private.owns_team(home_team_id))
  or (away_team_id is not null and (select app_private.owns_team(away_team_id)))
);

alter policy "clients can insert ad campaign events"
on public.ad_campaign_events
with check (
  event_type = any (array['impression'::text, 'click'::text, 'dismiss'::text])
  and placement = any (array['sponsor_splash'::text, 'arena_led'::text])
  and (user_id is null or user_id = (select auth.uid()))
  and exists (
    select 1
    from public.ad_campaigns campaign
    where campaign.id = ad_campaign_events.campaign_id
      and campaign.status = 'active'::ad_campaign_status
      and campaign.starts_at <= now()
      and (campaign.ends_at is null or campaign.ends_at >= now())
  )
);

alter policy "users and admins can read notifications"
on public.user_notifications
using (user_id = (select auth.uid()) or (select app_private.has_role('admin')));

alter policy "users can update own notification status"
on public.user_notifications
using (user_id = (select auth.uid()) or (select app_private.has_role('admin')))
with check (user_id = (select auth.uid()) or (select app_private.has_role('admin')));

alter policy "team owners can insert formation settings"
on public.team_formation_settings
with check ((select app_private.owns_team(team_id)) and updated_by = (select auth.uid()));

alter policy "team owners can update formation settings"
on public.team_formation_settings
using ((select app_private.owns_team(team_id)))
with check ((select app_private.owns_team(team_id)) and updated_by = (select auth.uid()));

alter policy "users can read own media update logs"
on public.profile_media_updates
using (user_id = (select auth.uid()) or (select app_private.has_role('admin')));

alter policy "users can insert own media update logs"
on public.profile_media_updates
with check (user_id = (select auth.uid()));
