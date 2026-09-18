alter table public.payment_requests
  add column if not exists payment_provider text not null default 'manual',
  add column if not exists provider_preference_id text,
  add column if not exists provider_payment_id text,
  add column if not exists provider_status text,
  add column if not exists external_reference text,
  add column if not exists checkout_url text,
  add column if not exists webhook_received_at timestamptz,
  add column if not exists provider_payload jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.payment_requests'::regclass
      and conname = 'payment_requests_payment_provider_check'
  ) then
    alter table public.payment_requests
      add constraint payment_requests_payment_provider_check
      check (payment_provider in ('manual', 'mercadopago'));
  end if;
end $$;

create unique index if not exists payment_requests_external_reference_key
on public.payment_requests (external_reference)
where external_reference is not null;

create unique index if not exists payment_requests_provider_payment_id_key
on public.payment_requests (payment_provider, provider_payment_id)
where provider_payment_id is not null;

create index if not exists payment_requests_provider_status_idx
on public.payment_requests (payment_provider, provider_status, created_at desc);
