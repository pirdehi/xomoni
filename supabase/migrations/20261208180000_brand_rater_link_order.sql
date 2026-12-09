-- Other people's view (#619, ADR-0061): a person's links listed in the order they were made, oldest first, the same on
-- their page, in their export and in the super-admin's view. Links made together share their transaction's
-- `created_at`, so the list left a batch in no particular order (Ben, Ana, Cy for links made for Ana, Ben and Cy).
-- `made_seq` numbers each link as `brand_rater_invite` inserts it, so a batch keeps the order of its labels. It is never
-- shown, exported or used for anything else. A new migration: 20261207140000_brand_raters.sql is already applied.

-- Filled for every link from now on; links made before get a number in no particular order.
alter table public.brand_rater_invites add column made_seq bigint generated always as identity;

-- The person's links and their states, for their page, their export and the super-admin, in the order they were made:
-- never a token, its hash, a withdrawal told apart from a revocation, or an answer's time. Replaces the version of
-- 20261207140000_brand_raters.sql, which listed them newest first, a batch in no order; its grants stay.
create or replace function public.brand_rater_links(target uuid) returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'label', i.label, 'shown_name', i.shown_name,
      'state', public.brand_rater_state(i.status, i.expires_at),
      'created_at', i.created_at, 'expires_at', i.expires_at)
    order by i.created_at, i.made_seq), '[]'::jsonb)
  from public.brand_rater_invites i where i.user_id = target
$$;
