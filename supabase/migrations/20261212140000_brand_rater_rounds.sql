-- Other people's view: close the round, then the pooled view (#637, ADR-0066). #619's pooled view grew answer by
-- answer, so a person who kept two views and knew who answered in between could isolate one answer (ADR-0061's known
-- limit, "differencing"). Now a person's links belong to a round. While it is open, the person sees how many answered
-- and nothing else; when they close it, every link still waiting ends at once, the round takes no answer again, and
-- only then, with at least three answers, is the round's pooled view shown: once, never changing answer by answer.
-- Making links after that starts a new round, pooled on its own, never with an earlier one (a combined view minus the
-- earlier would isolate the new answers). Additive: one table, a column filled for every link, and functions replaced.
--
--   - `brand_rater_rounds`: one row per round; at most one open per person. Links made with no open round open one.
--   - `brand_rater_close_round()`: the person closes their own open round; there is nothing to name, so nobody closes
--     another account's. Refused with no open round (`no_round`).
--   - The pooled view (`brand_rater_aggregate`, so the person's results, their export and the super-admin's view) reads
--     the latest closed round only; `brand_rater_results` also says which round it read (`none`, `open`, `closed`).
--   - The page's overview is the current round's: the open one, else the latest closed one.
--   - A rater can still withdraw after the round closed (their right, ADR-0061): the view then pools one answer fewer,
--     and under three shows nothing.
--   - The person's delete and export include their rounds.

-- ── Rounds ───────────────────────────────────────────────────────────────────────────────────────
create table public.brand_rater_rounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  -- The order rounds were opened in, which one transaction's `now()` can't tell apart: never shown.
  seq bigint generated always as identity,
  check (closed_at is null or closed_at >= opened_at)
);

create unique index brand_rater_rounds_one_open on public.brand_rater_rounds (user_id) where closed_at is null;
create index brand_rater_rounds_user on public.brand_rater_rounds (user_id, seq desc);

-- Row Level Security with no policy, like the links: only the functions below read or write it.
alter table public.brand_rater_rounds enable row level security;
grant all on public.brand_rater_rounds to service_role;

-- Every link belongs to a round. The links made before this migration form one open round per person, opened when
-- their first link was made: a view they may have seen is not shown again until they close it.
alter table public.brand_rater_invites
  add column round_id uuid references public.brand_rater_rounds (id) on delete cascade;
insert into public.brand_rater_rounds (user_id, opened_at)
select i.user_id, min(i.created_at) from public.brand_rater_invites i group by i.user_id order by 2;
update public.brand_rater_invites i set round_id = r.id
from public.brand_rater_rounds r where r.user_id = i.user_id;
alter table public.brand_rater_invites alter column round_id set not null;
create index brand_rater_invites_round on public.brand_rater_invites (round_id);

-- ── Inside the functions below ───────────────────────────────────────────────────────────────────
-- `target`'s open round, or null.
create function public.brand_rater_open_round(target uuid) returns uuid
language sql
stable
set search_path = ''
as $$
  select r.id from public.brand_rater_rounds r where r.user_id = target and r.closed_at is null
$$;

-- `target`'s latest closed round, or null: the only round whose answers are ever pooled. Rounds follow one another (one
-- open at a time), so the last opened of the closed ones is the last closed.
create function public.brand_rater_closed_round(target uuid) returns uuid
language sql
stable
set search_path = ''
as $$
  select r.id from public.brand_rater_rounds r
  where r.user_id = target and r.closed_at is not null
  order by r.seq desc
  limit 1
$$;

-- How many answers the round `round_id` holds now (a withdrawal takes one away).
create function public.brand_rater_round_answers(round_id uuid) returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer from public.brand_rater_responses r
  join public.brand_rater_invites i on i.id = r.invite_id
  where i.round_id = brand_rater_round_answers.round_id
$$;

-- A new link joins its person's open round, which is opened if there is none; a round once closed takes no new link.
create function public.brand_rater_invite_round() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.round_id is null then
    new.round_id := public.brand_rater_open_round(new.user_id);
    if new.round_id is null then
      insert into public.brand_rater_rounds (user_id) values (new.user_id) returning id into new.round_id;
    end if;
  elsif not exists (select 1 from public.brand_rater_rounds r
                    where r.id = new.round_id and r.user_id = new.user_id and r.closed_at is null) then
    raise exception 'This round is closed.' using errcode = 'P0001', hint = 'closed';
  end if;
  return new;
end;
$$;

create trigger brand_rater_invites_round before insert on public.brand_rater_invites
  for each row execute function public.brand_rater_invite_round();

-- One round's links and their states, in the order they were made, as `brand_rater_links` lists a person's.
create function public.brand_rater_round_links(round_id uuid) returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'label', i.label, 'shown_name', i.shown_name,
      'state', public.brand_rater_state(i.status, i.expires_at),
      'created_at', i.created_at, 'expires_at', i.expires_at)
    order by i.created_at, i.made_seq), '[]'::jsonb)
  from public.brand_rater_invites i where i.round_id = brand_rater_round_links.round_id
$$;

-- Every answer of `target`'s latest closed round, whichever version of the form they answered; none while no round
-- is closed. Replaces 20261207140000_brand_raters.sql's, which pooled every answer as it came.
create or replace function public.brand_rater_pool(target uuid) returns setof jsonb
language sql
stable
set search_path = ''
as $$
  select r.answers from public.brand_rater_responses r
  join public.brand_rater_invites i on i.id = r.invite_id
  where r.user_id = target and i.round_id = public.brand_rater_closed_round(target)
$$;

-- What `target`'s raters said in their latest closed round, pooled, as 20261207140000_brand_raters.sql's did for every
-- answer (ADR-0061's rules, unchanged): under three answers only how many; from three, question by question, never
-- which link, when, or who. The form is the latest version the round's raters answered, and `group_key` names the
-- form's relationship question (null when it has none), so the report can read it.
create or replace function public.brand_rater_aggregate(target uuid) returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  minimum integer := public.brand_rater_minimum();
  pooled_round uuid := public.brand_rater_closed_round(target);
  total integer;
  form jsonb;
  group_key text;
  groups text[] := '{}'::text[];
  q jsonb;
  questions jsonb := '[]'::jsonb;
  part jsonb;
begin
  select count(*)::integer into total from public.brand_rater_pool(target);
  if total < minimum then
    return jsonb_build_object('released', false, 'responses', total, 'minimum', minimum);
  end if;
  select f.definition into form
  from public.brand_rater_responses r
  join public.brand_rater_invites i on i.id = r.invite_id
  join public.brand_rater_forms f on f.id = i.form_id
  where r.user_id = target and i.round_id = pooled_round
  order by f.id desc
  limit 1;

  select x ->> 'key' into group_key
  from jsonb_array_elements(form -> 'questions') x
  where x ->> 'kind' = 'choice' and coalesce((x ->> 'group')::boolean, false);
  if group_key is not null then
    select coalesce(array_agg(s.g), '{}') into groups from (
      select p.answers ->> group_key as g from public.brand_rater_pool(target) as p (answers)
      where jsonb_typeof(p.answers -> group_key) = 'string'
      group by 1 having count(*) >= minimum) s;
  end if;

  for q in select x from jsonb_array_elements(form -> 'questions') x loop
    case q ->> 'kind'
      when 'choice' then
        with counts as (
          select p.answers ->> (q ->> 'key') as option, count(*)::integer as n
          from public.brand_rater_pool(target) as p (answers)
          where jsonb_typeof(p.answers -> (q ->> 'key')) = 'string'
          group by 1
        )
        select jsonb_build_object(
          'answered', coalesce(sum(c.n), 0)::integer,
          'options', coalesce(jsonb_agg(jsonb_build_object('key', c.option, 'count', c.n)
            order by c.n desc, c.option) filter (where c.n >= minimum), '[]'::jsonb),
          'pooled', coalesce(sum(c.n) filter (where c.n < minimum), 0)::integer)
        into part from counts c;
      when 'scale' then
        select jsonb_strip_nulls(jsonb_build_object(
          'answered', count(*)::integer,
          'mean', case when count(*) >= minimum
            then round(avg((p.answers ->> (q ->> 'key'))::numeric), 1) end))
        into part
        from public.brand_rater_pool(target) as p (answers)
        where jsonb_typeof(p.answers -> (q ->> 'key')) = 'number';
      when 'pick' then
        with counts as (
          select v #>> '{}' as option, count(*)::integer as n
          from public.brand_rater_pool(target) as p (answers),
            jsonb_array_elements(case when jsonb_typeof(p.answers -> (q ->> 'key')) = 'array'
              then p.answers -> (q ->> 'key') else '[]'::jsonb end) v
          group by 1
        )
        select jsonb_build_object(
          'answered', (select count(*)::integer from public.brand_rater_pool(target) as p (answers)
                       where jsonb_typeof(p.answers -> (q ->> 'key')) = 'array'),
          'options', coalesce(jsonb_agg(jsonb_build_object('key', c.option, 'count', c.n)
            order by c.n desc, c.option), '[]'::jsonb))
        into part from counts c;
      when 'rate' then
        select jsonb_build_object('items', coalesce(jsonb_agg(s.item order by s.n), '[]'::jsonb)) into part
        from (
          select it.n, (
            select jsonb_strip_nulls(jsonb_build_object(
              'key', it.i ->> 'key',
              'rated', count(v.value)::integer,
              'unknown', (count(*) filter (where v.value is null and v.present))::integer,
              'mean', case when count(v.value) >= minimum then round(avg(v.value), 1) end,
              'lowest', case when count(v.value) >= minimum then min(v.value) end,
              'highest', case when count(v.value) >= minimum then max(v.value) end,
              'groups', case when group_key is not null then coalesce((
                select jsonb_agg(jsonb_build_object('group', gs.g, 'rated', gs.rated, 'mean', gs.mean) order by gs.g)
                from (
                  select p2.answers ->> group_key as g, count(*)::integer as rated,
                    round(avg((p2.answers #>> array[q ->> 'key', it.i ->> 'key'])::numeric), 1) as mean
                  from public.brand_rater_pool(target) as p2 (answers)
                  where (p2.answers ->> group_key) = any (groups)
                    and jsonb_typeof(p2.answers #> array[q ->> 'key', it.i ->> 'key']) = 'number'
                  group by 1 having count(*) >= minimum) gs), '[]'::jsonb) end))
            from (
              select coalesce(jsonb_typeof(p.answers -> (q ->> 'key')) = 'object'
                  and (p.answers -> (q ->> 'key')) ? (it.i ->> 'key'), false) as present,
                case when jsonb_typeof(p.answers #> array[q ->> 'key', it.i ->> 'key']) = 'number'
                  then (p.answers #>> array[q ->> 'key', it.i ->> 'key'])::numeric end as value
              from public.brand_rater_pool(target) as p (answers)) v) as item
          from jsonb_array_elements(q -> 'items') with ordinality as it (i, n)) s;
      when 'text' then
        select jsonb_build_object('comments', coalesce(jsonb_agg(c.t order by random()), '[]'::jsonb)) into part
        from (select p.answers ->> (q ->> 'key') as t from public.brand_rater_pool(target) as p (answers)
              where jsonb_typeof(p.answers -> (q ->> 'key')) = 'string') c;
      else
        part := '{}'::jsonb;
    end case;
    questions := questions || jsonb_build_array(
      jsonb_build_object('key', q ->> 'key', 'kind', q ->> 'kind') || coalesce(part, '{}'::jsonb));
  end loop;

  return jsonb_build_object(
    'released', true,
    'responses', total,
    'minimum', minimum,
    'form', jsonb_build_object('key', form ->> 'key', 'version', (form ->> 'version')::integer),
    'group_key', group_key,
    'groups', to_jsonb(groups),
    'questions', questions);
end;
$$;

revoke execute on function public.brand_rater_open_round(uuid), public.brand_rater_closed_round(uuid),
  public.brand_rater_round_answers(uuid), public.brand_rater_invite_round(), public.brand_rater_round_links(uuid)
  from public, anon, authenticated;

-- ── The person: make links into the open round, see it, close it ────────────────────────────────
-- As 20261207140000_brand_raters.sql's, with the ten live links counted in the open round only: a closed round's
-- answers don't keep the person from starting a new one. The trigger puts each link in the open round, opening one.
create or replace function public.brand_rater_invite(how_many integer, shown_name text, labels text[] default '{}')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  form_id bigint;
  live integer;
  today integer;
  token text;
  label text;
  made jsonb := '[]'::jsonb;
  new_id uuid;
  expires timestamptz := now() + interval '14 days';
begin
  if not exists (select 1 from public.brand_profiles p where p.user_id = caller and p.consent_at is not null) then
    raise exception 'Agree to how your answers are used first.' using errcode = 'P0001', hint = 'consent_required';
  end if;
  if brand_rater_invite.how_many is null or brand_rater_invite.how_many not between 1 and 10 then
    raise exception 'Make 1 to 10 links at a time.' using errcode = '22023', hint = 'bad_input';
  end if;
  if brand_rater_invite.shown_name is null or brand_rater_invite.shown_name !~ '\S'
     or char_length(brand_rater_invite.shown_name) > 60 then
    raise exception 'Say the name your raters know you by, in at most 60 characters.'
      using errcode = '22023', hint = 'bad_input';
  end if;
  if cardinality(coalesce(brand_rater_invite.labels, '{}')) > brand_rater_invite.how_many
     or exists (select 1 from unnest(brand_rater_invite.labels) l where char_length(l) > 60) then
    raise exception 'A label has at most 60 characters, one for each link.' using errcode = '22023', hint = 'bad_input';
  end if;
  select f.id into form_id from public.brand_rater_forms f where f.key = 'perception-rater' and f.active;
  if form_id is null then
    raise exception 'The raters'' form isn''t ready yet.' using errcode = 'P0001', hint = 'no_form';
  end if;

  -- One batch at a time for each person, so two tabs can't pass the limits together, nor close the round meanwhile.
  perform pg_advisory_xact_lock(hashtextextended(caller::text || '/rater-invites', 0));
  select count(*)::integer into live from public.brand_rater_invites i
  where i.round_id = public.brand_rater_open_round(caller)
    and (i.status = 'answered' or (i.status = 'open' and i.expires_at > now()));
  if live + brand_rater_invite.how_many > 10 then
    raise exception 'You can have at most 10 links waiting or answered.' using errcode = 'P0001', hint = 'too_many_links';
  end if;
  select count(*)::integer into today from public.brand_rater_invites i
  where i.user_id = caller and i.created_at > now() - interval '1 day';
  if today + brand_rater_invite.how_many > 30 then
    raise exception 'You made many links today. Try again tomorrow.' using errcode = 'P0001', hint = 'rate_limited';
  end if;

  for n in 1 .. brand_rater_invite.how_many loop
    token := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
    label := nullif(btrim(coalesce(brand_rater_invite.labels[n], '')), '');
    insert into public.brand_rater_invites (user_id, form_id, token_hash, label, shown_name, expires_at)
    values (caller, form_id, sha256(convert_to(token, 'UTF8')), label, btrim(brand_rater_invite.shown_name), expires)
    returning id into new_id;
    made := made || jsonb_build_array(jsonb_build_object(
      'id', new_id, 'token', token, 'label', label, 'expires_at', expires));
  end loop;
  return made;
end;
$$;

-- The person's page: their current round (the open one, else the latest closed one) with its state and dates, its
-- links and how many are in each state; whether the latest closed round's view is released (three answers or more);
-- and whether the form is ready. Never an answer. Replaces 20261207140000_brand_raters.sql's, which listed every link.
create or replace function public.brand_rater_overview() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  closed uuid := public.brand_rater_closed_round(caller);
  shown public.brand_rater_rounds;
  links jsonb;
begin
  select r.* into shown from public.brand_rater_rounds r
  where r.id = coalesce(public.brand_rater_open_round(caller), closed);
  links := case when shown.id is null then '[]'::jsonb else public.brand_rater_round_links(shown.id) end;
  return jsonb_build_object(
    'minimum', public.brand_rater_minimum(),
    'live_limit', 10,
    'form_ready', exists (select 1 from public.brand_rater_forms f where f.key = 'perception-rater' and f.active),
    'round', jsonb_build_object(
      'status', case when shown.id is null then 'none' when shown.closed_at is null then 'open' else 'closed' end,
      'opened_at', shown.opened_at,
      'closed_at', shown.closed_at),
    'counts', jsonb_build_object(
      'waiting', (select count(*) from jsonb_array_elements(links) l where l ->> 'state' = 'waiting'),
      'answered', (select count(*) from jsonb_array_elements(links) l where l ->> 'state' = 'answered'),
      'expired', (select count(*) from jsonb_array_elements(links) l where l ->> 'state' = 'expired'),
      'closed', (select count(*) from jsonb_array_elements(links) l where l ->> 'state' = 'closed')),
    'released', closed is not null and public.brand_rater_round_answers(closed) >= public.brand_rater_minimum(),
    'links', links);
end;
$$;

-- What the person's raters said, for their report: `round` says which round is read. `closed` when one was ever
-- closed: the latest closed round, pooled (`brand_rater_aggregate`), nothing but a count under three answers.
-- Otherwise `open` (a round collects answers: only how many) or `none`. Never a view that grows answer by answer.
create or replace function public.brand_rater_results() returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  open_round uuid;
begin
  if public.brand_rater_closed_round(caller) is not null then
    return jsonb_build_object('round', 'closed') || public.brand_rater_aggregate(caller);
  end if;
  open_round := public.brand_rater_open_round(caller);
  return jsonb_build_object(
    'round', case when open_round is null then 'none' else 'open' end,
    'released', false,
    'responses', case when open_round is null then 0 else public.brand_rater_round_answers(open_round) end,
    'minimum', public.brand_rater_minimum());
end;
$$;

-- Closes the person's open round: every link of it still open (waiting or expired) ends as revoked, at once, and the
-- round takes no answer and no link again. Returns `{ closed_at, answered, released }`. Only the caller's own round:
-- there is nothing to name, so no account closes another's. Refused when no round is open (`no_round`).
create function public.brand_rater_close_round() returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  closing uuid;
  answered integer;
begin
  -- The lock links are made under, so no batch lands in a round while it closes.
  perform pg_advisory_xact_lock(hashtextextended(caller::text || '/rater-invites', 0));
  select r.id into closing from public.brand_rater_rounds r
  where r.user_id = caller and r.closed_at is null
  for update;
  if closing is null then
    raise exception 'You have no open round to close.' using errcode = 'P0001', hint = 'no_round';
  end if;
  update public.brand_rater_invites i set status = 'revoked', closed_at = now()
  where i.round_id = closing and i.status = 'open';
  update public.brand_rater_rounds r set closed_at = now() where r.id = closing;
  answered := public.brand_rater_round_answers(closing);
  return jsonb_build_object('closed_at', now(), 'answered', answered,
    'released', answered >= public.brand_rater_minimum());
end;
$$;

-- ── The rater: a closed round's link is closed ──────────────────────────────────────────────────
-- As 20261207140000_brand_raters.sql's, and a link of a closed round opens as closed.
create or replace function public.brand_rater_open(token text) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  link public.brand_rater_invites := public.brand_rater_invite_by_token(brand_rater_open.token);
begin
  if link.id is null then
    return null;
  end if;
  if link.status = 'answered' then
    return jsonb_build_object('state', 'answered', 'name', link.shown_name);
  end if;
  if link.status <> 'open' or link.expires_at <= now()
     or exists (select 1 from public.brand_rater_rounds r where r.id = link.round_id and r.closed_at is not null) then
    return jsonb_build_object('state', 'closed', 'name', link.shown_name);
  end if;
  return jsonb_build_object(
    'state', 'open',
    'name', link.shown_name,
    'expires_at', link.expires_at,
    'form', (select public.brand_rater_public_form(f.definition) from public.brand_rater_forms f
             where f.id = link.form_id));
end;
$$;

-- As 20261207140000_brand_raters.sql's, and a link of a closed round takes no answer (`closed`), whatever its state
-- says: the round's view is read once.
create or replace function public.brand_rater_submit(token text, answers jsonb, adult boolean) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  link public.brand_rater_invites := public.brand_rater_invite_by_token(brand_rater_submit.token);
  problem text;
begin
  if link.id is null then
    raise exception 'This link doesn''t work.' using errcode = 'P0002';
  end if;
  -- The round first, then the link, each locked, in the order closing takes them: two tabs can't answer one link
  -- twice, and an answer can't land in a round as it closes.
  perform 1 from public.brand_rater_rounds r where r.id = link.round_id for share;
  select i.* into link from public.brand_rater_invites i where i.id = link.id for update;
  if link.user_id = (select auth.uid()) then
    raise exception 'This link is for other people''s view of you.' using errcode = 'P0001', hint = 'own_link';
  end if;
  if link.status = 'answered' then
    raise exception 'This link was answered already.' using errcode = 'P0001', hint = 'answered';
  end if;
  if link.status <> 'open' or link.expires_at <= now()
     or exists (select 1 from public.brand_rater_rounds r where r.id = link.round_id and r.closed_at is not null) then
    raise exception 'This link is closed.' using errcode = 'P0001', hint = 'closed';
  end if;
  if brand_rater_submit.adult is not true then
    raise exception 'Confirm you are 18 or older and agree to take part.' using errcode = '22023', hint = 'adult_required';
  end if;
  if octet_length(coalesce(brand_rater_submit.answers, 'null'::jsonb)::text) > 16000 then
    raise exception 'These answers are too long.' using errcode = '22023', hint = 'invalid_answers';
  end if;
  select public.brand_rater_answers_problem(f.definition, brand_rater_submit.answers) into problem
  from public.brand_rater_forms f where f.id = link.form_id;
  if problem is not null then
    raise exception '%', problem using errcode = '22023', hint = 'invalid_answers';
  end if;
  insert into public.brand_rater_responses (invite_id, user_id, answers)
  values (link.id, link.user_id, brand_rater_submit.answers);
  update public.brand_rater_invites i set status = 'answered' where i.id = link.id;
end;
$$;

revoke execute on function public.brand_rater_close_round() from public, anon;
grant execute on function public.brand_rater_close_round() to authenticated;

-- ── The person's own data: delete and download, now with their rounds ───────────────────────────
-- As 20261208120000_brand_tests_v2_consent.sql's, and the person's rounds with their links.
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
end;
$$;

-- As 20261208120000_brand_tests_v2_consent.sql's, and in `raters` the person's `rounds` (when each opened and closed,
-- oldest first); `results` is now the latest closed round's pooled view.
create or replace function public.brand_export_my_data() returns jsonb
language plpgsql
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
    'consents', coalesce((
      select jsonb_agg(jsonb_build_object('scope', c.scope, 'version', c.version, 'adult', c.adult,
          'given_at', c.given_at, 'ended_at', c.ended_at, 'end_reason', c.end_reason)
        order by c.given_at, c.id)
      from public.brand_consents c where c.user_id = caller), '[]'::jsonb),
    'tests', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.id, 'instrument', jsonb_build_object('key', i.key, 'version', i.version, 'kind', i.kind,
            'title', i.definition -> 'title'),
          'level', case when i.schema_version = 2 then s.level end,
          'status', s.status, 'started_at', s.started_at, 'completed_at', s.completed_at,
          'answers', coalesce((
            select jsonb_agg(jsonb_build_object(
                'item_key', a.item_key,
                'text', case when i.schema_version = 2 then public.brand_v2_key_words(i.definition, a.item_key)
                             else (select it -> 'text' from jsonb_array_elements(i.definition -> 'items') it
                                   where it ->> 'key' = a.item_key) end,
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
      from public.brand_ai_usage u where u.user_id = caller), '[]'::jsonb),
    'raters', jsonb_build_object(
      'links', public.brand_rater_links(caller),
      'rounds', coalesce((
        select jsonb_agg(jsonb_build_object('opened_at', r.opened_at, 'closed_at', r.closed_at)
          order by r.seq)
        from public.brand_rater_rounds r where r.user_id = caller), '[]'::jsonb),
      'results', public.brand_rater_aggregate(caller)));
end;
$$;
