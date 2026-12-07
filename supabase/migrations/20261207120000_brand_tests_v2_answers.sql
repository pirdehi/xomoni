-- Tests v2's pages (#617, ADR-0060): the five tests switched on beside the four. A person lists the active v2 tests,
-- reads one without its scoring key or norms (its references and credit kept), starts it at the basic level, saves
-- every answer as it is given under the contract's keys, finishes a level, and continues to advanced. Payment comes
-- last (founder, 2026-12-07): until the payment task (#620) replaces it, `brand_advanced_access` says `active` to
-- everyone, so every signed-in person may go on to advanced after basic.
--
-- Answers live where the first contract's do, one row per key in `brand_test_answers`, and the same trigger checks
-- them: for a v2 test, against its kind (apps/web/src/modules/brand/domain/answers-v2.ts is the same rule):
--
-- | Answer key | Value |
-- | --- | --- |
-- | a Likert item | a point of the scale, or "unknown" where the part has a can't-say label; with columns, an object of column → point |
-- | a choice item | an array of 1 to pick.max distinct option keys |
-- | a forced-choice block | { most?, least? }: statement keys of the block, never the same one |
-- | a card | the key of its pile; a pile with a maxShare holds at most that share of the cards asked |
-- | a cards part (its ranking) | { order: card keys from the ranked piles, at most the level's count, notes?: card → text } |
-- | a slider | { value: a point of the scale, importance?: 1 to its max } |
-- | a written prompt | { text } (stored with the prompt's `private`), or { skipped: true } when it is skippable |
-- | a gated section (its opt-in) | { optIn: true, adult: true, confirmed: every confirmation's key }, or { optIn: false } |
-- | a gated section's mood checks | a point of the mood's scale; before needs the opt-in, after needs before |
--
-- A question inside a gated section needs its opt-in and its mood check before. A question of the advanced level is
-- refused in a session at basic. The four first tests and their functions are unchanged; their readers never return a
-- v2 session, and their finishing refuses one.

-- ── The level a session is at ───────────────────────────────────────────────────────────────────
-- Basic unless the person continued to advanced: the same session, so nothing answered is asked again.
alter table public.brand_test_sessions
  add column level text not null default 'basic' check (level in ('basic', 'advanced'));

-- ── The paid level's port (#620 replaces its body) ──────────────────────────────────────────────
-- Whether `target` may take the advanced level: `none`, `active` or `expired`. There is no paywall until the payment
-- task (#620) replaces this with its entitlements: every call says `active`. The pgTAP tests replace it inside their
-- transaction to prove the refusal too.
create function public.brand_advanced_access(target uuid) returns text
language sql
stable
set search_path = ''
as $$
  select 'active'::text
$$;

-- ── Reading a v2 definition ─────────────────────────────────────────────────────────────────────
-- The list a simple part asks its questions from: blocks, cards, or items.
create function public.brand_v2_entries(part jsonb) returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(case part ->> 'kind'
    when 'forced-choice' then part -> 'blocks'
    when 'cards' then part -> 'cards'
    else part -> 'items' end, '[]'::jsonb)
$$;

-- Whether something at level `own` is asked at `level`: advanced asks everything, basic only what is basic.
create function public.brand_v2_asked(own text, level text) returns boolean
language sql
immutable
set search_path = ''
as $$
  select level = 'advanced' or own = 'basic'
$$;

-- The keys one simple part asks at `level`, in order (instrument-v2.ts's simpleKeys), its own level its parent's
-- unless it says one: each question's key, and a cards part's own key, its ranking, when it ranks at that level.
create function public.brand_v2_simple_keys(part jsonb, parent_level text, level text) returns text[]
language plpgsql
stable
set search_path = ''
as $$
declare
  own text := coalesce(part ->> 'level', parent_level);
  entry jsonb;
  keys text[] := array[]::text[];
begin
  for entry in select e from jsonb_array_elements(public.brand_v2_entries(part)) e loop
    if public.brand_v2_asked(coalesce(entry ->> 'level', own), level) then
      keys := keys || (entry ->> 'key');
    end if;
  end loop;
  if part ->> 'kind' = 'cards' and part ? 'rank' and cardinality(keys) > 0
     and (level = 'advanced' or part #> '{rank,basic}' is not null) then
    keys := keys || (part ->> 'key');
  end if;
  return keys;
end;
$$;

-- Every key a person answers at `level`, in the order asked (instrument-v2.ts's levelKeys): a gated section's own key,
-- its mood check before, its parts' keys and its mood check after. A rater form is others' (#619).
create function public.brand_v2_level_keys(definition jsonb, level text) returns text[]
language plpgsql
stable
set search_path = ''
as $$
declare
  part jsonb;
  inner_part jsonb;
  keys text[] := array[]::text[];
begin
  for part in select p from jsonb_array_elements(definition -> 'parts') p loop
    continue when part ->> 'kind' = 'rater-form' or not public.brand_v2_asked(part ->> 'level', level);
    if part ->> 'kind' = 'gated' then
      keys := keys || (part ->> 'key') || (part #>> '{mood,before,key}');
      for inner_part in select p from jsonb_array_elements(part -> 'parts') p loop
        keys := keys || public.brand_v2_simple_keys(inner_part, part ->> 'level', level);
      end loop;
      keys := keys || (part #>> '{mood,after,key}');
    else
      keys := keys || public.brand_v2_simple_keys(part, part ->> 'level', level);
    end if;
  end loop;
  return keys;
end;
$$;

-- Where an answer key is in a v2 test: `{ role, part, entry?, gated?, level }`, the role one of `item` (a question
-- of a simple part: an item, a block or a card), `rank` (a cards part's ranking), `gate` (a gated section's opt-in),
-- `mood-before` and `mood-after`; `part` the simple part (or the gated section for its own keys), `gated` the section
-- around it, and `level` the part's own level. Null when the test has no such key outside its rater forms.
create function public.brand_v2_locate(definition jsonb, answer_key text) returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  part jsonb;
  inner_part jsonb;
  entry jsonb;
  candidates jsonb[];
  candidate jsonb;
begin
  for part in select p from jsonb_array_elements(definition -> 'parts') p loop
    continue when part ->> 'kind' = 'rater-form';
    if part ->> 'kind' = 'gated' then
      if part ->> 'key' = answer_key then
        return jsonb_build_object('role', 'gate', 'part', part, 'level', part ->> 'level');
      elsif part #>> '{mood,before,key}' = answer_key then
        return jsonb_build_object('role', 'mood-before', 'part', part, 'level', part ->> 'level');
      elsif part #>> '{mood,after,key}' = answer_key then
        return jsonb_build_object('role', 'mood-after', 'part', part, 'level', part ->> 'level');
      end if;
      candidates := array(select jsonb_build_object('part', p, 'gated', part,
                            'level', coalesce(p ->> 'level', part ->> 'level'))
                          from jsonb_array_elements(part -> 'parts') p);
    else
      candidates := array[jsonb_build_object('part', part, 'level', part ->> 'level')];
    end if;
    foreach candidate in array candidates loop
      inner_part := candidate -> 'part';
      if inner_part ->> 'kind' = 'cards' and inner_part ? 'rank' and inner_part ->> 'key' = answer_key then
        return candidate || jsonb_build_object('role', 'rank');
      end if;
      select e into entry from jsonb_array_elements(public.brand_v2_entries(inner_part)) e
      where e ->> 'key' = answer_key limit 1;
      if entry is not null then
        return candidate || jsonb_build_object('role', 'item', 'entry', entry);
      end if;
    end loop;
  end loop;
  return null;
end;
$$;

-- Whether `value` is a whole point of `scale`, or "unknown" when `unknown_allowed`.
create function public.brand_v2_on_scale(value jsonb, scale jsonb, unknown_allowed boolean default false) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    (jsonb_typeof(value) = 'number'
      and (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric)
      and (value #>> '{}')::numeric between (scale ->> 'min')::numeric and (scale ->> 'max')::numeric)
    or (unknown_allowed and value = '"unknown"'::jsonb), false)
$$;

-- The keys of a JSON object, or null when `value` isn't one.
create function public.brand_v2_object_keys(value jsonb) returns text[]
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(value) = 'object'
    then coalesce((select array_agg(k order by k) from jsonb_object_keys(value) k), array[]::text[]) end
$$;

-- How many cards a cards part ranks at `level`.
create function public.brand_v2_rank_count(part jsonb, level text) returns integer
language sql
immutable
set search_path = ''
as $$
  select case when level = 'advanced' then (part #>> '{rank,advanced}')::integer
    else coalesce((part #>> '{rank,basic}')::integer, 0) end
$$;

-- ── The answer's check ──────────────────────────────────────────────────────────────────────────
-- Raises the problem `hint` (answers-v2.ts's code) for an answer that doesn't fit.
create function public.brand_v2_refuse(hint text) returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  raise exception 'This answer doesn''t fit its question (%).', hint using errcode = '22023', hint = hint;
end;
$$;

-- An answer to a question of a simple part (`located` from brand_v2_locate), checked against its kind, at the
-- session's `level`, with the session's other answers (`answers`, by key) for the cards' piles. Returns the value
-- to store: a written answer is stored with its prompt's `private`.
create function public.brand_v2_checked_item(located jsonb, value jsonb, answers jsonb, level text, answer_key text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_variable
declare
  part jsonb := located -> 'part';
  entry jsonb := located -> 'entry';
  own text := located ->> 'level';
  options jsonb;
  option_keys text[];
  keys text[];
  pile jsonb;
  asked integer;
  in_pile integer;
  text_value text;
begin
  case part ->> 'kind'
    when 'likert' then
      if part ? 'columns' then
        keys := public.brand_v2_object_keys(value);
        if keys is null or cardinality(keys) = 0
           or not keys <@ array(select c ->> 'key' from jsonb_array_elements(part -> 'columns') c) then
          perform public.brand_v2_refuse('bad_shape');
        end if;
        if exists (select 1 from jsonb_each(value) c
                   where not public.brand_v2_on_scale(c.value, part -> 'scale', part ? 'unknownLabel')) then
          perform public.brand_v2_refuse('not_on_scale');
        end if;
      elsif not public.brand_v2_on_scale(value, part -> 'scale', part ? 'unknownLabel') then
        perform public.brand_v2_refuse('not_on_scale');
      end if;
      return value;

    when 'choice' then
      options := coalesce(entry -> 'options', part -> 'options', '[]'::jsonb);
      option_keys := array(select o ->> 'key' from jsonb_array_elements(options) o);
      if jsonb_typeof(value) <> 'array' then
        perform public.brand_v2_refuse('not_an_option');
      end if;
      if jsonb_array_length(value) = 0 then
        perform public.brand_v2_refuse('no_option');
      end if;
      if exists (select 1 from jsonb_array_elements(value) o
                 where jsonb_typeof(o) <> 'string' or not ((o #>> '{}') = any (option_keys))) then
        perform public.brand_v2_refuse('not_an_option');
      end if;
      if (select count(distinct o) from jsonb_array_elements(value) o) <> jsonb_array_length(value) then
        perform public.brand_v2_refuse('repeated_option');
      end if;
      if jsonb_array_length(value) > coalesce((entry #>> '{pick,max}')::integer, 1) then
        perform public.brand_v2_refuse('too_many_options');
      end if;
      return value;

    when 'forced-choice' then
      keys := public.brand_v2_object_keys(value);
      if keys is null or cardinality(keys) = 0 or not keys <@ array['least', 'most'] then
        perform public.brand_v2_refuse('bad_shape');
      end if;
      option_keys := array(select s ->> 'key' from jsonb_array_elements(entry -> 'statements') s);
      if exists (select 1 from jsonb_each(value) c
                 where jsonb_typeof(c.value) <> 'string' or not ((c.value #>> '{}') = any (option_keys))) then
        perform public.brand_v2_refuse('not_an_option');
      end if;
      if value ? 'most' and value ? 'least' and value -> 'most' = value -> 'least' then
        perform public.brand_v2_refuse('same_most_least');
      end if;
      return value;

    when 'cards' then
      if located ->> 'role' = 'rank' then
        return public.brand_v2_checked_rank(part, own, value, answers, level);
      end if;
      if jsonb_typeof(value) <> 'string' then
        perform public.brand_v2_refuse('not_an_option');
      end if;
      select p into pile from jsonb_array_elements(part -> 'piles') p where p ->> 'key' = value #>> '{}';
      if pile is null then
        perform public.brand_v2_refuse('not_an_option');
      end if;
      if pile ? 'maxShare' then
        asked := (select count(*) from jsonb_array_elements(part -> 'cards') c
                  where public.brand_v2_asked(coalesce(c ->> 'level', own), level));
        in_pile := (select count(*) from jsonb_array_elements(part -> 'cards') c
                    where c ->> 'key' <> answer_key and answers -> (c ->> 'key') = value);
        if in_pile + 1 > greatest(1, floor((pile ->> 'maxShare')::numeric * asked)) then
          perform public.brand_v2_refuse('pile_full');
        end if;
      end if;
      return value;

    when 'sliders' then
      keys := public.brand_v2_object_keys(value);
      if keys is null or not (value ? 'value')
         or not keys <@ (case when part ? 'importance' then array['importance', 'value'] else array['value'] end) then
        perform public.brand_v2_refuse('bad_shape');
      end if;
      if not public.brand_v2_on_scale(value -> 'value', part -> 'scale') then
        perform public.brand_v2_refuse('not_on_scale');
      end if;
      if value ? 'importance' and not public.brand_v2_on_scale(value -> 'importance',
           jsonb_build_object('min', 1, 'max', part #> '{importance,max}')) then
        perform public.brand_v2_refuse('not_on_scale');
      end if;
      return value;

    when 'written' then
      keys := public.brand_v2_object_keys(value);
      if keys = array['skipped'] then
        if value -> 'skipped' <> 'true'::jsonb then
          perform public.brand_v2_refuse('bad_shape');
        end if;
        if not coalesce((entry ->> 'skippable')::boolean, true) then
          perform public.brand_v2_refuse('not_skippable');
        end if;
        return '{"skipped": true}'::jsonb;
      end if;
      if keys is null or not (value ? 'text') or not keys <@ array['private', 'text'] then
        perform public.brand_v2_refuse('bad_shape');
      end if;
      if jsonb_typeof(value -> 'text') <> 'string' then
        perform public.brand_v2_refuse('not_text');
      end if;
      text_value := value ->> 'text';
      if text_value !~ '\S' then
        perform public.brand_v2_refuse('blank');
      end if;
      if char_length(text_value) > coalesce((entry ->> 'maxLength')::integer, 2000) then
        perform public.brand_v2_refuse('too_long');
      end if;
      -- Private as the prompt says, whatever the page sent (#621, #622 decide sharing).
      return jsonb_build_object('text', text_value, 'private', coalesce((entry ->> 'private')::boolean, true));

    else
      perform public.brand_v2_refuse('unknown_item');
  end case;
  return value;
end;
$$;

-- A cards part's ranking: `{ order, notes? }`, each ranked card one of the part's cards asked at `level`, sorted into
-- one of the ranked piles, each once, at most the level's count; notes only where the part has them at this level,
-- for ranked cards, each 1 to the note's maxLength characters.
create function public.brand_v2_checked_rank(part jsonb, own text, value jsonb, answers jsonb, level text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_variable
declare
  keys text[] := public.brand_v2_object_keys(value);
  card_keys text[];
  notes_allowed boolean := part ? 'note'
    and public.brand_v2_asked(coalesce(part #>> '{note,level}', own), level);
begin
  if keys is null or not (value ? 'order') or not keys <@ array['notes', 'order']
     or jsonb_typeof(value -> 'order') <> 'array'
     or (value ? 'notes' and (not notes_allowed or jsonb_typeof(value -> 'notes') <> 'object')) then
    perform public.brand_v2_refuse('bad_shape');
  end if;
  if jsonb_array_length(value -> 'order') = 0 then
    perform public.brand_v2_refuse('no_option');
  end if;
  card_keys := array(select c ->> 'key' from jsonb_array_elements(part -> 'cards') c
                     where public.brand_v2_asked(coalesce(c ->> 'level', own), level));
  if exists (select 1 from jsonb_array_elements(value -> 'order') o
             where jsonb_typeof(o) <> 'string' or not ((o #>> '{}') = any (card_keys))) then
    perform public.brand_v2_refuse('not_an_option');
  end if;
  if (select count(distinct o) from jsonb_array_elements(value -> 'order') o) <> jsonb_array_length(value -> 'order') then
    perform public.brand_v2_refuse('repeated_option');
  end if;
  if exists (select 1 from jsonb_array_elements(value -> 'order') o
             where not ((answers ->> (o #>> '{}')) = any (array(select jsonb_array_elements_text(part #> '{rank,from}'))))
                or answers ->> (o #>> '{}') is null) then
    perform public.brand_v2_refuse('not_ranked_pile');
  end if;
  if jsonb_array_length(value -> 'order') > public.brand_v2_rank_count(part, level) then
    perform public.brand_v2_refuse('too_many_ranked');
  end if;
  if value ? 'notes' then
    if exists (select 1 from jsonb_each(value -> 'notes') n where not ((value -> 'order') ? n.key)) then
      perform public.brand_v2_refuse('not_an_option');
    end if;
    if exists (select 1 from jsonb_each(value -> 'notes') n where jsonb_typeof(n.value) <> 'string') then
      perform public.brand_v2_refuse('not_text');
    end if;
    if exists (select 1 from jsonb_each_text(value -> 'notes') n where n.value !~ '\S') then
      perform public.brand_v2_refuse('blank');
    end if;
    if exists (select 1 from jsonb_each_text(value -> 'notes') n
               where char_length(n.value) > (part #>> '{note,maxLength}')::integer) then
      perform public.brand_v2_refuse('too_long');
    end if;
  end if;
  return value;
end;
$$;

-- Whether a gated section is open in a session: its opt-in given, and, for what comes after it, its mood check before.
create function public.brand_v2_gate_open(gated jsonb, answers jsonb, need_mood boolean) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(answers #> array[gated ->> 'key', 'optIn'] = 'true'::jsonb, false)
    and (not need_mood or answers ? (gated #>> '{mood,before,key}'))
$$;

-- The value to store for `answer_key` in a v2 session at `level`, with its other answers `answers`; refused with its
-- problem otherwise.
create function public.brand_v2_checked_answer(definition jsonb, level text, answers jsonb, answer_key text, value jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_variable
declare
  located jsonb;
  gated jsonb;
  confirm_keys text[];
  keys text[];
begin
  if not (answer_key = any (public.brand_v2_level_keys(definition, level))) then
    perform public.brand_v2_refuse(case when answer_key = any (public.brand_v2_level_keys(definition, 'advanced'))
      then 'not_this_level' else 'unknown_item' end);
  end if;
  located := public.brand_v2_locate(definition, answer_key);
  if located is null then
    perform public.brand_v2_refuse('unknown_item');
  end if;
  gated := coalesce(located -> 'gated', case when located ->> 'role' in ('gate', 'mood-before', 'mood-after')
    then located -> 'part' end);

  case located ->> 'role'
    when 'gate' then
      keys := public.brand_v2_object_keys(value);
      if keys is null or not (value ? 'optIn') or jsonb_typeof(value -> 'optIn') <> 'boolean'
         or not keys <@ array['adult', 'confirmed', 'optIn'] then
        perform public.brand_v2_refuse('bad_shape');
      end if;
      if value -> 'optIn' = 'false'::jsonb then
        -- Leaving the section: only once nothing is answered inside it, so nothing written there stays behind.
        if exists (select 1 from unnest(public.brand_v2_level_keys(jsonb_build_object('parts', jsonb_build_array(gated)),
                     'advanced')) k where k <> answer_key and answers ? k) then
          perform public.brand_v2_refuse('gate_has_answers');
        end if;
        return '{"optIn": false}'::jsonb;
      end if;
      confirm_keys := array(select c ->> 'key' from jsonb_array_elements(gated #> '{gate,confirm}') c order by 1);
      if value -> 'adult' is distinct from 'true'::jsonb or jsonb_typeof(value -> 'confirmed') is distinct from 'array'
         or exists (select 1 from jsonb_array_elements(value -> 'confirmed') c where jsonb_typeof(c) <> 'string')
         or array(select distinct c from jsonb_array_elements_text(value -> 'confirmed') c order by 1) <> confirm_keys
         or jsonb_array_length(value -> 'confirmed') <> cardinality(confirm_keys) then
        perform public.brand_v2_refuse('gate_unconfirmed');
      end if;
      return jsonb_build_object('optIn', true, 'adult', true, 'confirmed', to_jsonb(confirm_keys));

    when 'mood-before', 'mood-after' then
      if not public.brand_v2_gate_open(gated, answers, located ->> 'role' = 'mood-after') then
        perform public.brand_v2_refuse('gate_closed');
      end if;
      if not public.brand_v2_on_scale(value, gated #> '{mood,scale}') then
        perform public.brand_v2_refuse('not_on_scale');
      end if;
      return value;

    else
      if gated is not null and not public.brand_v2_gate_open(gated, answers, true) then
        perform public.brand_v2_refuse('gate_closed');
      end if;
      return public.brand_v2_checked_item(located, value, answers, level, answer_key);
  end case;
end;
$$;

-- Whether the answer under `answer_key` counts as given at `level` (answers-v2.ts's isDone): a Likert item's every
-- column, a choice's least pick (an optional choice may stay empty), a block's most and least, a slider's value and,
-- where asked, its importance, a ranking of as many cards as the level ranks and the ranked piles hold; everything
-- inside a gated section once the person left it.
create function public.brand_v2_done(definition jsonb, level text, answers jsonb, answer_key text) returns boolean
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_variable
declare
  located jsonb := public.brand_v2_locate(definition, answer_key);
  value jsonb := answers -> answer_key;
  part jsonb := located -> 'part';
  gated jsonb;
  in_piles integer;
begin
  if located is null then
    return false;
  end if;
  gated := coalesce(located -> 'gated', case when located ->> 'role' in ('mood-before', 'mood-after') then part end);
  if gated is not null and answers #> array[gated ->> 'key', 'optIn'] = 'false'::jsonb then
    return true;
  end if;
  if located ->> 'role' = 'rank' then
    in_piles := (select count(*) from jsonb_array_elements(part -> 'cards') c
                 where public.brand_v2_asked(coalesce(c ->> 'level', located ->> 'level'), level)
                   and (answers ->> (c ->> 'key')) = any (array(select jsonb_array_elements_text(part #> '{rank,from}'))));
    return least(public.brand_v2_rank_count(part, level), in_piles) = 0
      or coalesce(jsonb_array_length(value -> 'order'), 0) >= least(public.brand_v2_rank_count(part, level), in_piles);
  end if;
  if located ->> 'role' = 'item' and part ->> 'kind' = 'choice' then
    return case when value is null then not coalesce((located #>> '{entry,required}')::boolean, true)
      else jsonb_array_length(value) >= coalesce((located #>> '{entry,pick,min}')::integer, 1) end;
  end if;
  if value is null then
    return false;
  end if;
  if located ->> 'role' <> 'item' then
    return true;
  end if;
  return case part ->> 'kind'
    when 'likert' then not (part ? 'columns')
      or not exists (select 1 from jsonb_array_elements(part -> 'columns') c where not (value ? (c ->> 'key')))
    when 'forced-choice' then value ? 'most' and value ? 'least'
    when 'sliders' then value ? 'value' and (not (part ? 'importance') or value ? 'importance')
    else true
  end;
end;
$$;

-- What a person taking a v2 test sees of one simple part (instrument-v2.ts's publicSimple): every word, but not what
-- it scores. Built field by field, so nothing else in a definition is shown.
create function public.brand_public_part_v2(part jsonb, parent_level text) returns jsonb
language sql
immutable
set search_path = ''
as $$
  with h as (select coalesce(part ->> 'level', parent_level) as lvl)
  select jsonb_strip_nulls(jsonb_build_object('key', part -> 'key', 'kind', part -> 'kind', 'level', h.lvl,
      'title', part -> 'title', 'intro', part -> 'intro'))
    || case part ->> 'kind'
      when 'likert' then jsonb_strip_nulls(jsonb_build_object('stem', part -> 'stem', 'columns', part -> 'columns',
          'unknownLabel', part -> 'unknownLabel'))
        || jsonb_build_object('scale', part -> 'scale', 'items', coalesce((
          select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', e -> 'key',
              'level', coalesce(e ->> 'level', h.lvl), 'text', e -> 'text', 'label', e -> 'label')) order by n)
          from jsonb_array_elements(part -> 'items') with ordinality as x (e, n)), '[]'::jsonb))
      when 'choice' then jsonb_strip_nulls(jsonb_build_object('options', (
          select jsonb_agg(jsonb_build_object('key', o -> 'key', 'text', o -> 'text') order by m)
          from jsonb_array_elements(part -> 'options') with ordinality as y (o, m))))
        || jsonb_build_object('items', coalesce((
          select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', e -> 'key',
              'level', coalesce(e ->> 'level', h.lvl), 'text', e -> 'text', 'help', e -> 'help',
              'options', (select jsonb_agg(jsonb_build_object('key', o -> 'key', 'text', o -> 'text') order by m)
                          from jsonb_array_elements(e -> 'options') with ordinality as y (o, m)),
              'pick', coalesce(e -> 'pick', '{"min": 1, "max": 1}'::jsonb),
              'required', coalesce(e -> 'required', 'true'::jsonb))) order by n)
          from jsonb_array_elements(part -> 'items') with ordinality as x (e, n)), '[]'::jsonb))
      when 'forced-choice' then jsonb_build_object('labels', part -> 'labels', 'blocks', coalesce((
          select jsonb_agg(jsonb_build_object('key', e -> 'key', 'level', coalesce(e ->> 'level', h.lvl),
              'statements', (select jsonb_agg(jsonb_build_object('key', s -> 'key', 'text', s -> 'text') order by m)
                             from jsonb_array_elements(e -> 'statements') with ordinality as y (s, m))) order by n)
          from jsonb_array_elements(part -> 'blocks') with ordinality as x (e, n)), '[]'::jsonb))
      when 'cards' then jsonb_build_object(
          'piles', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', p -> 'key', 'label', p -> 'label',
                      'maxShare', p -> 'maxShare')) order by m)
                    from jsonb_array_elements(part -> 'piles') with ordinality as y (p, m)),
          'cards', coalesce((
            select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', e -> 'key',
                'level', coalesce(e ->> 'level', h.lvl), 'name', e -> 'name', 'meaning', e -> 'meaning')) order by n)
            from jsonb_array_elements(part -> 'cards') with ordinality as x (e, n)), '[]'::jsonb))
        || jsonb_strip_nulls(jsonb_build_object(
          'rank', case when part ? 'rank' then jsonb_strip_nulls(jsonb_build_object('from', part #> '{rank,from}',
            'basic', part #> '{rank,basic}', 'advanced', part #> '{rank,advanced}')) end,
          'note', case when part ? 'note' then jsonb_build_object('level',
            coalesce(part #>> '{note,level}', h.lvl), 'prompt', part #> '{note,prompt}',
            'maxLength', part #> '{note,maxLength}') end))
      when 'sliders' then jsonb_strip_nulls(jsonb_build_object('importance', part -> 'importance'))
        || jsonb_build_object('scale', part -> 'scale', 'items', coalesce((
          select jsonb_agg(jsonb_build_object('key', e -> 'key', 'level', coalesce(e ->> 'level', h.lvl),
              'left', jsonb_strip_nulls(jsonb_build_object('label', e #> '{left,label}', 'meaning', e #> '{left,meaning}')),
              'right', jsonb_strip_nulls(jsonb_build_object('label', e #> '{right,label}',
                'meaning', e #> '{right,meaning}'))) order by n)
          from jsonb_array_elements(part -> 'items') with ordinality as x (e, n)), '[]'::jsonb))
      when 'written' then jsonb_build_object('items', coalesce((
          select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', e -> 'key',
              'level', coalesce(e ->> 'level', h.lvl), 'text', e -> 'text', 'help', e -> 'help',
              'lines', coalesce(e -> 'lines', '"many"'::jsonb), 'maxLength', coalesce(e -> 'maxLength', '2000'::jsonb),
              'skippable', coalesce(e -> 'skippable', 'true'::jsonb), 'private', coalesce(e -> 'private', 'true'::jsonb),
              'timerMinutes', e -> 'timerMinutes')) order by n)
          from jsonb_array_elements(part -> 'items') with ordinality as x (e, n)), '[]'::jsonb))
      else '{}'::jsonb
    end
  from h
$$;

-- What a person taking a v2 test sees of it (instrument-v2.ts's publicInstrumentV2): its words, its references and
-- credit, its dimensions' names; never its scoring key or its norms.
create function public.brand_public_instrument_v2(definition jsonb) returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
      'minutes', case when definition ? 'minutes' then jsonb_build_object(
        'basic', definition #> '{minutes,basic}', 'advanced', definition #> '{minutes,advanced}') end,
      'attribution', case when definition ? 'attribution' then jsonb_build_object(
        'text', definition #> '{attribution,text}',
        'urls', coalesce(definition #> '{attribution,urls}', '[]'::jsonb)) end))
    || jsonb_build_object(
      'schema', 2, 'key', definition -> 'key', 'version', definition -> 'version', 'title', definition -> 'title',
      'intro', definition -> 'intro',
      'references', coalesce((
        select jsonb_agg(jsonb_build_object('cite', r -> 'cite', 'url', coalesce(r -> 'url', '""'::jsonb)) order by n)
        from jsonb_array_elements(definition -> 'references') with ordinality as x (r, n)), '[]'::jsonb),
      'domains', coalesce((
        select jsonb_agg(jsonb_build_object('key', d -> 'key', 'name', d -> 'name', 'description', d -> 'description')
          order by n)
        from jsonb_array_elements(definition -> 'domains') with ordinality as x (d, n)), '[]'::jsonb),
      'dimensions', coalesce((
        select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', d -> 'key', 'name', d -> 'name',
            'description', d -> 'description', 'domain', d -> 'domain')) order by n)
        from jsonb_array_elements(definition -> 'dimensions') with ordinality as x (d, n)), '[]'::jsonb),
      'parts', coalesce((
        select jsonb_agg(case p ->> 'kind'
            when 'gated' then jsonb_strip_nulls(jsonb_build_object('intro', p -> 'intro'))
              || jsonb_build_object('key', p -> 'key', 'kind', 'gated', 'level', p -> 'level', 'title', p -> 'title',
                'gate', p -> 'gate', 'minAge', p -> 'minAge', 'mood', p -> 'mood',
                'parts', coalesce((select jsonb_agg(public.brand_public_part_v2(q, p ->> 'level') order by m)
                  from jsonb_array_elements(p -> 'parts') with ordinality as y (q, m)), '[]'::jsonb))
            when 'rater-form' then jsonb_build_object('key', p -> 'key', 'kind', 'rater-form', 'level', p -> 'level',
                'title', p -> 'title', 'intro', p -> 'intro', 'raters', p -> 'raters',
                'parts', coalesce((select jsonb_agg(public.brand_public_part_v2(q, p ->> 'level') order by m)
                  from jsonb_array_elements(p -> 'parts') with ordinality as y (q, m)), '[]'::jsonb))
            else public.brand_public_part_v2(p, p ->> 'level')
          end order by n)
        from jsonb_array_elements(definition -> 'parts') with ordinality as x (p, n)), '[]'::jsonb))
$$;

revoke execute on function public.brand_advanced_access(uuid), public.brand_v2_entries(jsonb),
  public.brand_v2_asked(text, text), public.brand_v2_simple_keys(jsonb, text, text),
  public.brand_v2_level_keys(jsonb, text), public.brand_v2_locate(jsonb, text),
  public.brand_v2_on_scale(jsonb, jsonb, boolean), public.brand_v2_object_keys(jsonb),
  public.brand_v2_rank_count(jsonb, text), public.brand_v2_refuse(text),
  public.brand_v2_checked_item(jsonb, jsonb, jsonb, text, text),
  public.brand_v2_checked_rank(jsonb, text, jsonb, jsonb, text), public.brand_v2_gate_open(jsonb, jsonb, boolean),
  public.brand_v2_checked_answer(jsonb, text, jsonb, text, jsonb), public.brand_v2_done(jsonb, text, jsonb, text),
  public.brand_public_part_v2(jsonb, text), public.brand_public_instrument_v2(jsonb)
  from public, anon, authenticated;

-- ── The answers' trigger, both contracts ────────────────────────────────────────────────────────
-- As before for the first contract; for a v2 test, brand_v2_checked_answer against the session's level and its other
-- answers, and the value it returns is stored.
create or replace function public.brand_check_answer() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_kind text;
  found_schema smallint;
  found_level text;
  definition jsonb;
  item jsonb;
  text_value text;
  scale_min numeric;
  scale_max numeric;
begin
  if tg_op = 'UPDATE' and (new.session_id <> old.session_id or new.item_key <> old.item_key) then
    raise exception 'An answer stays with its test and its question.' using errcode = '22023', hint = 'unknown_item';
  end if;
  select i.kind, i.schema_version, s.level, i.definition into found_kind, found_schema, found_level, definition
  from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
  where s.id = new.session_id and s.status = 'in_progress';
  if found_kind is null then
    raise exception 'This test is finished or doesn''t exist.' using errcode = '22023', hint = 'unknown_item';
  end if;

  if found_schema = 2 then
    new.value := public.brand_v2_checked_answer(definition, found_level, coalesce((
        select jsonb_object_agg(a.item_key, a.value) from public.brand_test_answers a
        where a.session_id = new.session_id and a.item_key <> new.item_key), '{}'::jsonb),
      new.item_key, new.value);
    new.answered_at := now();
    return new;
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

-- ── The first contract's readers never see a v2 session ─────────────────────────────────────────
create or replace function public.brand_test_session(session_id uuid) returns jsonb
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
    where s.id = brand_test_session.session_id and s.user_id = caller and i.schema_version = 1);
end;
$$;

create or replace function public.brand_complete_test(session_id uuid) returns jsonb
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
    and i.schema_version = 1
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

-- ── The five tests, for the person ──────────────────────────────────────────────────────────────
-- The active v2 tests, in the order a person takes them, without their parts: each one's key, version, title, intro,
-- minutes, and how many questions each level asks.
create function public.brand_tests_v2() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.brand_caller();
  return coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'key', i.key, 'version', i.version, 'title', i.definition -> 'title', 'intro', i.definition -> 'intro',
        'minutes', i.definition -> 'minutes',
        'questions', jsonb_build_object(
          'basic', cardinality(public.brand_v2_level_keys(i.definition, 'basic')),
          'advanced', cardinality(public.brand_v2_level_keys(i.definition, 'advanced')))))
      order by array_position(array['personality', 'values-why', 'strengths-career', 'archetype-shadow',
        'brand-perception'], i.key) nulls last, i.key)
    from public.brand_instruments i
    where i.active and i.schema_version = 2), '[]'::jsonb);
end;
$$;

-- One of the five tests as the person sees it, with their latest take of it: the take in progress, else the latest
-- finished one, with its level and answers, and the version it is of; with no take, the active version and no
-- session. Null when there is neither.
create function public.brand_my_test_v2(key text) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  found_session public.brand_test_sessions;
  found_definition jsonb;
begin
  select s.* into found_session
  from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
  where s.user_id = caller and i.key = brand_my_test_v2.key and i.schema_version = 2
  order by (s.status = 'in_progress') desc, s.started_at desc
  limit 1;
  if found_session.id is null then
    return (select jsonb_build_object('instrument', public.brand_public_instrument_v2(i.definition), 'session', null)
            from public.brand_instruments i
            where i.key = brand_my_test_v2.key and i.active and i.schema_version = 2);
  end if;
  select i.definition into found_definition from public.brand_instruments i where i.id = found_session.instrument_id;
  return jsonb_build_object(
    'instrument', public.brand_public_instrument_v2(found_definition),
    'session', jsonb_build_object(
      'id', found_session.id, 'status', found_session.status, 'level', found_session.level,
      'started_at', found_session.started_at, 'completed_at', found_session.completed_at,
      'answers', coalesce((
        select jsonb_object_agg(a.item_key, a.value) from public.brand_test_answers a
        where a.session_id = found_session.id), '{}'::jsonb)));
end;
$$;

-- Starts one of the five tests at the basic level, or returns the take of it in progress. Needs the consent first.
create function public.brand_start_test_v2(key text) returns uuid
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
  where i.key = brand_start_test_v2.key and i.active and i.schema_version = 2;
  if instrument.id is null then
    raise exception 'No such test.' using errcode = 'P0002';
  end if;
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
    'instrument', instrument.key, 'version', instrument.version, 'session_id', found_session, 'level', 'basic'));
  return found_session;
end;
$$;

-- Finishes the level a v2 take is at, once every question of it is answered (brand_v2_done). Scoring is #618's: the
-- result is kept empty until then. Returns the level finished.
create function public.brand_complete_test_v2(session_id uuid) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  found_session public.brand_test_sessions;
  instrument public.brand_instruments;
  answers jsonb;
begin
  select s.* into found_session
  from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
  where s.id = brand_complete_test_v2.session_id and s.user_id = caller and s.status = 'in_progress'
    and i.schema_version = 2
  for update of s;
  if found_session.id is null then
    raise exception 'No such test in progress.' using errcode = 'P0002';
  end if;
  select i.* into instrument from public.brand_instruments i where i.id = found_session.instrument_id;
  answers := coalesce((select jsonb_object_agg(a.item_key, a.value) from public.brand_test_answers a
                       where a.session_id = found_session.id), '{}'::jsonb);
  if exists (select 1 from unnest(public.brand_v2_level_keys(instrument.definition, found_session.level)) k
             where not public.brand_v2_done(instrument.definition, found_session.level, answers, k)) then
    raise exception 'Answer every question first.' using errcode = 'P0001', hint = 'incomplete';
  end if;
  insert into public.brand_test_results (session_id, scores) values (found_session.id, '{}'::jsonb)
  on conflict on constraint brand_test_results_pkey do update set scores = excluded.scores, computed_at = now();
  update public.brand_test_sessions s set status = 'completed', completed_at = now() where s.id = found_session.id;
  perform public.brand_log_event(caller, 'test_completed', jsonb_build_object(
    'instrument', instrument.key, 'version', instrument.version, 'session_id', found_session.id,
    'level', found_session.level));
  return found_session.level;
end;
$$;

-- Continues a finished basic take to the advanced level: the same take, open again, so nothing answered is asked
-- again. Only when brand_advanced_access says `active` (everyone, until #620); the basic result goes, as advanced's
-- replaces it.
create function public.brand_continue_advanced(session_id uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  found_session public.brand_test_sessions;
begin
  select s.* into found_session
  from public.brand_test_sessions s join public.brand_instruments i on i.id = s.instrument_id
  where s.id = brand_continue_advanced.session_id and s.user_id = caller and i.schema_version = 2
  for update of s;
  if found_session.id is null then
    raise exception 'No such test.' using errcode = 'P0002';
  end if;
  if found_session.level = 'advanced' then
    return;
  end if;
  if public.brand_advanced_access(caller) is distinct from 'active' then
    raise exception 'The advanced level isn''t open for this account.' using errcode = 'P0001', hint = 'advanced_locked';
  end if;
  if found_session.status <> 'completed' then
    raise exception 'Finish the basic level first.' using errcode = 'P0001', hint = 'incomplete';
  end if;
  delete from public.brand_test_results r where r.session_id = found_session.id;
  update public.brand_test_sessions s set level = 'advanced', status = 'in_progress', completed_at = null
  where s.id = found_session.id;
  perform public.brand_log_event(caller, 'test_started', jsonb_build_object(
    'session_id', found_session.id, 'level', 'advanced'));
end;
$$;

revoke execute on function public.brand_tests_v2(), public.brand_my_test_v2(text), public.brand_start_test_v2(text),
  public.brand_complete_test_v2(uuid), public.brand_continue_advanced(uuid) from public, anon;
grant execute on function public.brand_tests_v2(), public.brand_my_test_v2(text), public.brand_start_test_v2(text),
  public.brand_complete_test_v2(uuid), public.brand_continue_advanced(uuid) to authenticated;
