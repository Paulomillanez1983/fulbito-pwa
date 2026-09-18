create type public.support_ticket_status as enum ('open', 'in_progress', 'resolved', 'closed');
create type public.support_ticket_category as enum ('account', 'payment', 'venue', 'team', 'tournament', 'bug', 'other');

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  category public.support_ticket_category not null default 'other',
  subject text not null,
  status public.support_ticket_status not null default 'open',
  priority text not null default 'normal' check (priority in ('normal', 'high')),
  related_type text,
  related_id uuid,
  assigned_to uuid references public.profiles(id) on delete set null,
  last_message_at timestamptz not null default now(),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 2 and 2000),
  created_at timestamptz not null default now()
);

create index support_tickets_requester_status_idx
on public.support_tickets(requester_id, status, last_message_at desc);

create index support_tickets_status_last_message_idx
on public.support_tickets(status, last_message_at desc);

create index support_messages_ticket_created_idx
on public.support_messages(ticket_id, created_at);

create or replace function app_private.can_use_support(target_user_id uuid)
returns boolean
language sql
security definer
set search_path = public, app_private
as $$
  select
    target_user_id = auth.uid()
    and (
      app_private.has_role('admin')
      or exists (
        select 1
        from public.account_entitlements ae
        where ae.owner_id = target_user_id
          and (ae.expires_at is null or ae.expires_at >= now())
      )
      or exists (
        select 1
        from public.venues v
        where v.owner_id = target_user_id
      )
    );
$$;

create or replace function app_private.touch_support_ticket()
returns trigger
language plpgsql
security definer
set search_path = public, app_private
as $$
begin
  update public.support_tickets
  set last_message_at = new.created_at,
      updated_at = new.created_at,
      status = case
        when status in ('resolved', 'closed') and not app_private.has_role('admin') then 'open'::public.support_ticket_status
        else status
      end
  where id = new.ticket_id;
  return new;
end;
$$;

create trigger touch_support_ticket_after_message
after insert on public.support_messages
for each row execute function app_private.touch_support_ticket();

alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;

create policy "support participants can read tickets"
on public.support_tickets for select
to authenticated
using (requester_id = (select auth.uid()) or (select app_private.has_role('admin')));

create policy "pro users and venues can create support tickets"
on public.support_tickets for insert
to authenticated
with check (
  requester_id = (select auth.uid())
  and (select app_private.can_use_support(requester_id))
  and status = 'open'::public.support_ticket_status
);

create policy "support participants can update tickets"
on public.support_tickets for update
to authenticated
using ((select app_private.has_role('admin')))
with check ((select app_private.has_role('admin')));

create policy "support participants can read messages"
on public.support_messages for select
to authenticated
using (
  exists (
    select 1
    from public.support_tickets st
    where st.id = support_messages.ticket_id
      and (st.requester_id = (select auth.uid()) or (select app_private.has_role('admin')))
  )
);

create policy "support participants can write messages"
on public.support_messages for insert
to authenticated
with check (
  sender_id = (select auth.uid())
  and exists (
    select 1
    from public.support_tickets st
    where st.id = support_messages.ticket_id
      and (st.requester_id = (select auth.uid()) or (select app_private.has_role('admin')))
  )
);

grant execute on function app_private.can_use_support(uuid) to authenticated;
