create or replace function app_private.protect_team_member_personal_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if old.profile_id is not null and old.profile_id <> auth.uid() then
    if new.profile_id is distinct from old.profile_id
      or new.display_name is distinct from old.display_name
      or new.alias is distinct from old.alias
      or new.jersey_number is distinct from old.jersey_number
      or new.position is distinct from old.position
      or new.photo_url is distinct from old.photo_url
      or new.avatar_url is distinct from old.avatar_url
      or new.card_photo_url is distinct from old.card_photo_url
      or new.photo_frame is distinct from old.photo_frame then
      raise exception 'Solo el jugador puede editar su ficha personal.' using errcode = '42501';
    end if;
  end if;

  if old.profile_id is distinct from new.profile_id
    and new.profile_id is not null
    and new.profile_id <> auth.uid() then
    raise exception 'No podes vincular una ficha a otro usuario.' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists protect_team_member_personal_profile on public.team_members;

create trigger protect_team_member_personal_profile
before update on public.team_members
for each row
execute function app_private.protect_team_member_personal_profile();