revoke all on schema app_private from public;
grant usage on schema app_private to anon, authenticated;

revoke all on all functions in schema app_private from public;
revoke all on all functions in schema app_private from anon;
revoke all on all functions in schema app_private from authenticated;

grant execute on function app_private.resolve_invite_link(text) to anon, authenticated;
grant execute on function app_private.record_invite_acceptance(text, uuid, uuid, jsonb) to authenticated;
grant execute on function app_private.accept_tournament_team_invite(text, uuid) to authenticated;

grant execute on function app_private.has_role(public.app_role) to authenticated;
grant execute on function app_private.has_any_role(public.app_role[]) to authenticated;
grant execute on function app_private.owns_team(uuid) to authenticated;
grant execute on function app_private.can_manage_tournament(uuid) to authenticated;
grant execute on function app_private.can_manage_match(uuid) to authenticated;
grant execute on function app_private.has_active_venue_pro(uuid) to authenticated;
