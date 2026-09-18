create or replace function public.record_legal_acceptance(
  accepted_user_id uuid,
  accepted_email text,
  accepted_terms_version text,
  accepted_privacy_version text,
  accepted_liability_version text,
  accepted_source text default 'app',
  accepted_ip_address inet default null,
  accepted_user_agent text default null
)
returns public.legal_acceptances
language sql
security invoker
set search_path = public, app_private
as $$
  select app_private.record_legal_acceptance(
    accepted_user_id,
    accepted_email,
    accepted_terms_version,
    accepted_privacy_version,
    accepted_liability_version,
    accepted_source,
    accepted_ip_address,
    accepted_user_agent
  );
$$;

revoke all on function public.record_legal_acceptance(uuid, text, text, text, text, text, inet, text) from public;
revoke all on function public.record_legal_acceptance(uuid, text, text, text, text, text, inet, text) from anon;
grant execute on function public.record_legal_acceptance(uuid, text, text, text, text, text, inet, text) to authenticated;
