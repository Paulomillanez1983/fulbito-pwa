create or replace function app_private.is_allowed_admin_email()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'paulomillanez@gmail.com';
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

insert into public.user_roles (user_id, role)
select id, 'admin'::public.app_role
from auth.users
where lower(coalesce(email, '')) = 'paulomillanez@gmail.com'
on conflict (user_id, role) do nothing;

delete from public.user_roles ur
using auth.users au
where ur.user_id = au.id
  and ur.role = 'admin'::public.app_role
  and lower(coalesce(au.email, '')) <> 'paulomillanez@gmail.com';
