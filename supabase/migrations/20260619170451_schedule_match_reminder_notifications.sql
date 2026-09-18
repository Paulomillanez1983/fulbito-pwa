create or replace function app_private.notify_match_participants(
  reminder_kind text,
  window_start timestamptz,
  window_end timestamptz
)
returns integer
language plpgsql
security definer
set search_path = public, app_private
as $$
declare
  inserted_count integer := 0;
begin
  with tournament_targets as (
    select
      m.id as target_id,
      'match'::text as target_type,
      reminder_kind as notification_type,
      m.scheduled_at,
      coalesce(ht.name, 'Local') as home_name,
      coalesce(at.name, 'Visitante') as away_name,
      coalesce(v.name, 'Cancha a confirmar') as venue_name,
      user_id
    from public.matches m
    left join public.teams ht on ht.id = m.home_team_id
    left join public.teams at on at.id = m.away_team_id
    left join public.venues v on v.id = m.venue_id
    cross join lateral (
      select ht.owner_id as user_id where ht.owner_id is not null
      union
      select at.owner_id as user_id where at.owner_id is not null
      union
      select tm.profile_id as user_id
      from public.team_members tm
      where tm.profile_id is not null and tm.team_id in (m.home_team_id, m.away_team_id)
    ) participants
    where m.status <> 'final'
      and m.scheduled_at >= window_start
      and m.scheduled_at < window_end
  ),
  friendly_targets as (
    select
      fm.id as target_id,
      'friendly_match'::text as target_type,
      reminder_kind as notification_type,
      fm.scheduled_at,
      coalesce(ht.name, 'Local') as home_name,
      coalesce(at.name, 'Rival') as away_name,
      coalesce(v.name, 'Cancha a confirmar') as venue_name,
      user_id
    from public.friendly_matches fm
    left join public.teams ht on ht.id = fm.home_team_id
    left join public.teams at on at.id = fm.away_team_id
    left join public.venues v on v.id = fm.venue_id
    cross join lateral (
      select ht.owner_id as user_id where ht.owner_id is not null
      union
      select at.owner_id as user_id where at.owner_id is not null
      union
      select tm.profile_id as user_id
      from public.team_members tm
      where tm.profile_id is not null and tm.team_id in (fm.home_team_id, fm.away_team_id)
    ) participants
    where fm.status in ('open', 'accepted', 'scheduled', 'result_pending')
      and fm.scheduled_at >= window_start
      and fm.scheduled_at < window_end
  ),
  targets as (
    select * from tournament_targets
    union all
    select * from friendly_targets
  ),
  inserted as (
    insert into public.user_notifications (
      user_id,
      title,
      body,
      notification_type,
      target_type,
      target_id,
      action_url,
      priority,
      created_by,
      expires_at,
      metadata
    )
    select
      targets.user_id,
      case
        when reminder_kind = 'match_3h_reminder' then 'Tu partido empieza en 3 horas'
        else 'Hoy tenes partido'
      end,
      targets.home_name || ' vs ' || targets.away_name || ' / ' || targets.venue_name || ' / ' || to_char(targets.scheduled_at at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI'),
      reminder_kind,
      targets.target_type,
      targets.target_id,
      case when targets.target_type = 'friendly_match' then '/?start=friendly#friendly' else '/?tab=matches' end,
      case when reminder_kind = 'match_3h_reminder' then 'high' else 'normal' end,
      null,
      targets.scheduled_at + interval '6 hours',
      jsonb_build_object(
        'reminder_kind', reminder_kind,
        'scheduled_at', targets.scheduled_at,
        'source', 'cron'
      )
    from targets
    where targets.user_id is not null
      and not exists (
        select 1
        from public.user_notifications existing
        where existing.user_id = targets.user_id
          and existing.notification_type = reminder_kind
          and existing.target_type = targets.target_type
          and existing.target_id = targets.target_id
      )
    returning 1
  )
  select count(*) into inserted_count from inserted;

  return inserted_count;
end;
$$;

revoke all on function app_private.notify_match_participants(text, timestamptz, timestamptz) from public;
revoke all on function app_private.notify_match_participants(text, timestamptz, timestamptz) from anon;
revoke all on function app_private.notify_match_participants(text, timestamptz, timestamptz) from authenticated;

create or replace function app_private.notify_today_matches()
returns integer
language sql
security definer
set search_path = public, app_private
as $$
  select app_private.notify_match_participants(
    'match_day_reminder',
    date_trunc('day', now() at time zone 'America/Argentina/Buenos_Aires') at time zone 'America/Argentina/Buenos_Aires',
    (date_trunc('day', now() at time zone 'America/Argentina/Buenos_Aires') + interval '1 day') at time zone 'America/Argentina/Buenos_Aires'
  );
$$;

create or replace function app_private.notify_matches_three_hours_before()
returns integer
language sql
security definer
set search_path = public, app_private
as $$
  select app_private.notify_match_participants(
    'match_3h_reminder',
    now() + interval '3 hours',
    now() + interval '3 hours 15 minutes'
  );
$$;

revoke all on function app_private.notify_today_matches() from public;
revoke all on function app_private.notify_today_matches() from anon;
revoke all on function app_private.notify_today_matches() from authenticated;
revoke all on function app_private.notify_matches_three_hours_before() from public;
revoke all on function app_private.notify_matches_three_hours_before() from anon;
revoke all on function app_private.notify_matches_three_hours_before() from authenticated;

create extension if not exists pg_cron with schema extensions;

do $$
begin
  if not exists (select 1 from cron.job where jobname = 'notify-today-matches') then
    perform cron.schedule(
      'notify-today-matches',
      '0 13 * * *',
      'select app_private.notify_today_matches();'
    );
  end if;

  if not exists (select 1 from cron.job where jobname = 'notify-matches-three-hours-before') then
    perform cron.schedule(
      'notify-matches-three-hours-before',
      '*/15 * * * *',
      'select app_private.notify_matches_three_hours_before();'
    );
  end if;
end;
$$;
