create or replace function app_private.accept_tournament_team_invite(
  invite_code text,
  accepted_team_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_invite public.invite_links%rowtype;
  selected_team public.teams%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Tenes que iniciar sesion para aceptar una invitacion.';
  end if;

  select *
  into selected_invite
  from public.invite_links il
  where il.code = invite_code
    and il.kind = 'tournament_team'
    and il.revoked_at is null
    and (il.expires_at is null or il.expires_at > now())
    and (il.max_uses is null or il.use_count < il.max_uses)
  for update;

  if selected_invite.id is null then
    raise exception 'La invitacion no existe, vencio o fue revocada.';
  end if;

  select *
  into selected_team
  from public.teams t
  where t.id = accepted_team_id;

  if selected_team.id is null then
    raise exception 'No se encontro el equipo.';
  end if;

  if selected_team.owner_id <> auth.uid() then
    raise exception 'Solo el dueno del equipo puede aceptar esta invitacion.';
  end if;

  insert into public.tournament_teams (tournament_id, team_id, status)
  values (selected_invite.tournament_id, selected_team.id, 'approved')
  on conflict (tournament_id, team_id)
  do update set status = excluded.status;

  insert into public.invite_acceptances (
    invite_link_id,
    accepted_by,
    team_id,
    tournament_id,
    metadata
  )
  values (
    selected_invite.id,
    auth.uid(),
    selected_team.id,
    selected_invite.tournament_id,
    jsonb_build_object('action', 'team_enrolled')
  );

  update public.invite_links
  set use_count = use_count + 1
  where id = selected_invite.id;

  return selected_invite.tournament_id;
end;
$$;
