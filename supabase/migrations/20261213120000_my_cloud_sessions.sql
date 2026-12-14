-- My Cloud's sealed Telegram sessions (#698, ADR-0069 §4): one row per person holding their Telegram session under two
-- locks. The browser locks it with the person's passphrase (layer 1); a Server Action locks that again with
-- `MY_CLOUD_SEAL_KEY` (layer 2) and writes the result here with the person's own session. Nothing here can open it: the
-- database holds ciphertext under two keys, the key version of the outer one, and when the row was saved.
--
--   - `my_cloud_sessions`: the sealed row. Row Level Security, owner only, for each of read, insert, update and delete,
--     plus the two-step rule (ADR-0036). `user_id` is always the caller (`auth.uid()`, a default no grant lets anyone
--     set), and the times are the database's own.
--   - `my_cloud_unlocks`: when the person's row was opened, for the limit of 10 an hour across every device. No grant
--     and no policy: only `my_cloud_take_unlock()` reads or writes it.
--   - `my_cloud_take_unlock()`: counts one unlock for the caller and says whether it is within the limit, atomically.
--   - *Delete my brand data* (`brand_delete_my_data()`) removes both; deleting the account removes both by cascade.
-- No Telegram data (file names, sizes, contents) is ever stored here (ADR-0069 §9).

-- ── The sealed session ──────────────────────────────────────────────────────────────────────────────
create table public.my_cloud_sessions (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  sealed text not null check (length(sealed) between 1 and 16384),
  key_version integer not null check (key_version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.my_cloud_sessions is
  'My Cloud (ADR-0069 §4): one person''s Telegram session, locked by their passphrase in the browser and sealed again '
  'by the server with MY_CLOUD_SEAL_KEY. Owner only; nobody at Xomoni can open it.';
comment on column public.my_cloud_sessions.user_id is
  'The owner: always the caller (auth.uid()), never set by a client. Deleted with the account.';
comment on column public.my_cloud_sessions.sealed is
  'base64 of the server''s AES-256-GCM output (IV, ciphertext, tag) around the browser''s envelope. At most 16384 characters.';
comment on column public.my_cloud_sessions.key_version is
  'Which MY_CLOUD_SEAL_KEY version sealed it, so the key can be rotated while older rows still open.';
comment on column public.my_cloud_sessions.created_at is 'When the person first saved a session.';
comment on column public.my_cloud_sessions.updated_at is 'When the row was last replaced (a new sign-in or passphrase).';

-- The times are the database's: an update keeps `created_at` and moves `updated_at` to now.
create function public.my_cloud_sessions_touch() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.my_cloud_sessions_touch() from public, anon, authenticated;

create trigger my_cloud_sessions_touch before update on public.my_cloud_sessions
  for each row execute function public.my_cloud_sessions_touch();

alter table public.my_cloud_sessions enable row level security;

create policy "People read their own My Cloud session" on public.my_cloud_sessions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "People save their own My Cloud session" on public.my_cloud_sessions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "People replace their own My Cloud session" on public.my_cloud_sessions
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "People remove their own My Cloud session" on public.my_cloud_sessions
  for delete to authenticated using (user_id = (select auth.uid()));
-- As for the account's other data (ADR-0036): with an authenticator app, only at aal2.
create policy "Accounts with an authenticator app need aal2" on public.my_cloud_sessions
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

-- Grants by name (#149): reading and removing the row; writing only the sealed value and its key version, so nobody
-- sets an owner or a time. An upsert names only these two columns (`user_id` comes from its default).
grant select, delete on public.my_cloud_sessions to authenticated;
grant insert (sealed, key_version), update (sealed, key_version) on public.my_cloud_sessions to authenticated;
grant all on public.my_cloud_sessions to service_role;

-- ── Unlocks, for the limit ──────────────────────────────────────────────────────────────────────────
create table public.my_cloud_unlocks (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);

create index my_cloud_unlocks_user_at on public.my_cloud_unlocks (user_id, at);

comment on table public.my_cloud_unlocks is
  'My Cloud (ADR-0069 §4): when each person''s sealed session was opened, kept one hour, for the limit of 10 unlocks '
  'an hour. No client reads or writes it; only my_cloud_take_unlock() does.';
comment on column public.my_cloud_unlocks.user_id is 'Whose session was opened. Deleted with the account.';
comment on column public.my_cloud_unlocks.at is 'When it was opened.';

-- Row Level Security with no policy and no grant to clients: only the function below reads or writes it.
alter table public.my_cloud_unlocks enable row level security;
grant all on public.my_cloud_unlocks to service_role;

-- Counts one unlock for the caller now and returns true when fewer than 10 (UNLOCKS_PER_HOUR in
-- apps/web/src/modules/my-cloud/domain/limits.ts) were counted in the past hour; false otherwise, and then nothing is
-- counted. The caller's unlocks older than an hour are deleted first. One transaction-scoped advisory lock per person
-- makes it atomic: two tabs can't both take the last one.
create function public.my_cloud_take_unlock() returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  recent integer;
begin
  if caller is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  perform public.require_second_factor();
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('my_cloud_take_unlock:' || caller::text, 0));
  delete from public.my_cloud_unlocks u where u.user_id = caller and u.at <= now() - interval '1 hour';
  select count(*)::integer into recent from public.my_cloud_unlocks u where u.user_id = caller;
  if recent >= 10 then
    return false;
  end if;
  insert into public.my_cloud_unlocks (user_id) values (caller);
  return true;
end;
$$;

comment on function public.my_cloud_take_unlock() is
  'My Cloud (ADR-0069 §4): counts one unlock of the caller''s sealed session and returns whether it is within 10 an '
  'hour. Atomic per person. Signed-in callers only, at aal2 with an authenticator app.';

revoke execute on function public.my_cloud_take_unlock() from public, anon;
grant execute on function public.my_cloud_take_unlock() to authenticated;

-- ── The person's own data: delete, now with My Cloud ───────────────────────────────────────────────
-- As 20261212140000_brand_rater_rounds.sql's, and the person's My Cloud session and unlocks (ADR-0069 §5).
create or replace function public.brand_delete_my_data() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  delete from public.brand_rater_invites i where i.user_id = caller;
  delete from public.brand_rater_rounds r where r.user_id = caller;
  delete from public.brand_test_sessions s where s.user_id = caller;
  delete from public.brand_books b where b.user_id = caller;
  delete from public.brand_interview_turns t where t.user_id = caller;
  delete from public.brand_analyses a where a.user_id = caller;
  delete from public.brand_coach_messages m where m.user_id = caller;
  delete from public.brand_events e where e.user_id = caller;
  delete from public.brand_ai_usage u where u.user_id = caller;
  delete from public.brand_consents c where c.user_id = caller;
  delete from public.brand_profiles p where p.user_id = caller;
  delete from public.my_cloud_sessions c where c.user_id = caller;
  delete from public.my_cloud_unlocks u where u.user_id = caller;
end;
$$;
