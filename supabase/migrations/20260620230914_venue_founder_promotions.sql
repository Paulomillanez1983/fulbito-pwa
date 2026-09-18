alter table public.billing_promotions
  add column if not exists max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  add column if not exists free_months integer not null default 0 check (free_months >= 0),
  add column if not exists renewal_discount_percent integer check (renewal_discount_percent is null or (renewal_discount_percent >= 0 and renewal_discount_percent <= 100)),
  add column if not exists renewal_discount_ends_at timestamptz,
  add column if not exists requires_google_maps boolean not null default false,
  add column if not exists audience text not null default 'all' check (audience in ('all', 'new_customers', 'renewals'));

alter table public.payment_requests
  add column if not exists metadata jsonb not null default '{}'::jsonb;

alter table public.venues
  add column if not exists google_maps_url text,
  add column if not exists verification_note text;

create index if not exists billing_promotions_founder_idx
on public.billing_promotions(plan_code, is_active, max_redemptions, free_months, renewal_discount_ends_at)
where plan_code = 'featured_venue';

create index if not exists payment_requests_metadata_gin_idx
on public.payment_requests using gin (metadata);

create index if not exists venues_google_maps_url_idx
on public.venues(google_maps_url)
where google_maps_url is not null;

do $$
declare
  constraint_name text;
begin
  select conname into constraint_name
  from pg_constraint
  where conrelid = 'public.payment_requests'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) = 'CHECK ((amount > 0))'
  limit 1;

  if constraint_name is not null then
    execute format('alter table public.payment_requests drop constraint %I', constraint_name);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.payment_requests'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like 'CHECK ((amount >=%0%))'
  ) and not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.payment_requests'::regclass
      and contype = 'c'
      and conname = 'payment_requests_amount_non_negative'
  ) then
    alter table public.payment_requests
      add constraint payment_requests_amount_non_negative check (amount >= 0);
  end if;
end $$;

insert into public.billing_promotions (
  plan_code,
  title,
  badge,
  description,
  discount_type,
  discount_value,
  applies_to_renewals,
  is_active,
  starts_at,
  ends_at,
  max_redemptions,
  free_months,
  renewal_discount_percent,
  renewal_discount_ends_at,
  requires_google_maps,
  audience
)
select
  'featured_venue'::public.billing_plan_code,
  'Fundadores Cancha Pro',
  'Primeras 1000 canchas',
  'Alta Cancha Pro bonificada por 3 meses. Luego 50% OFF hasta 2027 para las primeras sedes verificadas en Google Maps.',
  'percent',
  100,
  true,
  true,
  now(),
  '2027-01-01 00:00:00-03'::timestamptz,
  1000,
  3,
  50,
  '2027-01-01 00:00:00-03'::timestamptz,
  true,
  'new_customers'
where not exists (
  select 1
  from public.billing_promotions
  where plan_code = 'featured_venue'
    and badge = 'Primeras 1000 canchas'
);

create or replace function app_private.validate_payment_request_promotion()
returns trigger
language plpgsql
security definer
set search_path = public, app_private
as $$
declare
  promo_id uuid;
  promo_row public.billing_promotions%rowtype;
  used_count integer;
  maps_url text;
begin
  promo_id := nullif(new.metadata->>'promotion_id', '')::uuid;
  if promo_id is null then
    return new;
  end if;

  select * into promo_row
  from public.billing_promotions
  where id = promo_id
    and is_active
    and starts_at <= now()
    and (ends_at is null or ends_at >= now());

  if not found then
    raise exception 'La promocion ya no esta activa.';
  end if;

  if promo_row.plan_code <> new.plan_code then
    raise exception 'La promocion no corresponde a este plan.';
  end if;

  if promo_row.audience = 'new_customers' and exists (
    select 1
    from public.account_entitlements ae
    where ae.owner_id = new.requester_id
      and ae.plan_code = new.plan_code
      and ae.target_type = new.target_type
      and (ae.target_id = new.target_id or ae.target_id is null or new.target_id is null)
      and (ae.expires_at is null or ae.expires_at > now())
  ) then
    raise exception 'Esta promocion es solo para altas nuevas.';
  end if;

  if promo_row.requires_google_maps then
    maps_url := coalesce(nullif(new.metadata->>'google_maps_url', ''), '');
    if maps_url = '' or maps_url !~* '^https?://(www\.)?(google\.[^/]+/maps|maps\.app\.goo\.gl|goo\.gl/maps)' then
      raise exception 'Para esta promo necesitamos el enlace de Google Maps de la cancha.';
    end if;
  end if;

  if promo_row.max_redemptions is not null then
    select count(*) into used_count
    from public.payment_requests pr
    where pr.plan_code = promo_row.plan_code
      and pr.metadata->>'promotion_id' = promo_row.id::text
      and pr.status in ('pending_review', 'approved')
      and pr.id <> new.id;

    if used_count >= promo_row.max_redemptions then
      raise exception 'El cupo de esta promocion ya esta completo.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists payment_requests_validate_promotion on public.payment_requests;
create trigger payment_requests_validate_promotion
before insert or update of metadata, status on public.payment_requests
for each row execute function app_private.validate_payment_request_promotion();

