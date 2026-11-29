-- The product document is public by link (ADR-0049, amending ADR-0048): anyone, signed in or not, reads the newest
-- version of a published document through `public_product_document`, at xomoni.com/product/document in Persian (slug
-- `product`) or English (slug `product-en`). Only the newest version, and only of a slug listed here: the table itself,
-- its older versions and every write stay a super-admin's, under the policies of ADR-0048. No content is added here;
-- the versions are in the database only.
--
-- Unpublishing a document is deleting its row, as the maintainer, in the SQL editor:
--   delete from public.product_document_publications where slug = 'product-en';
-- and publishing it again is inserting it:
--   insert into public.product_document_publications (slug) values ('product-en');

-- ── Which documents are public ──────────────────────────────────────────────────────────────────
-- One row per published slug. A slug needs no version yet: the website falls back to the other language until it has
-- one.
create table public.product_document_publications (
  slug text primary key check (slug ~ '^[a-z0-9-]{1,40}$'),
  published_at timestamptz not null default now()
);

-- Row Level Security with no policy and no grant: neither anon nor authenticated, not even a super-admin, reads or
-- changes it through the Data API. The maintainer changes it with SQL.
alter table public.product_document_publications enable row level security;
revoke all on public.product_document_publications from public, anon, authenticated;

-- The admin role reads and writes it, as it does the other tables (#149), so the local stack's tests can unpublish.
grant select, insert, delete on public.product_document_publications to service_role;

-- The product document in Persian and in English.
insert into public.product_document_publications (slug) values ('product'), ('product-en');

-- ── The public read ─────────────────────────────────────────────────────────────────────────────
-- The newest version of a published document, or no row: when the slug isn't published, has no version, or is null.
-- Security definer, so it reads product_documents past its Row Level Security, which stays super-admin only; it takes
-- no version id, so nobody reaches an older version through it. Newest by time, then by id, as the website lists them.
create function public.public_product_document(p_slug text)
returns table (id bigint, slug text, title text, created_at timestamptz, html text)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.slug, d.title, d.created_at, d.html
  from public.product_documents d
  where d.slug = p_slug
    and exists (select 1 from public.product_document_publications p where p.slug = d.slug)
  order by d.created_at desc, d.id desc
  limit 1
$$;

revoke execute on function public.public_product_document(text) from public;
grant execute on function public.public_product_document(text) to anon, authenticated, service_role;
