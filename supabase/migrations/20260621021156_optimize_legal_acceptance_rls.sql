drop policy if exists "users can read own legal acceptances" on public.legal_acceptances;
drop policy if exists "admins can read legal acceptances" on public.legal_acceptances;

create policy "users or admins can read legal acceptances"
on public.legal_acceptances
for select
to authenticated
using (user_id = (select auth.uid()) or (select app_private.has_role('admin')));
