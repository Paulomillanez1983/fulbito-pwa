create or replace function app_private.is_allowed_admin_email()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'paulo10000llanes@gmail.com';
$$;

create or replace function app_private.has_role(target_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role = target_role
      and (
        target_role <> 'admin'::public.app_role
        or app_private.is_allowed_admin_email()
      )
  );
$$;

create or replace function app_private.has_any_role(target_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role = any(target_roles)
      and (
        role <> 'admin'::public.app_role
        or app_private.is_allowed_admin_email()
      )
  );
$$;

delete from public.user_roles ur
using auth.users au
where ur.user_id = au.id
  and ur.role = 'admin'::public.app_role
  and lower(coalesce(au.email, '')) <> 'paulo10000llanes@gmail.com';

revoke all on function app_private.is_allowed_admin_email() from public;
revoke all on function app_private.is_allowed_admin_email() from anon;
grant execute on function app_private.is_allowed_admin_email() to authenticated;
