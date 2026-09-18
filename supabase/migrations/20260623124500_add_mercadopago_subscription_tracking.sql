alter table public.payment_requests
  add column if not exists provider_subscription_id text,
  add column if not exists provider_event_type text;

create unique index if not exists payment_requests_provider_subscription_id_key
on public.payment_requests (payment_provider, provider_subscription_id)
where provider_subscription_id is not null;

create index if not exists payment_requests_provider_subscription_status_idx
on public.payment_requests (provider_subscription_id, provider_status, created_at desc)
where provider_subscription_id is not null;
