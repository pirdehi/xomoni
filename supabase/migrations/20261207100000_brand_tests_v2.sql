-- Tests v2 (#616, ADR-0060): `brand_instruments` holds the five tests in contract v2 beside the four tests of the
-- first brand book. A v2 test is a row with `schema_version` 2 and the kind `parts`, its definition in
-- apps/web/src/modules/brand/domain/instrument-v2.ts's shape: `"schema": 2`, its key and version, a title and an
-- intro, its dimensions, and one to twenty parts, each of a known kind, with a key and a level (basic or advanced).
-- The seed tool checks every rule of the contract before it writes (`tooling/brand-seed.mjs`); the database checks
-- the frame here (`brand_valid_instrument_v2`), so a row that skipped the tool can't be a test of no known shape.
--
-- Additive: every row there is stays valid as `schema_version` 1 with its checks unchanged. The four tests keep
-- working until the five are switched on (#617): `brand_active_instruments`, `brand_instrument` and
-- `brand_start_test` read only `schema_version` 1, so a v2 test seeded active is never listed, shown or started yet.
-- A version people have taken stays frozen, its `schema_version` included.

alter table public.brand_instruments
  add column schema_version smallint not null default 1 check (schema_version in (1, 2));

-- Whether `definition` is a v2 test's frame for the row `key`, `version`: `"schema": 2`, the row's key and version,
-- a title (1 to 200 characters) and an intro (1 to 4,000), `dimensions` a list when there, and one to twenty parts,
-- each an object of a known kind with a key, a level (basic or advanced), its own list of questions, and keys found
-- once among the parts; at least one part is basic. A gated section is for people 18 or over, asks for a
-- confirmation, checks the mood before and after, and holds one to twelve parts of the six simple kinds; a rater form
-- shows nothing until at least 3 raters answered and holds one to twelve likert, choice or written parts.
create function public.brand_valid_instrument_v2(definition jsonb, key text, version integer) returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  part jsonb;
  inner_part jsonb;
  part_keys text[] := array[]::text[];
  inner_keys text[];
  basic boolean := false;
begin
  if jsonb_typeof(definition) <> 'object'
     or definition -> 'schema' is distinct from '2'::jsonb
     or jsonb_typeof(definition -> 'key') is distinct from 'string'
     or definition ->> 'key' is distinct from brand_valid_instrument_v2.key
     or jsonb_typeof(definition -> 'version') is distinct from 'number'
     or definition ->> 'version' is distinct from brand_valid_instrument_v2.version::text
     or jsonb_typeof(definition -> 'title') is distinct from 'string'
     or char_length(definition ->> 'title') not between 1 and 200
     or jsonb_typeof(definition -> 'intro') is distinct from 'string'
     or char_length(definition ->> 'intro') not between 1 and 4000
     or (definition ? 'dimensions' and jsonb_typeof(definition -> 'dimensions') <> 'array')
     or jsonb_typeof(definition -> 'parts') is distinct from 'array'
     or jsonb_array_length(definition -> 'parts') not between 1 and 20 then
    return false;
  end if;

  for part in select p from jsonb_array_elements(definition -> 'parts') p loop
    if jsonb_typeof(part) <> 'object'
       or coalesce(part ->> 'key', '') !~ '^[a-z0-9][a-z0-9_-]{0,39}$'
       or (part ->> 'key') = any (part_keys)
       or coalesce(part ->> 'level', '') not in ('basic', 'advanced')
       or not public.brand_valid_part_v2(part, false) then
      return false;
    end if;
    part_keys := part_keys || (part ->> 'key');
    basic := basic or part ->> 'level' = 'basic';

    if part ->> 'kind' in ('gated', 'rater-form') then
      inner_keys := array[]::text[];
      for inner_part in select p from jsonb_array_elements(part -> 'parts') p loop
        if jsonb_typeof(inner_part) <> 'object'
           or coalesce(inner_part ->> 'key', '') !~ '^[a-z0-9][a-z0-9_-]{0,39}$'
           or (inner_part ->> 'key') = any (inner_keys)
           or (inner_part ? 'level' and inner_part ->> 'level' not in ('basic', 'advanced'))
           or not public.brand_valid_part_v2(inner_part, true)
           or (part ->> 'kind' = 'rater-form' and inner_part ->> 'kind' not in ('likert', 'choice', 'written')) then
          return false;
        end if;
        inner_keys := inner_keys || (inner_part ->> 'key');
      end loop;
    end if;
  end loop;
  return basic;
end;
$$;

-- Whether `part` is one part's frame: a known kind (only the six simple ones when `nested`), with its list of
-- questions (items, blocks or cards) of the contract's sizes, and a gated section's or a rater form's own rules. A
-- field that is missing makes it false, never null.
create function public.brand_valid_part_v2(part jsonb, nested boolean) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(case part ->> 'kind'
    when 'likert' then jsonb_typeof(part -> 'scale') = 'object'
      and jsonb_typeof(part -> 'items') = 'array' and jsonb_array_length(part -> 'items') between 1 and 300
    when 'choice' then jsonb_typeof(part -> 'items') = 'array' and jsonb_array_length(part -> 'items') between 1 and 60
    when 'forced-choice' then jsonb_typeof(part -> 'blocks') = 'array'
      and jsonb_array_length(part -> 'blocks') between 1 and 60
    when 'cards' then jsonb_typeof(part -> 'cards') = 'array' and jsonb_array_length(part -> 'cards') between 2 and 80
      and jsonb_typeof(part -> 'piles') = 'array' and jsonb_array_length(part -> 'piles') between 2 and 5
    when 'sliders' then jsonb_typeof(part -> 'scale') = 'object'
      and jsonb_typeof(part -> 'items') = 'array' and jsonb_array_length(part -> 'items') between 1 and 60
    when 'written' then jsonb_typeof(part -> 'items') = 'array' and jsonb_array_length(part -> 'items') between 1 and 20
    when 'gated' then not nested
      and part -> 'minAge' = '18'::jsonb
      and jsonb_typeof(part #> '{gate,confirm}') = 'array' and jsonb_array_length(part #> '{gate,confirm}') >= 1
      and jsonb_typeof(part #> '{mood,before}') = 'object' and jsonb_typeof(part #> '{mood,after}') = 'object'
      and jsonb_typeof(part -> 'parts') = 'array' and jsonb_array_length(part -> 'parts') between 1 and 12
    when 'rater-form' then not nested
      and jsonb_typeof(part #> '{raters,showAfter}') = 'number' and (part #>> '{raters,showAfter}')::numeric >= 3
      and jsonb_typeof(part -> 'parts') = 'array' and jsonb_array_length(part -> 'parts') between 1 and 12
    else false
  end, false)
$$;

revoke execute on function public.brand_valid_instrument_v2(jsonb, text, integer), public.brand_valid_part_v2(jsonb, boolean)
  from public, anon, authenticated;
-- The table's check calls them with the writer's rights, and the seed and the tests write instruments as service_role.
grant execute on function public.brand_valid_instrument_v2(jsonb, text, integer), public.brand_valid_part_v2(jsonb, boolean)
  to service_role;

-- The first contract's checks, unchanged, for `schema_version` 1; the v2 frame for `schema_version` 2.
alter table public.brand_instruments drop constraint brand_instruments_kind_check;
alter table public.brand_instruments drop constraint brand_instruments_check;
alter table public.brand_instruments add constraint brand_instruments_definition_check check (
  (schema_version = 1
    and kind in ('likert', 'questionnaire')
    and jsonb_typeof(definition) = 'object'
    and definition -> 'key' = to_jsonb(key)
    and definition -> 'version' = to_jsonb(version)
    and definition -> 'kind' = to_jsonb(kind)
    and not definition ? 'schema'
    and jsonb_typeof(definition -> 'items') = 'array'
    and (kind <> 'likert' or (
      jsonb_typeof(definition #> '{scale,min}') = 'number'
      and jsonb_typeof(definition #> '{scale,max}') = 'number'
      and jsonb_typeof(definition -> 'dimensions') = 'array')))
  or (schema_version = 2
    and kind = 'parts'
    and public.brand_valid_instrument_v2(definition, key, version)));

-- A version people have taken is never changed, its contract included.
create or replace function public.brand_instrument_frozen() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.definition is distinct from old.definition or new.kind is distinct from old.kind
      or new.key is distinct from old.key or new.version is distinct from old.version
      or new.schema_version is distinct from old.schema_version)
     and exists (select 1 from public.brand_test_sessions s where s.instrument_id = old.id) then
    raise exception 'People have taken this version of "%"; seed a new version instead of changing it.', old.key
      using errcode = '55000';
  end if;
  return new;
end;
$$;

-- ── The four tests keep working until the five are switched on (#617) ───────────────────────────
-- The active tests of the first contract, in the order a person takes them, without their items.
create or replace function public.brand_active_instruments() returns jsonb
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
    where i.active and i.schema_version = 1), '[]'::jsonb);
end;
$$;

-- The active version of a test of the first contract, as a person taking it sees it; null when there is none.
create or replace function public.brand_instrument(key text) returns jsonb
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
    where i.key = brand_instrument.key and i.active and i.schema_version = 1);
end;
$$;

-- Starts a test of the first contract, or resumes the one in progress of that test (of any version): a test is saved
-- after every answer, and picked up where it stopped. Needs the consent first. Returns the session's id. A v2 test is
-- no such test until #617 switches the five on.
create or replace function public.brand_start_test(key text) returns uuid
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
  select i.* into instrument from public.brand_instruments i
  where i.key = brand_start_test.key and i.active and i.schema_version = 1;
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
