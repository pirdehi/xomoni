-- The brand book's data (#539, ADR-0050, ADR-0051, ADR-0052): what a person gives Xomoni to build their brand book
-- (their goal, consent, test answers, interview and coach messages), what Xomoni makes from it (test results, the three
-- analyses, the book and its versions), where they are on the journey (its stage and events), and the
-- brand AI's private content (instruments, knowledge base, prompts), seeded from a private repository with
-- tooling/brand-seed.mjs and never in this one. It is all on Xomoni's server; X content never is (ADR-0004).
--
-- Who writes what (ADR-0050):
--   - A person reads all of their own rows and none of anyone else's. They write directly only what they type: their
--     goal, role and career stage, their answers to a test still in progress (each checked against its item by
--     `brand_check_answer`), their interview and coach messages, and their book's title.
--   - Everything Xomoni makes, every history and every counter is written by a security-definer function that checks
--     the caller, the shape and the limits, and records the event and the stage in the same transaction: starting
--     (with consent), starting and finishing a test (scored here, so the scoring key never leaves the database), the
--     analyses, the AI usage log, the book's section jobs and its versions. Nobody changes or deletes them through the
--     Data API, so the history and the daily AI budget hold.
--   - Instruments, knowledge-base notes and prompts can't be read through the Data API at all:
--     `brand_active_instruments()` and `brand_instrument(key)` show the active tests without their scoring key, and
--     `brand_kb_search` and `brand_prompt` return only what one task needs (ADR-0051).
--   - A person deletes all of their brand data with `brand_delete_my_data()` and downloads it with
--     `brand_export_my_data()`.
--   - The super-admin reads everyone's through `admin_brand_*`, gated as the console's `admin_*` functions are
--     (a super-admin, at aal2 with an authenticator app), and each view is written to `admin_audit` in the same
--     transaction.
-- Every table has Row Level Security, with the two-step rule (ADR-0036) added as a restrictive policy, and grants by
-- name only (#149).

-- ── Lists the website shares (apps/web/src/modules/brand/domain) ─────────────────────────────────
-- The brand book's twenty sections, in order (book.ts).
create function public.brand_book_section_keys() returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['cover', 'at-a-glance', 'story', 'primary-archetype', 'secondary-archetype', 'personality', 'values',
    'strengths', 'identity-prism', 'audience', 'positioning', 'promise-proof', 'pillars', 'voice', 'messages', 'bios',
    'visual', 'channels', 'plan-90', 'guardrails']
$$;

-- The stages of the journey in order (stages.ts): their number is their place in this list, from 0.
create function public.brand_stages() returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['signed_up', 'started', 'testing', 'tested', 'interviewed', 'analysed', 'book_ready', 'book_edited']
$$;

create function public.brand_stage_rank(stage text) returns integer
language sql
immutable
set search_path = ''
as $$
  select array_position(public.brand_stages(), stage) - 1
$$;

-- The stage each event moves a person to, or null for an event that only goes on the timeline (stages.ts).
create function public.brand_event_stage(kind text) returns text
language sql
immutable
set search_path = ''
as $$
  select case kind
    when 'signed_up' then 'signed_up'
    when 'started' then 'started'
    when 'test_started' then 'testing'
    when 'test_completed' then 'testing'
    when 'tests_completed' then 'tested'
    when 'interview_done' then 'interviewed'
    when 'analysed' then 'analysed'
    when 'book_ready' then 'book_ready'
    when 'book_edited' then 'book_edited'
    when 'book_restored' then 'book_edited'
    when 'book_exported' then 'book_edited'
  end
$$;

revoke execute on function public.brand_book_section_keys(), public.brand_stages(), public.brand_stage_rank(text),
  public.brand_event_stage(text) from public, anon, authenticated;

-- ── The brand AI's private content (ADR-0051) ──────────────────────────────────────────────────────
-- Each row is one version, upserted by the seed by its key or slug and version. For an instrument or a prompt, one
-- version per key is active.
create table public.brand_instruments (
  id bigint generated always as identity primary key,
  key text not null check (key ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  version integer not null check (version between 1 and 1000000),
  kind text not null check (kind in ('likert', 'questionnaire')),
  -- The whole definition, its scoring key included, as the seed tool checked it.
  definition jsonb not null check (
    jsonb_typeof(definition) = 'object'
    and definition -> 'key' = to_jsonb(key)
    and definition -> 'version' = to_jsonb(version)
    and definition -> 'kind' = to_jsonb(kind)
    and jsonb_typeof(definition -> 'items') = 'array'
    and (kind <> 'likert' or (
      jsonb_typeof(definition #> '{scale,min}') = 'number'
      and jsonb_typeof(definition #> '{scale,max}') = 'number'
      and jsonb_typeof(definition -> 'dimensions') = 'array'))),
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (key, version)
);

create unique index brand_instruments_one_active on public.brand_instruments (key) where active;

create table public.brand_kb_entries (
  id bigint generated always as identity primary key,
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  title text not null check (char_length(title) between 1 and 200),
  body text not null check (char_length(body) between 1 and 20000),
  tags text[] not null check (cardinality(tags) between 1 and 30 and array_position(tags, null) is null),
  sources jsonb not null check (jsonb_typeof(sources) = 'array'),
  -- What a coach question's full-text search reads: the title weighs more than the body.
  fts tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, title), 'A') || setweight(to_tsvector('english'::regconfig, body), 'B')
  ) stored,
  version integer not null check (version between 1 and 1000000),
  updated_at timestamptz not null default now(),
  unique (slug, version)
);

create index brand_kb_entries_fts on public.brand_kb_entries using gin (fts);
create index brand_kb_entries_tags on public.brand_kb_entries using gin (tags);

create table public.brand_prompts (
  id bigint generated always as identity primary key,
  key text not null check (char_length(key) <= 60 and key ~ '^[a-z0-9]+([.-][a-z0-9]+)*$'),
  version integer not null check (version between 1 and 1000000),
  body text not null check (char_length(body) between 1 and 50000),
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (key, version)
);

create unique index brand_prompts_one_active on public.brand_prompts (key) where active;

create trigger brand_instruments_touch_updated_at before update on public.brand_instruments
  for each row execute function public.touch_updated_at();
create trigger brand_kb_entries_touch_updated_at before update on public.brand_kb_entries
  for each row execute function public.touch_updated_at();
create trigger brand_prompts_touch_updated_at before update on public.brand_prompts
  for each row execute function public.touch_updated_at();

-- A version people have taken is never changed: their results must stay explainable by it. Seed a new version.
create function public.brand_instrument_frozen() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.definition is distinct from old.definition or new.kind is distinct from old.kind
      or new.key is distinct from old.key or new.version is distinct from old.version)
     and exists (select 1 from public.brand_test_sessions s where s.instrument_id = old.id) then
    raise exception 'People have taken this version of "%"; seed a new version instead of changing it.', old.key
      using errcode = '55000';
  end if;
  return new;
end;
$$;

revoke execute on function public.brand_instrument_frozen() from public, anon, authenticated;

-- ── A person's brand ─────────────────────────────────────────────────────────────────────────────
-- One row per person who started: what they want from their brand, and their consent. The stage only moves forward,
-- through brand_log_event; a person without a row is at `signed_up`.
create table public.brand_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  goal text check (char_length(goal) between 1 and 500),
  role text check (char_length(role) between 1 and 200),
  career_stage text check (char_length(career_stage) between 1 and 100),
  -- The list of brand_stages(), written out: a check a person's own update runs can't call a function they can't.
  stage text not null default 'signed_up' check (stage in ('signed_up', 'started', 'testing', 'tested', 'interviewed',
    'analysed', 'book_ready', 'book_edited')),
  consent_at timestamptz,
  consent_version text check (char_length(consent_version) between 1 and 40),
  updated_at timestamptz not null default now(),
  check ((consent_at is null) = (consent_version is null))
);

create trigger brand_profiles_touch_updated_at before update on public.brand_profiles
  for each row execute function public.touch_updated_at();

-- A test taken: one session per take, so a retake keeps the history. At most one in progress per instrument version.
create table public.brand_test_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  instrument_id bigint not null references public.brand_instruments (id),
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  check ((status = 'completed') = (completed_at is not null))
);

create index brand_test_sessions_user on public.brand_test_sessions (user_id, started_at desc);
create index brand_test_sessions_instrument on public.brand_test_sessions (instrument_id);
create unique index brand_test_sessions_one_open on public.brand_test_sessions (user_id, instrument_id)
  where status = 'in_progress';

-- One answer per item, saved after every answer so a test resumes where it stopped.
create table public.brand_test_answers (
  session_id uuid not null references public.brand_test_sessions (id) on delete cascade,
  item_key text not null check (item_key ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  value jsonb not null check (octet_length(value::text) <= 20000),
  answered_at timestamptz not null default now(),
  primary key (session_id, item_key)
);

-- A finished test's scores (scoring.ts's shape): `{ dimensions, primary?, secondary? }`, or `{}` for a questionnaire.
create table public.brand_test_results (
  session_id uuid primary key references public.brand_test_sessions (id) on delete cascade,
  scores jsonb not null check (jsonb_typeof(scores) = 'object'),
  computed_at timestamptz not null default now()
);

create table public.brand_interview_turns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('assistant', 'user')),
  content text not null check (char_length(content) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index brand_interview_turns_user on public.brand_interview_turns (user_id, created_at);

-- Every analysis is kept: a retake adds a new one.
create table public.brand_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('archetype', 'personality', 'professional')),
  inputs jsonb not null check (jsonb_typeof(inputs) = 'object' and octet_length(inputs::text) <= 200000),
  content jsonb not null check (jsonb_typeof(content) in ('object', 'array') and octet_length(content::text) <= 200000),
  model text not null check (char_length(model) between 1 and 100),
  prompt_version integer not null check (prompt_version between 1 and 1000000),
  created_at timestamptz not null default now()
);

create index brand_analyses_user on public.brand_analyses (user_id, kind, created_at desc);

create table public.brand_books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default 'My brand book' check (char_length(title) between 1 and 200),
  -- The version shown: set only by the functions that add a version.
  current_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index brand_books_user on public.brand_books (user_id, created_at desc);

create trigger brand_books_touch_updated_at before update on public.brand_books
  for each row execute function public.touch_updated_at();

-- Every version is kept: generated, edited by the person, or an older one restored as a new one.
create table public.brand_book_versions (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.brand_books (id) on delete cascade,
  sections jsonb not null check (jsonb_typeof(sections) = 'array' and octet_length(sections::text) <= 2000000),
  source text not null check (source in ('generated', 'edited', 'restored')),
  created_at timestamptz not null default now()
);

create index brand_book_versions_book on public.brand_book_versions (book_id, created_at desc);

alter table public.brand_books add constraint brand_books_current_version_id_fkey
  foreign key (current_version_id) references public.brand_book_versions (id) on delete set null;
create index brand_books_current_version on public.brand_books (current_version_id);

-- One job per section of a book being generated, each its own request so none runs long. `section` holds the
-- generated section once done; brand_finish_book puts the twenty together as a version.
create table public.brand_book_sections_jobs (
  book_id uuid not null references public.brand_books (id) on delete cascade,
  section_key text not null check (section_key = any (public.brand_book_section_keys())),
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  attempts integer not null default 0 check (attempts between 0 and 100),
  error text check (char_length(error) between 1 and 1000),
  section jsonb,
  updated_at timestamptz not null default now(),
  primary key (book_id, section_key),
  check ((status = 'done') = (section is not null))
);

create trigger brand_book_sections_jobs_touch_updated_at before update on public.brand_book_sections_jobs
  for each row execute function public.touch_updated_at();

create table public.brand_coach_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('assistant', 'user')),
  content text not null check (char_length(content) between 1 and 8000),
  -- The guardrail's answer: whether the question is about the person's brand. Null where it wasn't asked.
  in_domain boolean,
  created_at timestamptz not null default now()
);

create index brand_coach_messages_user on public.brand_coach_messages (user_id, created_at);

-- The journey's timeline, which the super-admin reads (stages.ts names each kind).
create table public.brand_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('signed_up', 'started', 'test_started', 'test_completed', 'tests_completed',
    'interview_done', 'analysis_saved', 'analysed', 'book_queued', 'book_ready', 'book_edited', 'book_restored',
    'book_exported')),
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object' and octet_length(detail::text) <= 4000),
  created_at timestamptz not null default now()
);

create index brand_events_user on public.brand_events (user_id, created_at desc, id desc);

-- One row per call to the brand AI: what for, which model, how many tokens, how long, whether it worked. Never the
-- prompt or the answer. The website's daily budget counts these.
create table public.brand_ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  model text not null check (char_length(model) between 1 and 100),
  tokens_in integer not null check (tokens_in between 0 and 10000000),
  tokens_out integer not null check (tokens_out between 0 and 10000000),
  ms integer not null check (ms between 0 and 3600000),
  ok boolean not null,
  created_at timestamptz not null default now()
);

create index brand_ai_usage_user on public.brand_ai_usage (user_id, created_at desc);

create trigger brand_instruments_frozen before update on public.brand_instruments
  for each row execute function public.brand_instrument_frozen();

-- ── Row Level Security ───────────────────────────────────────────────────────────────────────────
alter table public.brand_instruments enable row level security;
alter table public.brand_kb_entries enable row level security;
alter table public.brand_prompts enable row level security;
alter table public.brand_profiles enable row level security;
alter table public.brand_test_sessions enable row level security;
alter table public.brand_test_answers enable row level security;
alter table public.brand_test_results enable row level security;
alter table public.brand_interview_turns enable row level security;
alter table public.brand_analyses enable row level security;
alter table public.brand_books enable row level security;
alter table public.brand_book_versions enable row level security;
alter table public.brand_book_sections_jobs enable row level security;
alter table public.brand_coach_messages enable row level security;
alter table public.brand_events enable row level security;
alter table public.brand_ai_usage enable row level security;

-- The instruments, the knowledge base and the prompts have no policy: nobody reads them through the Data API.

create policy "People read their own brand profile" on public.brand_profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy "People change their own goal, role and career stage" on public.brand_profiles
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "People read their own tests" on public.brand_test_sessions
  for select to authenticated using (user_id = (select auth.uid()));

create policy "People read their own answers" on public.brand_test_answers
  for select to authenticated using (exists (
    select 1 from public.brand_test_sessions s
    where s.id = session_id and s.user_id = (select auth.uid())));
create policy "People answer their own tests in progress" on public.brand_test_answers
  for insert to authenticated with check (exists (
    select 1 from public.brand_test_sessions s
    where s.id = session_id and s.user_id = (select auth.uid()) and s.status = 'in_progress'));
create policy "People change answers of their own tests in progress" on public.brand_test_answers
  for update to authenticated
  using (exists (
    select 1 from public.brand_test_sessions s
    where s.id = session_id and s.user_id = (select auth.uid()) and s.status = 'in_progress'))
  with check (exists (
    select 1 from public.brand_test_sessions s
    where s.id = session_id and s.user_id = (select auth.uid()) and s.status = 'in_progress'));
create policy "People clear answers of their own tests in progress" on public.brand_test_answers
  for delete to authenticated using (exists (
    select 1 from public.brand_test_sessions s
    where s.id = session_id and s.user_id = (select auth.uid()) and s.status = 'in_progress'));

create policy "People read their own results" on public.brand_test_results
  for select to authenticated using (exists (
    select 1 from public.brand_test_sessions s
    where s.id = session_id and s.user_id = (select auth.uid())));

create policy "People read their own interview" on public.brand_interview_turns
  for select to authenticated using (user_id = (select auth.uid()));
create policy "People add to their own interview" on public.brand_interview_turns
  for insert to authenticated with check (user_id = (select auth.uid()));

create policy "People read their own analyses" on public.brand_analyses
  for select to authenticated using (user_id = (select auth.uid()));

create policy "People read their own brand books" on public.brand_books
  for select to authenticated using (user_id = (select auth.uid()));
create policy "People start their own brand book" on public.brand_books
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "People rename their own brand book" on public.brand_books
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "People read their own books' versions" on public.brand_book_versions
  for select to authenticated using (exists (
    select 1 from public.brand_books b where b.id = book_id and b.user_id = (select auth.uid())));

create policy "People follow their own books' generation" on public.brand_book_sections_jobs
  for select to authenticated using (exists (
    select 1 from public.brand_books b where b.id = book_id and b.user_id = (select auth.uid())));

create policy "People read their own coach messages" on public.brand_coach_messages
  for select to authenticated using (user_id = (select auth.uid()));
create policy "People add to their own coach messages" on public.brand_coach_messages
  for insert to authenticated with check (user_id = (select auth.uid()));

create policy "People read their own timeline" on public.brand_events
  for select to authenticated using (user_id = (select auth.uid()));

create policy "People read their own AI usage" on public.brand_ai_usage
  for select to authenticated using (user_id = (select auth.uid()));

-- As for the account's other data (ADR-0036): with an authenticator app, only at aal2.
create policy "Accounts with an authenticator app need aal2" on public.brand_profiles
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "Accounts with an authenticator app need aal2" on public.brand_test_sessions
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "Accounts with an authenticator app need aal2" on public.brand_test_answers
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "Accounts with an authenticator app need aal2" on public.brand_test_results
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "Accounts with an authenticator app need aal2" on public.brand_interview_turns
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "Accounts with an authenticator app need aal2" on public.brand_analyses
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "Accounts with an authenticator app need aal2" on public.brand_books
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "Accounts with an authenticator app need aal2" on public.brand_book_versions
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "Accounts with an authenticator app need aal2" on public.brand_book_sections_jobs
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "Accounts with an authenticator app need aal2" on public.brand_coach_messages
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "Accounts with an authenticator app need aal2" on public.brand_events
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "Accounts with an authenticator app need aal2" on public.brand_ai_usage
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

-- ── Grants, by name (#149) ───────────────────────────────────────────────────────────────────────
-- Reading: every table but the private content. Writing: only what a person types, column by column, so nobody sets
-- a stage, a time, an owner or anything Xomoni makes.
grant select on public.brand_profiles, public.brand_test_sessions, public.brand_test_answers,
  public.brand_test_results, public.brand_interview_turns, public.brand_analyses, public.brand_books,
  public.brand_book_versions, public.brand_book_sections_jobs, public.brand_coach_messages, public.brand_events,
  public.brand_ai_usage to authenticated;
grant update (goal, role, career_stage) on public.brand_profiles to authenticated;
-- An upsert through the Data API sets the key columns too; brand_check_answer keeps them as they were.
grant insert (session_id, item_key, value), update (session_id, item_key, value), delete
  on public.brand_test_answers to authenticated;
grant insert (role, content) on public.brand_interview_turns to authenticated;
grant insert (title), update (title) on public.brand_books to authenticated;
grant insert (role, content, in_domain) on public.brand_coach_messages to authenticated;

grant all on public.brand_instruments, public.brand_kb_entries, public.brand_prompts, public.brand_profiles,
  public.brand_test_sessions, public.brand_test_answers, public.brand_test_results, public.brand_interview_turns,
  public.brand_analyses, public.brand_books, public.brand_book_versions, public.brand_book_sections_jobs,
  public.brand_coach_messages, public.brand_events, public.brand_ai_usage to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ── An answer must fit its item (answers.ts) ─────────────────────────────────────────────────────
-- Checked on every insert and update, whoever writes it: an item of the session's instrument; on a Likert test, a
-- whole point of its scale; on a questionnaire, text within the item's maxLength, one or more of its options, or a
-- number. The hint is answers.ts's code for the problem. The answer's time is the database's, and an upsert can't
-- move an answer to another session or item.
create function public.brand_check_answer() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_kind text;
  definition jsonb;
  item jsonb;
  text_value text;
  scale_min numeric;
  scale_max numeric;
begin
  if tg_op = 'UPDATE' and (new.session_id <> old.session_id or new.item_key <> old.item_key) then
    raise exception 'An answer stays with its test and its question.' using errcode = '22023', hint = 'unknown_item';
  end if;
  select i.kind, i.definition into found_kind, definition
  from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
  where s.id = new.session_id and s.status = 'in_progress';
  if found_kind is null then
    raise exception 'This test is finished or doesn''t exist.' using errcode = '22023', hint = 'unknown_item';
  end if;
  select x into item from jsonb_array_elements(definition -> 'items') x where x ->> 'key' = new.item_key;
  if item is null then
    raise exception 'This test has no such question.' using errcode = '22023', hint = 'unknown_item';
  end if;

  if found_kind = 'likert' then
    scale_min := (definition #>> '{scale,min}')::numeric;
    scale_max := (definition #>> '{scale,max}')::numeric;
    if jsonb_typeof(new.value) <> 'number' or (new.value #>> '{}')::numeric not between scale_min and scale_max
       or (new.value #>> '{}')::numeric <> trunc((new.value #>> '{}')::numeric) then
      raise exception 'Choose one point of the scale.' using errcode = '22023', hint = 'not_on_scale';
    end if;
  else
    case item ->> 'type'
      when 'text', 'longtext' then
        if jsonb_typeof(new.value) <> 'string' then
          raise exception 'Write your answer as text.' using errcode = '22023', hint = 'not_text';
        end if;
        text_value := new.value #>> '{}';
        if text_value !~ '\S' then
          raise exception 'Write something here.' using errcode = '22023', hint = 'blank';
        end if;
        if char_length(text_value) > (item ->> 'maxLength')::integer then
          raise exception 'That answer is too long.' using errcode = '22023', hint = 'too_long';
        end if;
      when 'choice' then
        if jsonb_typeof(new.value) <> 'string' or not ((item -> 'options') ? (new.value #>> '{}')) then
          raise exception 'Choose one of the options.' using errcode = '22023', hint = 'not_an_option';
        end if;
      when 'multichoice' then
        if jsonb_typeof(new.value) <> 'array' then
          raise exception 'Choose one of the options.' using errcode = '22023', hint = 'not_an_option';
        end if;
        if jsonb_array_length(new.value) = 0 then
          raise exception 'Choose at least one option.' using errcode = '22023', hint = 'no_option';
        end if;
        if exists (
          select 1 from jsonb_array_elements(new.value) o
          where jsonb_typeof(o) <> 'string' or not ((item -> 'options') ? (o #>> '{}'))) then
          raise exception 'Choose one of the options.' using errcode = '22023', hint = 'not_an_option';
        end if;
        if (select count(distinct o) from jsonb_array_elements(new.value) o) <> jsonb_array_length(new.value) then
          raise exception 'Choose each option once.' using errcode = '22023', hint = 'repeated_option';
        end if;
      else
        if jsonb_typeof(new.value) <> 'number' then
          raise exception 'Enter a number.' using errcode = '22023', hint = 'not_a_number';
        end if;
    end case;
  end if;
  new.answered_at := now();
  return new;
end;
$$;

revoke execute on function public.brand_check_answer() from public, anon, authenticated;

create trigger brand_test_answers_check before insert or update on public.brand_test_answers
  for each row execute function public.brand_check_answer();

-- ── Inside the functions below ───────────────────────────────────────────────────────────────────
-- The signed-in person, once their session meets the two-step rule; refused otherwise.
create function public.brand_caller() returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  perform public.require_second_factor();
  return caller;
end;
$$;

revoke execute on function public.brand_caller() from public, anon, authenticated;

-- Records an event of `target`'s journey and moves their stage to the event's when it is further on: never back.
-- Creates their profile at `signed_up` when they have none. Returns the stage after it.
create function public.brand_log_event(target uuid, kind text, detail jsonb default '{}'::jsonb) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_stage text := public.brand_event_stage(brand_log_event.kind);
  now_stage text;
begin
  insert into public.brand_profiles (user_id) values (brand_log_event.target) on conflict (user_id) do nothing;
  insert into public.brand_events (user_id, kind, detail)
  values (brand_log_event.target, brand_log_event.kind, coalesce(brand_log_event.detail, '{}'::jsonb));
  if next_stage is not null then
    update public.brand_profiles p set stage = next_stage
    where p.user_id = brand_log_event.target
      and public.brand_stage_rank(next_stage) > public.brand_stage_rank(p.stage);
  end if;
  select p.stage into now_stage from public.brand_profiles p where p.user_id = brand_log_event.target;
  return now_stage;
end;
$$;

revoke execute on function public.brand_log_event(uuid, text, jsonb) from public, anon, authenticated;

-- What a person taking a test sees of it (instrument.ts's publicInstrument): every item's words, but not which
-- dimension it scores or whether it is reversed. Built field by field, so nothing else in a definition is shown.
create function public.brand_public_instrument(definition jsonb) returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case definition ->> 'kind'
    when 'likert' then jsonb_build_object(
      'key', definition -> 'key', 'version', definition -> 'version', 'kind', 'likert',
      'title', definition -> 'title', 'intro', definition -> 'intro',
      'scale', jsonb_build_object(
        'min', definition #> '{scale,min}', 'max', definition #> '{scale,max}',
        'labels', definition #> '{scale,labels}'),
      'dimensions', coalesce((
        select jsonb_agg(jsonb_build_object('key', d -> 'key', 'name', d -> 'name', 'description', d -> 'description')
          order by n)
        from jsonb_array_elements(definition -> 'dimensions') with ordinality as x (d, n)), '[]'::jsonb),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('key', i -> 'key', 'text', i -> 'text') order by n)
        from jsonb_array_elements(definition -> 'items') with ordinality as x (i, n)), '[]'::jsonb))
    else jsonb_build_object(
      'key', definition -> 'key', 'version', definition -> 'version', 'kind', 'questionnaire',
      'title', definition -> 'title', 'intro', definition -> 'intro',
      'items', coalesce((
        select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'key', i -> 'key', 'text', i -> 'text', 'type', i -> 'type', 'required', i -> 'required',
            'options', i -> 'options', 'maxLength', i -> 'maxLength'))
          order by n)
        from jsonb_array_elements(definition -> 'items') with ordinality as x (i, n)), '[]'::jsonb))
  end
$$;

revoke execute on function public.brand_public_instrument(jsonb) from public, anon, authenticated;

-- Scores a session from its answers, as scoring.ts does: a reverse-keyed answer counts min + max − v; a dimension's
-- score is its mean scaled to 0–100, round(1000 × (S − n·min) / (n × (max − min))) / 10, a half rounding up; the
-- archetypes' primary and secondary are the two highest means, a tie going to the dimension listed first. Means are
-- compared as numerics: two different means of at most 300 items differ far beyond numeric's 16 digits, and equal
-- ones are computed alike. A questionnaire scores `{}`. Only called on a complete session.
create function public.brand_score_session(target_session uuid) returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  instrument_key text;
  found_kind text;
  definition jsonb;
  dimensions jsonb;
  ranked text[];
begin
  select i.key, i.kind, i.definition into instrument_key, found_kind, definition
  from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
  where s.id = brand_score_session.target_session;
  if found_kind is distinct from 'likert' then
    return '{}'::jsonb;
  end if;

  with scale as (
    select (definition #>> '{scale,min}')::integer as lo, (definition #>> '{scale,max}')::integer as hi
  ),
  items as (
    select i ->> 'key' as key, i ->> 'dimension' as dimension, coalesce((i ->> 'reverse')::boolean, false) as reverse
    from jsonb_array_elements(definition -> 'items') i
  ),
  tallies as (
    select it.dimension,
      sum(case when it.reverse then sc.lo + sc.hi - (a.value #>> '{}')::integer
               else (a.value #>> '{}')::integer end) as total,
      count(*) as n
    from items it
    join public.brand_test_answers a on a.session_id = brand_score_session.target_session and a.item_key = it.key
    cross join scale sc
    group by it.dimension
  ),
  scored as (
    select d ->> 'key' as key, place, t.total, t.n,
      round(round((1000.0 * (t.total - t.n * sc.lo)) / (t.n * (sc.hi - sc.lo))) / 10, 1) as score
    from jsonb_array_elements(definition -> 'dimensions') with ordinality as x (d, place)
    join tallies t on t.dimension = d ->> 'key'
    cross join scale sc
  )
  select jsonb_object_agg(s.key, s.score), array_agg(s.key order by s.total::numeric / s.n desc, s.place)
  into dimensions, ranked
  from scored s;

  if instrument_key <> 'archetypes' then
    return jsonb_build_object('dimensions', coalesce(dimensions, '{}'::jsonb));
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'dimensions', coalesce(dimensions, '{}'::jsonb), 'primary', ranked[1], 'secondary', ranked[2]));
end;
$$;

revoke execute on function public.brand_score_session(uuid) from public, anon, authenticated;

-- Whether `section` is one section of the brand book in blocks.ts's shape, within the contract's limits: its key (and
-- `expected`, when given), a title of 1 to 200 characters, at most 40 blocks of the six kinds, each text 1 to 2,000
-- characters and not blank, each list 1 to 30 items, each colour #RRGGBB, and no other field.
create function public.brand_valid_section(section jsonb, expected text default null) returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  block jsonb;
  entry jsonb;
begin
  if jsonb_typeof(section) is distinct from 'object'
     or (select array_agg(k order by k) from jsonb_object_keys(section) k) <> array['blocks', 'key', 'title']
     or not (section ->> 'key' = any (public.brand_book_section_keys()))
     or (expected is not null and section ->> 'key' <> expected)
     or jsonb_typeof(section -> 'title') <> 'string'
     or char_length(section ->> 'title') not between 1 and 200 or section ->> 'title' !~ '\S'
     or jsonb_typeof(section -> 'blocks') <> 'array' or jsonb_array_length(section -> 'blocks') > 40 then
    return false;
  end if;
  for block in select b from jsonb_array_elements(section -> 'blocks') b loop
    if jsonb_typeof(block) <> 'object' then
      return false;
    end if;
    case block ->> 'type'
      when 'heading', 'paragraph' then
        if (select array_agg(k order by k) from jsonb_object_keys(block) k) <> array['text', 'type']
           or not public.brand_valid_text(block -> 'text') then
          return false;
        end if;
      when 'quote' then
        if not ((select array_agg(k order by k) from jsonb_object_keys(block) k) <@ array['by', 'text', 'type'])
           or not public.brand_valid_text(block -> 'text')
           or (block ? 'by' and not public.brand_valid_text(block -> 'by')) then
          return false;
        end if;
      when 'list', 'pairs', 'swatches' then
        if (select array_agg(k order by k) from jsonb_object_keys(block) k) <> array['items', 'type']
           or jsonb_typeof(block -> 'items') <> 'array'
           or jsonb_array_length(block -> 'items') not between 1 and 30 then
          return false;
        end if;
        for entry in select e from jsonb_array_elements(block -> 'items') e loop
          if block ->> 'type' = 'list' then
            if not public.brand_valid_text(entry) then
              return false;
            end if;
          elsif jsonb_typeof(entry) <> 'object' then
            return false;
          elsif block ->> 'type' = 'pairs' then
            if (select array_agg(k order by k) from jsonb_object_keys(entry) k) <> array['label', 'value']
               or not public.brand_valid_text(entry -> 'label') or not public.brand_valid_text(entry -> 'value') then
              return false;
            end if;
          elsif (select array_agg(k order by k) from jsonb_object_keys(entry) k) <> array['hex', 'name']
             or not public.brand_valid_text(entry -> 'name')
             or jsonb_typeof(entry -> 'hex') <> 'string' or entry ->> 'hex' !~ '^#[0-9A-Fa-f]{6}$' then
            return false;
          end if;
        end loop;
      else
        return false;
    end case;
  end loop;
  return true;
end;
$$;

-- A block's text: a JSON string of 1 to 2,000 characters that isn't blank.
create function public.brand_valid_text(value jsonb) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_typeof(value) = 'string' and char_length(value #>> '{}') between 1 and 2000
    and (value #>> '{}') ~ '\S', false)
$$;

-- Whether `sections` is a whole book: the twenty sections, each once, in order, each valid.
create function public.brand_valid_book(sections jsonb) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(sections) = 'array'
    and jsonb_array_length(sections) = cardinality(public.brand_book_section_keys())
    and (select bool_and(public.brand_valid_section(s, (public.brand_book_section_keys())[n]))
         from jsonb_array_elements(sections) with ordinality as x (s, n)), false)
$$;

revoke execute on function public.brand_valid_section(jsonb, text), public.brand_valid_text(jsonb),
  public.brand_valid_book(jsonb) from public, anon, authenticated;

-- The person's own book, or refused as if it didn't exist.
create function public.brand_own_book(caller uuid, book uuid) returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not exists (select 1 from public.brand_books b where b.id = brand_own_book.book and b.user_id = brand_own_book.caller) then
    raise exception 'No such brand book.' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.brand_own_book(uuid, uuid) from public, anon, authenticated;

-- ── Starting ─────────────────────────────────────────────────────────────────────────────────────
-- The start page: the person's goal, role and career stage, and their consent to the version of the consent text
-- they read (which says they are 18 or over, ADR-0052), at the database's time. Moves them to `started`. Returns the
-- stage.
create function public.brand_start(goal text, role text, career_stage text, consent_version text) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  if brand_start.goal is null or brand_start.goal !~ '\S' or char_length(brand_start.goal) > 500 then
    raise exception 'Say what you want from your brand, in at most 500 characters.' using errcode = '22023';
  end if;
  if brand_start.role is null or brand_start.role !~ '\S' or char_length(brand_start.role) > 200 then
    raise exception 'Say what you do, in at most 200 characters.' using errcode = '22023';
  end if;
  if brand_start.career_stage is null or brand_start.career_stage !~ '\S'
     or char_length(brand_start.career_stage) > 100 then
    raise exception 'Say where you are in your career, in at most 100 characters.' using errcode = '22023';
  end if;
  if brand_start.consent_version is null or brand_start.consent_version !~ '^[A-Za-z0-9._-]{1,40}$' then
    raise exception 'Name the version of the consent you agreed to.' using errcode = '22023';
  end if;
  insert into public.brand_profiles as p (user_id, goal, role, career_stage, consent_at, consent_version)
  values (caller, brand_start.goal, brand_start.role, brand_start.career_stage, now(), brand_start.consent_version)
  on conflict (user_id) do update
    set goal = excluded.goal, role = excluded.role, career_stage = excluded.career_stage,
      consent_at = excluded.consent_at, consent_version = excluded.consent_version;
  return public.brand_log_event(caller, 'started', jsonb_build_object('consent_version', brand_start.consent_version));
end;
$$;

-- The events the website reports itself (stages.ts's REPORTED_EVENT_KINDS); every other one is recorded by the
-- function that does its work. Returns the stage.
create function public.brand_record_event(kind text, detail jsonb default '{}'::jsonb) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  if brand_record_event.kind is null
     or brand_record_event.kind not in ('signed_up', 'interview_done', 'book_exported') then
    raise exception 'This event is recorded by the function that does its work.' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(brand_record_event.detail, '{}'::jsonb)) <> 'object'
     or octet_length(brand_record_event.detail::text) > 4000 then
    raise exception 'An event''s detail is a JSON object of at most 4,000 bytes.' using errcode = '22023';
  end if;
  return public.brand_log_event(caller, brand_record_event.kind, brand_record_event.detail);
end;
$$;

-- ── The tests ────────────────────────────────────────────────────────────────────────────────────
-- The active tests, in the order a person takes them, without their items.
create function public.brand_active_instruments() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.brand_caller();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'key', i.key, 'version', i.version, 'kind', i.kind, 'title', i.definition -> 'title',
        'intro', i.definition -> 'intro', 'items', jsonb_array_length(i.definition -> 'items'))
      order by array_position(array['archetypes', 'big-five', 'values', 'professional'], i.key) nulls last, i.key)
    from public.brand_instruments i
    where i.active), '[]'::jsonb);
end;
$$;

-- The active version of a test, as a person taking it sees it; null when there is none.
create function public.brand_instrument(key text) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.brand_caller();
  return (
    select public.brand_public_instrument(i.definition)
    from public.brand_instruments i
    where i.key = brand_instrument.key and i.active);
end;
$$;

-- Starts a test, or resumes the one in progress of that test (of any version): a test is saved after every answer,
-- and picked up where it stopped. Needs the consent first. Returns the session's id.
create function public.brand_start_test(key text) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  instrument public.brand_instruments;
  found_session uuid;
begin
  if not exists (select 1 from public.brand_profiles p where p.user_id = caller and p.consent_at is not null) then
    raise exception 'Agree to how your answers are used first.' using errcode = 'P0001', hint = 'consent_required';
  end if;
  select i.* into instrument from public.brand_instruments i where i.key = brand_start_test.key and i.active;
  if instrument.id is null then
    raise exception 'No such test.' using errcode = 'P0002';
  end if;
  -- One start at a time for each person and test, so two tabs can't open two sessions.
  perform pg_advisory_xact_lock(hashtextextended(caller::text || '/' || instrument.key, 0));
  select s.id into found_session
  from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
  where s.user_id = caller and i.key = instrument.key and s.status = 'in_progress'
  order by s.started_at desc
  limit 1;
  if found_session is not null then
    return found_session;
  end if;
  insert into public.brand_test_sessions (user_id, instrument_id) values (caller, instrument.id)
  returning id into found_session;
  perform public.brand_log_event(caller, 'test_started', jsonb_build_object(
    'instrument', instrument.key, 'version', instrument.version, 'session_id', found_session,
    'retake', exists (
      select 1 from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
      where s.user_id = caller and i.key = instrument.key and s.status = 'completed')));
  return found_session;
end;
$$;

-- One of the person's own tests: its state, the instrument as they see it (the version they took), their answers
-- by item, and the scores once finished. Null when it isn't theirs or doesn't exist.
create function public.brand_test_session(session_id uuid) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  return (
    select jsonb_build_object(
      'id', s.id, 'status', s.status, 'started_at', s.started_at, 'completed_at', s.completed_at,
      'instrument', public.brand_public_instrument(i.definition),
      'answers', coalesce((
        select jsonb_object_agg(a.item_key, a.value) from public.brand_test_answers a where a.session_id = s.id),
        '{}'::jsonb),
      'scores', (select r.scores from public.brand_test_results r where r.session_id = s.id))
    from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
    where s.id = brand_test_session.session_id and s.user_id = caller);
end;
$$;

-- Finishes one of the person's tests once every item is answered (a questionnaire's every required item), scores it
-- here (brand_score_session), and records it: `test_completed`, and `tests_completed` the first time all four tests
-- are done. Returns the scores.
create function public.brand_complete_test(session_id uuid) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  instrument public.brand_instruments;
  scores jsonb;
begin
  select i.* into instrument
  from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
  where s.id = brand_complete_test.session_id and s.user_id = caller and s.status = 'in_progress'
  for update of s;
  if instrument.id is null then
    raise exception 'No such test in progress.' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from jsonb_array_elements(instrument.definition -> 'items') it
    where (instrument.kind = 'likert' or coalesce((it ->> 'required')::boolean, true))
      and not exists (
        select 1 from public.brand_test_answers a
        where a.session_id = brand_complete_test.session_id and a.item_key = it ->> 'key')) then
    raise exception 'Answer every question first.' using errcode = 'P0001', hint = 'incomplete';
  end if;

  scores := public.brand_score_session(brand_complete_test.session_id);
  insert into public.brand_test_results (session_id, scores) values (brand_complete_test.session_id, scores);
  update public.brand_test_sessions s set status = 'completed', completed_at = now()
  where s.id = brand_complete_test.session_id;
  perform public.brand_log_event(caller, 'test_completed', jsonb_build_object(
    'instrument', instrument.key, 'version', instrument.version, 'session_id', brand_complete_test.session_id));
  if (select count(distinct i.key) from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
      where s.user_id = caller and s.status = 'completed'
        and i.key in ('archetypes', 'big-five', 'values', 'professional')) = 4
     and not exists (select 1 from public.brand_events e where e.user_id = caller and e.kind = 'tests_completed') then
    perform public.brand_log_event(caller, 'tests_completed');
  end if;
  return scores;
end;
$$;

-- ── What the brand AI may read (ADR-0051) ────────────────────────────────────────────────────────
-- Knowledge-base notes for one task: the newest version of each note that has any of `tags` (a book section's
-- `section:<key>`) and matches `query` (a coach question, as web-search syntax), best match first, at most
-- `max_entries` of them (1 to 20). Needs a query or tags.
create function public.brand_kb_search(query text default null, tags text[] default null, max_entries integer default 8)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  ts tsquery;
begin
  perform public.brand_caller();
  if coalesce(brand_kb_search.query, '') !~ '\S' and coalesce(cardinality(brand_kb_search.tags), 0) = 0 then
    raise exception 'Search by a question, by tags, or both.' using errcode = '22023';
  end if;
  if char_length(brand_kb_search.query) > 500 or cardinality(brand_kb_search.tags) > 10 then
    raise exception 'At most 500 characters and 10 tags.' using errcode = '22023';
  end if;
  if brand_kb_search.max_entries is null or brand_kb_search.max_entries not between 1 and 20 then
    raise exception 'Ask for 1 to 20 notes.' using errcode = '22023';
  end if;
  if coalesce(brand_kb_search.query, '') ~ '\S' then
    ts := websearch_to_tsquery('english'::regconfig, brand_kb_search.query);
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'slug', n.slug, 'version', n.version, 'title', n.title, 'body', n.body, 'tags', to_jsonb(n.tags),
        'sources', n.sources)
      order by n.rank desc, n.slug)
    from (
      select k.*, case when ts is null then 0 else ts_rank(k.fts, ts) end as rank
      from (
        select distinct on (e.slug) e.*
        from public.brand_kb_entries e
        order by e.slug, e.version desc) k
      where (brand_kb_search.tags is null or cardinality(brand_kb_search.tags) = 0 or k.tags && brand_kb_search.tags)
        and (ts is null or k.fts @@ ts)
      order by rank desc, k.slug
      limit brand_kb_search.max_entries) n), '[]'::jsonb);
end;
$$;

-- The active version of one prompt: its key, version and body; null when there is none.
create function public.brand_prompt(key text) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.brand_caller();
  return (
    select jsonb_build_object('key', p.key, 'version', p.version, 'body', p.body)
    from public.brand_prompts p
    where p.key = brand_prompt.key and p.active);
end;
$$;

-- ── What the brand AI makes ──────────────────────────────────────────────────────────────────────
-- Keeps one analysis (every one is kept: a retake adds another) and records it; the first time the person has all
-- three, they are `analysed`. Returns its id.
create function public.brand_save_analysis(
  kind text, inputs jsonb, content jsonb, model text, prompt_version integer
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  analysis uuid;
begin
  if brand_save_analysis.kind is null or brand_save_analysis.kind not in ('archetype', 'personality', 'professional') then
    raise exception 'An analysis is of the archetype, the personality or the professional.' using errcode = '22023';
  end if;
  insert into public.brand_analyses (user_id, kind, inputs, content, model, prompt_version)
  values (caller, brand_save_analysis.kind, coalesce(brand_save_analysis.inputs, '{}'::jsonb),
    brand_save_analysis.content, brand_save_analysis.model, brand_save_analysis.prompt_version)
  returning id into analysis;
  perform public.brand_log_event(caller, 'analysis_saved',
    jsonb_build_object('kind', brand_save_analysis.kind, 'analysis_id', analysis));
  if (select count(distinct a.kind) from public.brand_analyses a where a.user_id = caller) = 3
     and not exists (select 1 from public.brand_events e where e.user_id = caller and e.kind = 'analysed') then
    perform public.brand_log_event(caller, 'analysed');
  end if;
  return analysis;
end;
$$;

-- Logs one call to the brand AI (never its prompt or answer) and returns how many the person made today, in UTC,
-- this one included: the website's daily budget.
create function public.brand_log_ai_usage(
  purpose text, model text, tokens_in integer, tokens_out integer, ms integer, ok boolean
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  insert into public.brand_ai_usage (user_id, purpose, model, tokens_in, tokens_out, ms, ok)
  values (caller, brand_log_ai_usage.purpose, brand_log_ai_usage.model, brand_log_ai_usage.tokens_in,
    brand_log_ai_usage.tokens_out, brand_log_ai_usage.ms, brand_log_ai_usage.ok);
  return public.brand_ai_calls_today();
end;
$$;

-- How many calls to the brand AI the person made today, in UTC.
create function public.brand_ai_calls_today() returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  return (
    select count(*)::integer from public.brand_ai_usage u
    where u.user_id = caller and u.created_at >= (now() at time zone 'utc')::date::timestamp at time zone 'utc');
end;
$$;

-- ── The brand book ───────────────────────────────────────────────────────────────────────────────
-- Queues the twenty sections of one of the person's books for generation, from the start: a job each, none tried.
create function public.brand_queue_book(book_id uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  perform public.brand_own_book(caller, brand_queue_book.book_id);
  insert into public.brand_book_sections_jobs as j (book_id, section_key)
  select brand_queue_book.book_id, k from unnest(public.brand_book_section_keys()) k
  on conflict on constraint brand_book_sections_jobs_pkey do update
    set status = 'queued', attempts = 0, error = null, section = null;
  perform public.brand_log_event(caller, 'book_queued', jsonb_build_object('book_id', brand_queue_book.book_id));
end;
$$;

-- Moves one section's job: `running` (from queued or failed, or again after a crash) counts an attempt; `done`
-- (from running) keeps the generated section, which must be that section in the blocks' shape; `failed` (from
-- running) keeps why, in at most 1,000 characters.
create function public.brand_update_section_job(
  book_id uuid, section_key text, status text, section jsonb default null, error text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  job public.brand_book_sections_jobs;
begin
  perform public.brand_own_book(caller, brand_update_section_job.book_id);
  select j.* into job from public.brand_book_sections_jobs j
  where j.book_id = brand_update_section_job.book_id and j.section_key = brand_update_section_job.section_key
  for update;
  if job.book_id is null then
    raise exception 'That section isn''t queued.' using errcode = 'P0002';
  end if;
  case brand_update_section_job.status
    when 'running' then
      if job.status = 'done' then
        raise exception 'That section is done; queue the book again to redo it.' using errcode = '22023',
          hint = 'bad_transition';
      end if;
      update public.brand_book_sections_jobs j set status = 'running', attempts = j.attempts + 1, error = null
      where j.book_id = job.book_id and j.section_key = job.section_key;
    when 'done' then
      if job.status <> 'running' then
        raise exception 'Only a running section can be done.' using errcode = '22023', hint = 'bad_transition';
      end if;
      if not public.brand_valid_section(brand_update_section_job.section, job.section_key) then
        raise exception 'That isn''t the section "%" in the blocks'' shape.', job.section_key using errcode = '22023',
          hint = 'invalid_section';
      end if;
      update public.brand_book_sections_jobs j
      set status = 'done', section = brand_update_section_job.section, error = null
      where j.book_id = job.book_id and j.section_key = job.section_key;
    when 'failed' then
      if job.status <> 'running' then
        raise exception 'Only a running section can fail.' using errcode = '22023', hint = 'bad_transition';
      end if;
      if brand_update_section_job.error is null or brand_update_section_job.error !~ '\S'
         or char_length(brand_update_section_job.error) > 1000 then
        raise exception 'Say why, in at most 1,000 characters.' using errcode = '22023';
      end if;
      update public.brand_book_sections_jobs j set status = 'failed', error = brand_update_section_job.error
      where j.book_id = job.book_id and j.section_key = job.section_key;
    else
      raise exception 'A section''s job runs, is done or fails.' using errcode = '22023', hint = 'bad_transition';
  end case;
end;
$$;

-- Puts the twenty done sections together, in order, as the book's new version (`generated`), shows it, and records
-- `book_ready`. Returns the version's id.
create function public.brand_finish_book(book_id uuid) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  sections jsonb;
  new_version uuid;
begin
  perform public.brand_own_book(caller, brand_finish_book.book_id);
  if (select count(*) from public.brand_book_sections_jobs j
      where j.book_id = brand_finish_book.book_id and j.status = 'done')
     <> cardinality(public.brand_book_section_keys()) then
    raise exception 'Some sections aren''t done yet.' using errcode = 'P0001', hint = 'sections_pending';
  end if;
  select jsonb_agg(j.section order by array_position(public.brand_book_section_keys(), j.section_key))
  into sections
  from public.brand_book_sections_jobs j
  where j.book_id = brand_finish_book.book_id;
  insert into public.brand_book_versions (book_id, sections, source)
  values (brand_finish_book.book_id, sections, 'generated')
  returning id into new_version;
  update public.brand_books b set current_version_id = new_version where b.id = brand_finish_book.book_id;
  perform public.brand_log_event(caller, 'book_ready',
    jsonb_build_object('book_id', brand_finish_book.book_id, 'version_id', new_version));
  return new_version;
end;
$$;

-- Saves the person's edit of one of their books as a new version (`edited`), checked whole: the twenty sections in
-- order, each in the blocks' shape. Shows it and records `book_edited`. Returns the version's id.
create function public.brand_save_book_version(book_id uuid, sections jsonb) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  new_version uuid;
begin
  perform public.brand_own_book(caller, brand_save_book_version.book_id);
  if not public.brand_valid_book(brand_save_book_version.sections) then
    raise exception 'A book has its twenty sections, in order, each in the blocks'' shape.' using errcode = '22023',
      hint = 'invalid_book';
  end if;
  insert into public.brand_book_versions (book_id, sections, source)
  values (brand_save_book_version.book_id, brand_save_book_version.sections, 'edited')
  returning id into new_version;
  update public.brand_books b set current_version_id = new_version where b.id = brand_save_book_version.book_id;
  perform public.brand_log_event(caller, 'book_edited',
    jsonb_build_object('book_id', brand_save_book_version.book_id, 'version_id', new_version));
  return new_version;
end;
$$;

-- Restores an older version of one of the person's books as a new version (`restored`), so nothing is lost, and
-- shows it. Records `book_restored`. Returns the new version's id.
create function public.brand_restore_book_version(version_id uuid) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  earlier public.brand_book_versions;
  new_version uuid;
begin
  select v.* into earlier
  from public.brand_book_versions v join public.brand_books b on b.id = v.book_id
  where v.id = brand_restore_book_version.version_id and b.user_id = caller;
  if earlier.id is null then
    raise exception 'No such version.' using errcode = 'P0002';
  end if;
  insert into public.brand_book_versions (book_id, sections, source)
  values (earlier.book_id, earlier.sections, 'restored')
  returning id into new_version;
  update public.brand_books b set current_version_id = new_version where b.id = earlier.book_id;
  perform public.brand_log_event(caller, 'book_restored',
    jsonb_build_object('book_id', earlier.book_id, 'version_id', new_version, 'from', earlier.id));
  return new_version;
end;
$$;

-- ── The person's own data: delete and download ───────────────────────────────────────────────────
-- Deletes every brand row of the person, and nobody else's: profile and stage, tests with answers and results,
-- interview, analyses, books with versions and jobs, coach messages, timeline and AI usage. The account stays.
create function public.brand_delete_my_data() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  delete from public.brand_test_sessions s where s.user_id = caller;
  delete from public.brand_books b where b.user_id = caller;
  delete from public.brand_interview_turns t where t.user_id = caller;
  delete from public.brand_analyses a where a.user_id = caller;
  delete from public.brand_coach_messages m where m.user_id = caller;
  delete from public.brand_events e where e.user_id = caller;
  delete from public.brand_ai_usage u where u.user_id = caller;
  delete from public.brand_profiles p where p.user_id = caller;
end;
$$;

-- Everything the person's brand data holds, as one JSON document, and nobody else's: each test with the words of
-- every question they answered (what they saw, never the scoring key), each analysis, every version of each book,
-- the interview, the coach, the timeline and the AI usage log.
create function public.brand_export_my_data() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  return jsonb_build_object(
    'format', 'xomoni-brand-export',
    'version', 1,
    'exported_at', now(),
    'profile', (
      select jsonb_build_object('goal', p.goal, 'role', p.role, 'career_stage', p.career_stage, 'stage', p.stage,
        'consent_at', p.consent_at, 'consent_version', p.consent_version, 'updated_at', p.updated_at)
      from public.brand_profiles p where p.user_id = caller),
    'tests', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.id, 'instrument', jsonb_build_object('key', i.key, 'version', i.version, 'kind', i.kind,
            'title', i.definition -> 'title'),
          'status', s.status, 'started_at', s.started_at, 'completed_at', s.completed_at,
          'answers', coalesce((
            select jsonb_agg(jsonb_build_object(
                'item_key', a.item_key,
                'text', (select it -> 'text' from jsonb_array_elements(i.definition -> 'items') it
                         where it ->> 'key' = a.item_key),
                'value', a.value, 'answered_at', a.answered_at)
              order by a.answered_at, a.item_key)
            from public.brand_test_answers a where a.session_id = s.id), '[]'::jsonb),
          'result', (select jsonb_build_object('scores', r.scores, 'computed_at', r.computed_at)
                     from public.brand_test_results r where r.session_id = s.id))
        order by s.started_at, s.id)
      from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
      where s.user_id = caller), '[]'::jsonb),
    'interview', coalesce((
      select jsonb_agg(jsonb_build_object('role', t.role, 'content', t.content, 'created_at', t.created_at)
        order by t.created_at, t.id)
      from public.brand_interview_turns t where t.user_id = caller), '[]'::jsonb),
    'analyses', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'inputs', a.inputs, 'content', a.content,
          'model', a.model, 'prompt_version', a.prompt_version, 'created_at', a.created_at)
        order by a.created_at, a.id)
      from public.brand_analyses a where a.user_id = caller), '[]'::jsonb),
    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', b.id, 'title', b.title, 'current_version_id', b.current_version_id, 'created_at', b.created_at,
          'updated_at', b.updated_at,
          'versions', coalesce((
            select jsonb_agg(jsonb_build_object('id', v.id, 'source', v.source, 'created_at', v.created_at,
                'sections', v.sections)
              order by v.created_at, v.id)
            from public.brand_book_versions v where v.book_id = b.id), '[]'::jsonb))
        order by b.created_at, b.id)
      from public.brand_books b where b.user_id = caller), '[]'::jsonb),
    'coach', coalesce((
      select jsonb_agg(jsonb_build_object('role', m.role, 'content', m.content, 'in_domain', m.in_domain,
          'created_at', m.created_at)
        order by m.created_at, m.id)
      from public.brand_coach_messages m where m.user_id = caller), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('kind', e.kind, 'detail', e.detail, 'created_at', e.created_at)
        order by e.created_at, e.id)
      from public.brand_events e where e.user_id = caller), '[]'::jsonb),
    'ai_usage', coalesce((
      select jsonb_agg(jsonb_build_object('purpose', u.purpose, 'model', u.model, 'tokens_in', u.tokens_in,
          'tokens_out', u.tokens_out, 'ms', u.ms, 'ok', u.ok, 'created_at', u.created_at)
        order by u.created_at, u.id)
      from public.brand_ai_usage u where u.user_id = caller), '[]'::jsonb));
end;
$$;

revoke execute on function public.brand_start(text, text, text, text), public.brand_record_event(text, jsonb),
  public.brand_active_instruments(), public.brand_instrument(text), public.brand_start_test(text),
  public.brand_test_session(uuid), public.brand_complete_test(uuid), public.brand_kb_search(text, text[], integer),
  public.brand_prompt(text), public.brand_save_analysis(text, jsonb, jsonb, text, integer),
  public.brand_log_ai_usage(text, text, integer, integer, integer, boolean), public.brand_ai_calls_today(),
  public.brand_queue_book(uuid), public.brand_update_section_job(uuid, text, text, jsonb, text),
  public.brand_finish_book(uuid), public.brand_save_book_version(uuid, jsonb), public.brand_restore_book_version(uuid),
  public.brand_delete_my_data(), public.brand_export_my_data() from public, anon;
grant execute on function public.brand_start(text, text, text, text), public.brand_record_event(text, jsonb),
  public.brand_active_instruments(), public.brand_instrument(text), public.brand_start_test(text),
  public.brand_test_session(uuid), public.brand_complete_test(uuid), public.brand_kb_search(text, text[], integer),
  public.brand_prompt(text), public.brand_save_analysis(text, jsonb, jsonb, text, integer),
  public.brand_log_ai_usage(text, text, integer, integer, integer, boolean), public.brand_ai_calls_today(),
  public.brand_queue_book(uuid), public.brand_update_section_job(uuid, text, text, jsonb, text),
  public.brand_finish_book(uuid), public.brand_save_book_version(uuid, jsonb), public.brand_restore_book_version(uuid),
  public.brand_delete_my_data(), public.brand_export_my_data() to authenticated;

-- ── The super-admin's view (ADR-0050) ────────────────────────────────────────────────────────────
-- Gated as the console's admin_* functions are (#516): a super-admin whose session meets the two-step rule, else
-- 42501. Each view of a person's brand data is written to admin_audit in the same transaction.
alter table public.admin_audit drop constraint admin_audit_action_check;
alter table public.admin_audit add constraint admin_audit_action_check check (action in (
  'ban', 'unban', 'sign_out', 'delete', 'view_brand_users', 'view_brand', 'view_brand_answers', 'view_brand_funnel'));

-- Every account with its stage and its last brand activity (an event, an answer, an interview or coach message, or a
-- change of its profile), most recent first, a page at a time. `search` is a substring of the email, as in
-- admin_users; `stage` keeps one stage (an account that never started is at `signed_up`).
create function public.admin_brand_users(
  search text default null, stage text default null, page_size integer default 25, page_index integer default 0
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  pattern text;
  skip bigint;
  result jsonb;
begin
  if not coalesce(public.is_superadmin() and public.mfa_satisfied(), false) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if admin_brand_users.stage is not null and not (admin_brand_users.stage = any (public.brand_stages())) then
    raise exception 'No such stage.' using errcode = '22023';
  end if;
  if admin_brand_users.page_size is null or admin_brand_users.page_size not between 1 and 100 then
    raise exception 'A page holds 1 to 100 accounts.' using errcode = '22023';
  end if;
  if admin_brand_users.page_index is null or admin_brand_users.page_index < 0 then
    raise exception 'Pages are numbered from 0.' using errcode = '22023';
  end if;
  if coalesce(admin_brand_users.search, '') <> '' then
    pattern := '%' || replace(replace(replace(admin_brand_users.search, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  skip := admin_brand_users.page_size::bigint * admin_brand_users.page_index;

  with accounts as (
    select u.id, u.email, u.created_at, coalesce(p.stage, 'signed_up') as current_stage, p.consent_at,
      greatest(
        p.updated_at,
        (select max(e.created_at) from public.brand_events e where e.user_id = u.id),
        (select max(a.answered_at) from public.brand_test_answers a
           join public.brand_test_sessions s on s.id = a.session_id where s.user_id = u.id),
        (select max(t.created_at) from public.brand_interview_turns t where t.user_id = u.id),
        (select max(m.created_at) from public.brand_coach_messages m where m.user_id = u.id)) as last_activity_at
    from auth.users u
    left join public.brand_profiles p on p.user_id = u.id
    where (pattern is null or u.email ilike pattern)
      and (admin_brand_users.stage is null or coalesce(p.stage, 'signed_up') = admin_brand_users.stage)
  ),
  ranked as (
    select a.*, row_number() over (order by a.last_activity_at desc nulls last, a.created_at desc, a.id) as place
    from accounts a
  )
  select jsonb_build_object(
    'total', (select count(*)::integer from accounts),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', r.id, 'email', r.email, 'created_at', r.created_at, 'stage', r.current_stage,
          'stage_rank', public.brand_stage_rank(r.current_stage), 'consent_at', r.consent_at,
          'last_activity_at', r.last_activity_at,
          'tests_completed', (
            select count(distinct i.key)::integer
            from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
            where s.user_id = r.id and s.status = 'completed'),
          'has_book', exists (
            select 1 from public.brand_books b where b.user_id = r.id and b.current_version_id is not null))
        order by r.place)
      from ranked r
      where r.place > skip and r.place <= skip + admin_brand_users.page_size), '[]'::jsonb))
  into result;

  insert into public.admin_audit (actor, action, detail)
  values ((select auth.uid()), 'view_brand_users', jsonb_strip_nulls(jsonb_build_object(
    'search', nullif(admin_brand_users.search, ''), 'stage', admin_brand_users.stage,
    'page_index', admin_brand_users.page_index)));
  return result;
end;
$$;

-- One person's brand, whole: profile and stage, timeline (newest 500 events), tests with their scores (the answers
-- come on demand, from admin_brand_answers), interview, analyses, coach messages, books with the current version and
-- the list of versions and jobs, and a summary of their AI usage. Null when there is no such account; the view is
-- audited either way.
create function public.admin_brand_user(target uuid) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not coalesce(public.is_superadmin() and public.mfa_satisfied(), false) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'created_at', u.created_at,
    'stage', coalesce(p.stage, 'signed_up'),
    'profile', case when p.user_id is null then null else jsonb_build_object(
      'goal', p.goal, 'role', p.role, 'career_stage', p.career_stage, 'stage', p.stage, 'consent_at', p.consent_at,
      'consent_version', p.consent_version, 'updated_at', p.updated_at) end,
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'detail', e.detail, 'created_at', e.created_at)
        order by e.created_at desc, e.id desc)
      from (select * from public.brand_events e where e.user_id = u.id
            order by e.created_at desc, e.id desc limit 500) e), '[]'::jsonb),
    'tests', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.id,
          'instrument', jsonb_build_object('key', i.key, 'version', i.version, 'kind', i.kind,
            'title', i.definition -> 'title'),
          'status', s.status, 'started_at', s.started_at, 'completed_at', s.completed_at,
          'answers', (select count(*)::integer from public.brand_test_answers a where a.session_id = s.id),
          'scores', r.scores, 'computed_at', r.computed_at)
        order by s.started_at desc, s.id)
      from public.brand_test_sessions s
      join public.brand_instruments i on i.id = s.instrument_id
      left join public.brand_test_results r on r.session_id = s.id
      where s.user_id = u.id), '[]'::jsonb),
    'interview', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'role', t.role, 'content', t.content, 'created_at', t.created_at)
        order by t.created_at, t.id)
      from public.brand_interview_turns t where t.user_id = u.id), '[]'::jsonb),
    'analyses', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'inputs', a.inputs, 'content', a.content,
          'model', a.model, 'prompt_version', a.prompt_version, 'created_at', a.created_at)
        order by a.created_at desc, a.id)
      from public.brand_analyses a where a.user_id = u.id), '[]'::jsonb),
    'coach', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'role', m.role, 'content', m.content, 'in_domain', m.in_domain,
          'created_at', m.created_at)
        order by m.created_at, m.id)
      from public.brand_coach_messages m where m.user_id = u.id), '[]'::jsonb),
    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', b.id, 'title', b.title, 'created_at', b.created_at, 'updated_at', b.updated_at,
          'current', (
            select jsonb_build_object('id', v.id, 'source', v.source, 'created_at', v.created_at, 'sections', v.sections)
            from public.brand_book_versions v where v.id = b.current_version_id),
          'versions', coalesce((
            select jsonb_agg(jsonb_build_object('id', v.id, 'source', v.source, 'created_at', v.created_at)
              order by v.created_at desc, v.id)
            from public.brand_book_versions v where v.book_id = b.id), '[]'::jsonb),
          'jobs', coalesce((
            select jsonb_agg(jsonb_build_object('section_key', j.section_key, 'status', j.status,
                'attempts', j.attempts, 'error', j.error, 'updated_at', j.updated_at)
              order by array_position(public.brand_book_section_keys(), j.section_key))
            from public.brand_book_sections_jobs j where j.book_id = b.id), '[]'::jsonb))
        order by b.created_at desc, b.id)
      from public.brand_books b where b.user_id = u.id), '[]'::jsonb),
    'ai_usage', (
      select jsonb_build_object(
        'calls', count(*)::integer,
        'failed', (count(*) filter (where not x.ok))::integer,
        'today', (count(*) filter (
          where x.created_at >= (now() at time zone 'utc')::date::timestamp at time zone 'utc'))::integer,
        'tokens_in', coalesce(sum(x.tokens_in), 0)::bigint,
        'tokens_out', coalesce(sum(x.tokens_out), 0)::bigint,
        'last_at', max(x.created_at))
      from public.brand_ai_usage x where x.user_id = u.id))
  into result
  from auth.users u
  left join public.brand_profiles p on p.user_id = u.id
  where u.id = admin_brand_user.target;

  insert into public.admin_audit (actor, action, target)
  values ((select auth.uid()), 'view_brand', admin_brand_user.target);
  return result;
end;
$$;

-- One test's answers, on demand: each with the question's words, its dimension and keying, in the instrument's
-- order. Null when there is no such test; the view is audited either way, against the test's owner.
create function public.admin_brand_answers(session_id uuid) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  session_owner uuid;
  result jsonb;
begin
  if not coalesce(public.is_superadmin() and public.mfa_satisfied(), false) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  select s.user_id, jsonb_build_object(
    'session', jsonb_build_object('id', s.id, 'user_id', s.user_id, 'status', s.status, 'started_at', s.started_at,
      'completed_at', s.completed_at),
    'instrument', jsonb_build_object('key', i.key, 'version', i.version, 'kind', i.kind,
      'title', i.definition -> 'title'),
    'answers', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'item_key', a.item_key, 'text', it.item -> 'text', 'dimension', it.item -> 'dimension',
          'reverse', it.item -> 'reverse', 'value', a.value, 'answered_at', a.answered_at))
        order by it.place nulls last, a.item_key)
      from public.brand_test_answers a
      left join lateral (
        select x.item, x.place from jsonb_array_elements(i.definition -> 'items') with ordinality as x (item, place)
        where x.item ->> 'key' = a.item_key) it on true
      where a.session_id = s.id), '[]'::jsonb))
  into session_owner, result
  from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
  where s.id = admin_brand_answers.session_id;

  insert into public.admin_audit (actor, action, target, detail)
  values ((select auth.uid()), 'view_brand_answers', session_owner,
    jsonb_build_object('session_id', admin_brand_answers.session_id));
  return result;
end;
$$;

-- The journey as a funnel: for each stage, how many accounts are at it now and how many reached it (are at it or
-- further on). Every account counts; one that never started is at `signed_up`.
create function public.admin_brand_funnel() returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not coalesce(public.is_superadmin() and public.mfa_satisfied(), false) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  with ranks as (
    select public.brand_stage_rank(coalesce(p.stage, 'signed_up')) as rank
    from auth.users u left join public.brand_profiles p on p.user_id = u.id
  )
  select jsonb_build_object(
    'total', (select count(*)::integer from ranks),
    'stages', (
      select jsonb_agg(jsonb_build_object(
          'stage', s.stage, 'rank', s.n - 1,
          'accounts', (select count(*)::integer from ranks r where r.rank = s.n - 1),
          'reached', (select count(*)::integer from ranks r where r.rank >= s.n - 1))
        order by s.n)
      from unnest(public.brand_stages()) with ordinality as s (stage, n)))
  into result;

  insert into public.admin_audit (actor, action) values ((select auth.uid()), 'view_brand_funnel');
  return result;
end;
$$;

revoke execute on function public.admin_brand_users(text, text, integer, integer), public.admin_brand_user(uuid),
  public.admin_brand_answers(uuid), public.admin_brand_funnel() from public, anon;
grant execute on function public.admin_brand_users(text, text, integer, integer), public.admin_brand_user(uuid),
  public.admin_brand_answers(uuid), public.admin_brand_funnel() to authenticated;
