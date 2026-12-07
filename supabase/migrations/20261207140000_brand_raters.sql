-- Other people's view, invited by link, with no account (#619, ADR-0061): for the brand perception test, a person
-- invites three to ten people they know by personal link, and each answers a short form on their phone without an
-- account. Additive: three new tables and their functions, and the person's delete and export extended to them.
--
-- The rules (ADR-0061):
--   - A link is 32 random bytes, base64url. The database keeps only its SHA-256, so a link is shown once, when it is
--     made, and nobody (the person, Xomoni or a database dump) can rebuild it. It works for 14 days, for one answer.
--   - A rater is pseudonymous, not anonymous: their answer is tied to the link, so it can be withdrawn and so one link
--     answers once. Nothing of the rater is asked or kept but the answer and its time; never an account, an email, a
--     name or an address. A signed-in visitor who answers is not recorded as themselves.
--   - A rater reads nothing of the person: opening a link returns the form and the name the person chose to be called,
--     and never their account, their email, their other answers or anyone else's answer, including the rater's own
--     after it is sent (the person holds every link too).
--   - The person never reads one rater's answer. `brand_rater_responses` has no grant and no policy: only these
--     security-definer functions read it, and they return answers only pooled, once at least three people answered
--     (`brand_rater_aggregate`): a relationship group, or any option of a choice, shown only with three or more,
--     smaller ones pooled with no label; ratings' means only with three or more; written comments in a new random
--     order on every read, with no time, no link and no group. When the person sees each link's state (waiting,
--     answered, expired, closed), a withdrawal and a revocation look the same, and an answer's time is never shown.
--   - The person makes links (at most ten live at a time, thirty a day, after the brand book's consent and the two-step
--     rule), sees their states and revokes one not answered. A rater answers once, confirms they are 18 or over, and
--     withdraws whenever they like, even after the link expired: the answer is deleted.
--   - The super-admin sees what the person sees, audited, as with every admin_* function.
-- Every table has Row Level Security; grants are by name only (#149).

-- ── The form raters answer ───────────────────────────────────────────────────────────────────────
-- One row per version, seeded like the instruments from the private repository (ADR-0051) and, later, from the
-- instrument contract's `rater-form` part (#616). Its shape is modules/brand/domain/rater-form.ts's, checked here by
-- brand_valid_rater_form. A form's `[name]` stands for the name the person chose; a rated item's `type` is for the
-- scoring only and is never shown to a rater.

-- Whether `obj` is a JSON object with no key outside `allowed`.
create function public.brand_rater_only_keys(obj jsonb, allowed text[]) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_typeof(obj) = 'object'
    and not exists (select 1 from jsonb_object_keys(obj) k where not (k = any (allowed))), false)
$$;

-- Whether `value` is a JSON string of `low` to `high` characters, not blank.
create function public.brand_rater_text(value jsonb, low integer, high integer) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_typeof(value) = 'string' and char_length(value #>> '{}') between low and high
    and (value #>> '{}') ~ '\S', false)
$$;

-- Whether `value` is a JSON whole number from `low` to `high`.
create function public.brand_rater_int(value jsonb, low integer, high integer) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_typeof(value) = 'number' and (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric)
    and (value #>> '{}')::numeric between low and high, false)
$$;

-- Whether `options` is an array of `low` to `high` options, `{ key, label, helper? }`, their keys unique.
create function public.brand_rater_valid_options(options jsonb, low integer, high integer) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(options) = 'array'
    and jsonb_array_length(options) between low and high
    and (select bool_and(
          public.brand_rater_only_keys(o, array['key', 'label', 'helper'])
          and coalesce(o ->> 'key' ~ '^[a-z0-9][a-z0-9_-]{0,39}$', false)
          and public.brand_rater_text(o -> 'label', 1, 200)
          and (not (o ? 'helper') or public.brand_rater_text(o -> 'helper', 1, 300)))
        from jsonb_array_elements(options) o)
    and (select count(distinct o ->> 'key') from jsonb_array_elements(options) o) = jsonb_array_length(options),
    false)
$$;

-- Whether `scale` is `{ min, max, labels?, anchors? }`: whole numbers 0 ≤ min < max ≤ 10, `labels` one per point.
create function public.brand_rater_valid_scale(scale jsonb) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    public.brand_rater_only_keys(scale, array['min', 'max', 'labels', 'anchors'])
    and public.brand_rater_int(scale -> 'min', 0, 9)
    and public.brand_rater_int(scale -> 'max', 1, 10)
    and (scale ->> 'min')::integer < (scale ->> 'max')::integer
    and (not (scale ? 'labels') or (
      jsonb_typeof(scale -> 'labels') = 'array'
      and jsonb_array_length(scale -> 'labels') = (scale ->> 'max')::integer - (scale ->> 'min')::integer + 1
      and (select bool_and(public.brand_rater_text(l, 1, 60)) from jsonb_array_elements(scale -> 'labels') l)))
    and (not (scale ? 'anchors') or (
      jsonb_typeof(scale -> 'anchors') = 'object'
      and (select coalesce(bool_and(
            a.key ~ '^\d{1,2}$' and a.key::integer between (scale ->> 'min')::integer and (scale ->> 'max')::integer
            and public.brand_rater_text(a.value, 1, 60)), true)
          from jsonb_each(scale -> 'anchors') a))),
    false)
$$;

-- Whether `definition` is a rater form (rater-form.ts's `raterFormSchema`).
create function public.brand_valid_rater_form(definition jsonb) returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  q jsonb;
  kind text;
  groups integer := 0;
begin
  if not public.brand_rater_only_keys(definition,
       array['key', 'version', 'title', 'welcome', 'privacy', 'questions', 'thanks', 'minutes'])
     or not coalesce(definition ->> 'key' ~ '^[a-z0-9][a-z0-9-]{0,39}$', false)
     or not public.brand_rater_int(definition -> 'version', 1, 1000000)
     or not public.brand_rater_text(definition -> 'title', 1, 200)
     or not public.brand_rater_text(definition -> 'welcome', 1, 2000)
     or not public.brand_rater_text(definition -> 'thanks', 1, 2000)
     or (definition ? 'minutes' and not public.brand_rater_int(definition -> 'minutes', 1, 60))
     or not public.brand_rater_only_keys(definition -> 'privacy', array['title', 'points', 'consent'])
     or not public.brand_rater_text(definition #> '{privacy,title}', 1, 200)
     or not public.brand_rater_text(definition #> '{privacy,consent}', 1, 600)
     or jsonb_typeof(definition #> '{privacy,points}') is distinct from 'array'
     or jsonb_array_length(definition #> '{privacy,points}') not between 1 and 15
     or not (select bool_and(public.brand_rater_text(p, 1, 600))
             from jsonb_array_elements(definition #> '{privacy,points}') p)
     or jsonb_typeof(definition -> 'questions') is distinct from 'array'
     or jsonb_array_length(definition -> 'questions') not between 1 and 30
     or (select count(distinct x ->> 'key') from jsonb_array_elements(definition -> 'questions') x)
        <> jsonb_array_length(definition -> 'questions') then
    return false;
  end if;

  for q in select x from jsonb_array_elements(definition -> 'questions') x loop
    kind := q ->> 'kind';
    if not coalesce(q ->> 'key' ~ '^[a-z0-9][a-z0-9_-]{0,39}$', false)
       or not public.brand_rater_text(q -> 'text', 1, 600)
       or jsonb_typeof(q -> 'required') is distinct from 'boolean'
       or (q ? 'helper' and not public.brand_rater_text(q -> 'helper', 1, 600)) then
      return false;
    end if;
    if kind = 'choice' then
      if not public.brand_rater_only_keys(q, array['key', 'kind', 'text', 'helper', 'required', 'options', 'group'])
         or not public.brand_rater_valid_options(q -> 'options', 2, 12)
         or (q ? 'group' and jsonb_typeof(q -> 'group') <> 'boolean') then
        return false;
      end if;
      if coalesce((q ->> 'group')::boolean, false) then
        groups := groups + 1;
      end if;
    elsif kind = 'scale' then
      if not public.brand_rater_only_keys(q, array['key', 'kind', 'text', 'helper', 'required', 'scale'])
         or not public.brand_rater_valid_scale(q -> 'scale') then
        return false;
      end if;
    elsif kind = 'pick' then
      if not public.brand_rater_only_keys(q, array['key', 'kind', 'text', 'helper', 'required', 'options', 'min', 'max'])
         or not public.brand_rater_valid_options(q -> 'options', 2, 100)
         or not public.brand_rater_int(q -> 'min', 1, 100)
         or not public.brand_rater_int(q -> 'max', 1, 100)
         or (q ->> 'min')::integer > (q ->> 'max')::integer
         or (q ->> 'max')::integer > jsonb_array_length(q -> 'options') then
        return false;
      end if;
    elsif kind = 'rate' then
      if not public.brand_rater_only_keys(q,
           array['key', 'kind', 'text', 'helper', 'required', 'scale', 'items', 'allowUnknown', 'unknownLabel'])
         or not public.brand_rater_valid_scale(q -> 'scale')
         or (q ? 'allowUnknown' and jsonb_typeof(q -> 'allowUnknown') <> 'boolean')
         or (q ? 'unknownLabel' and not public.brand_rater_text(q -> 'unknownLabel', 1, 60))
         or jsonb_typeof(q -> 'items') is distinct from 'array'
         or jsonb_array_length(q -> 'items') not between 1 and 30
         or (select count(distinct i ->> 'key') from jsonb_array_elements(q -> 'items') i)
            <> jsonb_array_length(q -> 'items')
         or not (select bool_and(
                   public.brand_rater_only_keys(i, array['key', 'label', 'text', 'type'])
                   and coalesce(i ->> 'key' ~ '^[a-z0-9][a-z0-9_-]{0,39}$', false)
                   and public.brand_rater_text(i -> 'label', 1, 100)
                   and public.brand_rater_text(i -> 'text', 1, 400)
                   and (not (i ? 'type') or coalesce(i ->> 'type' ~ '^[a-z][a-z-]{0,39}$', false)))
                 from jsonb_array_elements(q -> 'items') i) then
        return false;
      end if;
    elsif kind = 'text' then
      if not public.brand_rater_only_keys(q, array['key', 'kind', 'text', 'helper', 'required', 'maxLength'])
         or not public.brand_rater_int(q -> 'maxLength', 1, 2000) then
        return false;
      end if;
    else
      return false;
    end if;
  end loop;
  return groups <= 1;
end;
$$;

create table public.brand_rater_forms (
  id bigint generated always as identity primary key,
  key text not null check (key ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  version integer not null check (version between 1 and 1000000),
  definition jsonb not null check (
    public.brand_valid_rater_form(definition)
    and definition -> 'key' = to_jsonb(key)
    and definition -> 'version' = to_jsonb(version)),
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (key, version)
);

create unique index brand_rater_forms_one_active on public.brand_rater_forms (key) where active;

create trigger brand_rater_forms_touch_updated_at before update on public.brand_rater_forms
  for each row execute function public.touch_updated_at();

-- ── Links and answers ────────────────────────────────────────────────────────────────────────────
-- One row per link. `token_hash` is the SHA-256 of the link's token; the token itself is never stored. `label` is the
-- person's own note of whom it is for, never shown to the rater; `shown_name` is what the rater sees the person called.
-- The state: `open` (waiting, or expired once `expires_at` passed), `answered`, `withdrawn` by the rater, or `revoked` by
-- the person. Nobody reads or writes it through the Data API: only the functions below.
create table public.brand_rater_invites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  form_id bigint not null references public.brand_rater_forms (id),
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  label text check (char_length(label) between 1 and 60),
  shown_name text not null check (char_length(shown_name) between 1 and 60),
  status text not null default 'open' check (status in ('open', 'answered', 'withdrawn', 'revoked')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  closed_at timestamptz,
  check (expires_at > created_at),
  check ((status in ('withdrawn', 'revoked')) = (closed_at is not null))
);

create index brand_rater_invites_user on public.brand_rater_invites (user_id, created_at desc);

-- One answer per link (its primary key). `user_id` is the person rated, so their deletion and their pooled view find
-- it; the rater has no id at all. `created_at` is kept for withdrawal's and retention's sake and never shown to the
-- person.
create table public.brand_rater_responses (
  invite_id uuid primary key references public.brand_rater_invites (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  answers jsonb not null check (jsonb_typeof(answers) = 'object' and octet_length(answers::text) <= 16000),
  created_at timestamptz not null default now()
);

create index brand_rater_responses_user on public.brand_rater_responses (user_id);

-- A form version people were invited to is never changed: their answers must stay explainable by it.
create function public.brand_rater_form_frozen() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.definition is distinct from old.definition or new.key is distinct from old.key
      or new.version is distinct from old.version)
     and exists (select 1 from public.brand_rater_invites i where i.form_id = old.id) then
    raise exception 'People were invited to this version of "%"; seed a new version instead of changing it.', old.key
      using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger brand_rater_forms_frozen before update on public.brand_rater_forms
  for each row execute function public.brand_rater_form_frozen();

-- Row Level Security on every table, with no policy: neither a person nor a visitor reads or writes them directly.
alter table public.brand_rater_forms enable row level security;
alter table public.brand_rater_invites enable row level security;
alter table public.brand_rater_responses enable row level security;

grant all on public.brand_rater_forms, public.brand_rater_invites, public.brand_rater_responses to service_role;
grant usage, select on all sequences in schema public to service_role;

revoke execute on function public.brand_rater_only_keys(jsonb, text[]), public.brand_rater_text(jsonb, integer, integer),
  public.brand_rater_int(jsonb, integer, integer), public.brand_rater_valid_options(jsonb, integer, integer),
  public.brand_rater_valid_scale(jsonb), public.brand_valid_rater_form(jsonb), public.brand_rater_form_frozen()
  from public, anon, authenticated;
-- The seed writes forms with the service role, whose insert runs the table's check: it calls the form's checks.
grant execute on function public.brand_rater_only_keys(jsonb, text[]), public.brand_rater_text(jsonb, integer, integer),
  public.brand_rater_int(jsonb, integer, integer), public.brand_rater_valid_options(jsonb, integer, integer),
  public.brand_rater_valid_scale(jsonb), public.brand_valid_rater_form(jsonb) to service_role;

-- ── Inside the functions below ───────────────────────────────────────────────────────────────────
-- How many answers release anything to the person, and how many raters a group or an option needs to be shown.
create function public.brand_rater_minimum() returns integer
language sql
immutable
set search_path = ''
as $$ select 3 $$;

-- The link holding `token`, or null: a token that isn't 43 base64url characters names no link.
create function public.brand_rater_invite_by_token(token text) returns public.brand_rater_invites
language sql
stable
set search_path = ''
as $$
  select i.* from public.brand_rater_invites i
  where brand_rater_invite_by_token.token ~ '^[A-Za-z0-9_-]{43}$'
    and i.token_hash = sha256(convert_to(brand_rater_invite_by_token.token, 'UTF8'))
$$;

-- A link's state as the person sees it: `waiting`, `answered`, `expired` (never answered, past its date) or `closed`
-- (revoked, or withdrawn by the rater: the same word, so a withdrawal isn't singled out).
create function public.brand_rater_state(status text, expires_at timestamptz) returns text
language sql
stable
set search_path = ''
as $$
  select case
    when status = 'answered' then 'answered'
    when status = 'open' and expires_at > now() then 'waiting'
    when status = 'open' then 'expired'
    else 'closed'
  end
$$;

-- The form as a rater sees it: every question's words, without a rated item's `type`, which is for the scoring only.
create function public.brand_rater_public_form(definition jsonb) returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_set(definition, '{questions}', coalesce((
    select jsonb_agg(case
        when q ->> 'kind' = 'rate' then jsonb_set(q, '{items}', (
          select jsonb_agg(i - 'type' order by n) from jsonb_array_elements(q -> 'items') with ordinality as y (i, n)))
        else q end
      order by m)
    from jsonb_array_elements(definition -> 'questions') with ordinality as x (q, m)), '[]'::jsonb))
$$;

-- Why `answers` doesn't fit `form`, as `<code>:<question key>`, or null when it fits (rater-form.ts's
-- `raterAnswerProblems`, the same rules): `unknown` (no such question), `required`, `invalid` (not an option, not a
-- whole point of the scale, a pick of too few or too many or the same twice, a rating missing an item or "can't say"
-- where it isn't offered), `too_long` or `blank` (a written answer).
create function public.brand_rater_answers_problem(form jsonb, answers jsonb) returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  q jsonb;
  a jsonb;
  key text;
  low integer;
  high integer;
begin
  if jsonb_typeof(answers) is distinct from 'object' then
    return 'invalid:answers';
  end if;
  for key in select k from jsonb_object_keys(answers) k loop
    if not exists (select 1 from jsonb_array_elements(form -> 'questions') x where x ->> 'key' = key) then
      return 'unknown:' || key;
    end if;
  end loop;
  for q in select x from jsonb_array_elements(form -> 'questions') x loop
    key := q ->> 'key';
    a := answers -> key;
    if a is null or jsonb_typeof(a) = 'null' then
      if (q ->> 'required')::boolean then
        return 'required:' || key;
      end if;
      continue;
    end if;
    case q ->> 'kind'
      when 'choice' then
        if jsonb_typeof(a) <> 'string'
           or not exists (select 1 from jsonb_array_elements(q -> 'options') o where o ->> 'key' = a #>> '{}') then
          return 'invalid:' || key;
        end if;
      when 'scale' then
        if not public.brand_rater_int(a, (q #>> '{scale,min}')::integer, (q #>> '{scale,max}')::integer) then
          return 'invalid:' || key;
        end if;
      when 'pick' then
        if jsonb_typeof(a) <> 'array'
           or jsonb_array_length(a) not between (q ->> 'min')::integer and (q ->> 'max')::integer
           or (select count(distinct v) from jsonb_array_elements(a) v) <> jsonb_array_length(a)
           or exists (select 1 from jsonb_array_elements(a) v
                      where jsonb_typeof(v) <> 'string'
                         or not exists (select 1 from jsonb_array_elements(q -> 'options') o
                                        where o ->> 'key' = v #>> '{}')) then
          return 'invalid:' || key;
        end if;
      when 'rate' then
        low := (q #>> '{scale,min}')::integer;
        high := (q #>> '{scale,max}')::integer;
        if jsonb_typeof(a) <> 'object'
           or exists (select 1 from jsonb_object_keys(a) k
                      where not exists (select 1 from jsonb_array_elements(q -> 'items') i where i ->> 'key' = k))
           or exists (select 1 from jsonb_array_elements(q -> 'items') i
                      where not (a ? (i ->> 'key'))
                         or not (public.brand_rater_int(a -> (i ->> 'key'), low, high)
                                 or (jsonb_typeof(a -> (i ->> 'key')) = 'null'
                                     and coalesce((q ->> 'allowUnknown')::boolean, false)))) then
          return 'invalid:' || key;
        end if;
      when 'text' then
        if jsonb_typeof(a) <> 'string' then
          return 'invalid:' || key;
        end if;
        if (a #>> '{}') !~ '\S' then
          return 'blank:' || key;
        end if;
        if char_length(a #>> '{}') > (q ->> 'maxLength')::integer then
          return 'too_long:' || key;
        end if;
      else
        return 'invalid:' || key;
    end case;
  end loop;
  return null;
end;
$$;

-- Every answer `target`'s raters sent, whichever version of the form they answered.
create function public.brand_rater_pool(target uuid) returns setof jsonb
language sql
stable
set search_path = ''
as $$
  select r.answers from public.brand_rater_responses r where r.user_id = target
$$;

-- What `target`'s raters said, pooled (ADR-0061), as the person, their export and the super-admin see it. Under three
-- answers: only how many, and nothing else. From three, every answer read by the latest version of the form answered,
-- question by question:
--   - a choice: how many chose each option chosen by three or more; the rest `pooled`, with no option named;
--   - a scale: how many answered, and their mean to one decimal;
--   - a pick: how many picked each option picked at all;
--   - a rating: for each item, how many rated it and how many couldn't say; from three ratings, their mean to one
--     decimal, lowest and highest; and for each relationship group (the form's `group` choice) with three or more
--     raters, that group's mean of an item three of them rated;
--   - a written question: its answers, in a new random order on every read, with nothing else.
-- Never which link, when, or who.
create function public.brand_rater_aggregate(target uuid) returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  minimum integer := public.brand_rater_minimum();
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
  where r.user_id = target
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
    'groups', to_jsonb(groups),
    'questions', questions);
end;
$$;

-- The person's links and their states, for their page, their export and the super-admin, newest first: never a token,
-- its hash, a withdrawal told apart from a revocation, or an answer's time.
create function public.brand_rater_links(target uuid) returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'label', i.label, 'shown_name', i.shown_name,
      'state', public.brand_rater_state(i.status, i.expires_at),
      'created_at', i.created_at, 'expires_at', i.expires_at)
    order by i.created_at desc, i.id), '[]'::jsonb)
  from public.brand_rater_invites i where i.user_id = target
$$;

revoke execute on function public.brand_rater_minimum(), public.brand_rater_invite_by_token(text),
  public.brand_rater_state(text, timestamptz), public.brand_rater_public_form(jsonb),
  public.brand_rater_answers_problem(jsonb, jsonb), public.brand_rater_pool(uuid), public.brand_rater_aggregate(uuid),
  public.brand_rater_links(uuid) from public, anon, authenticated;

-- ── The person: make links, see their states, revoke one ────────────────────────────────────────
-- Makes `how_many` links (1 to 10) for the active form `perception-rater`, each valid for 14 days, with the name the
-- raters see (`shown_name`, required) and the person's own label for each (`labels`, optional, by position). Returns
-- `[{ id, token, label, expires_at }]`: the only time a token leaves the database. Refused without the brand book's
-- consent (`consent_required`), with more than ten live links (waiting or answered, `too_many_links`), past thirty links
-- in a day (`rate_limited`), or with no form seeded (`no_form`).
create function public.brand_rater_invite(how_many integer, shown_name text, labels text[] default '{}')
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

  -- One batch at a time for each person, so two tabs can't pass the limits together.
  perform pg_advisory_xact_lock(hashtextextended(caller::text || '/rater-invites', 0));
  select count(*)::integer into live from public.brand_rater_invites i
  where i.user_id = caller and (i.status = 'answered' or (i.status = 'open' and i.expires_at > now()));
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

-- The person's page: each link's state, how many are in each state, whether the raters' view is released (three
-- answers or more), and whether the form is ready. Never an answer.
create function public.brand_rater_overview() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  links jsonb := public.brand_rater_links(caller);
begin
  return jsonb_build_object(
    'minimum', public.brand_rater_minimum(),
    'live_limit', 10,
    'form_ready', exists (select 1 from public.brand_rater_forms f where f.key = 'perception-rater' and f.active),
    'counts', jsonb_build_object(
      'waiting', (select count(*) from jsonb_array_elements(links) l where l ->> 'state' = 'waiting'),
      'answered', (select count(*) from jsonb_array_elements(links) l where l ->> 'state' = 'answered'),
      'expired', (select count(*) from jsonb_array_elements(links) l where l ->> 'state' = 'expired'),
      'closed', (select count(*) from jsonb_array_elements(links) l where l ->> 'state' = 'closed')),
    'released', (select count(*) from public.brand_rater_responses r where r.user_id = caller)
      >= public.brand_rater_minimum(),
    'links', links);
end;
$$;

-- What the person's raters said, pooled (brand_rater_aggregate): nothing but a count under three answers.
create function public.brand_rater_results() returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  return public.brand_rater_aggregate(caller);
end;
$$;

-- Closes one of the person's links that wasn't answered (`open`, waiting or expired), so it never takes an answer.
-- An answered link is the rater's to withdraw (`answered`); a link that isn't the person's is as one that doesn't
-- exist (P0002).
create function public.brand_rater_revoke(invite_id uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
  link public.brand_rater_invites;
begin
  select i.* into link from public.brand_rater_invites i
  where i.id = brand_rater_revoke.invite_id and i.user_id = caller
  for update;
  if link.id is null then
    raise exception 'No such link.' using errcode = 'P0002';
  end if;
  if link.status = 'answered' then
    raise exception 'This link was answered. Only the person who answered can withdraw it.'
      using errcode = 'P0001', hint = 'answered';
  end if;
  if link.status = 'open' then
    update public.brand_rater_invites i set status = 'revoked', closed_at = now() where i.id = link.id;
  end if;
end;
$$;

-- ── The rater, by the link alone ─────────────────────────────────────────────────────────────────
-- What a link opens: `{ state, name }`, and while it is waiting the form as a rater sees it and when the link expires.
-- `state` is `open`, `answered` (a rater may still withdraw) or `closed` (expired, revoked or withdrawn, not told
-- apart). Null when the token names no link. Nothing else of the person, and never an answer.
create function public.brand_rater_open(token text) returns jsonb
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
  if link.status <> 'open' or link.expires_at <= now() then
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

-- Sends the rater's answers, once per link, while it is waiting: `adult` says they confirmed they are 18 or over and
-- agreed to the privacy notice (`adult_required` otherwise). The answers are checked against the link's form here,
-- whatever the website checked (`invalid_answers`, the problem in the message). Refused when the link is answered
-- (`answered`), expired, revoked or withdrawn (`closed`), unknown (P0002), or opened by the person it is about
-- (`own_link`). Nothing of the rater is recorded but the answers.
create function public.brand_rater_submit(token text, answers jsonb, adult boolean) returns void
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
  -- The row, locked, so two tabs can't answer one link twice.
  select i.* into link from public.brand_rater_invites i where i.id = link.id for update;
  if link.user_id = (select auth.uid()) then
    raise exception 'This link is for other people''s view of you.' using errcode = 'P0001', hint = 'own_link';
  end if;
  if link.status = 'answered' then
    raise exception 'This link was answered already.' using errcode = 'P0001', hint = 'answered';
  end if;
  if link.status <> 'open' or link.expires_at <= now() then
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

-- Withdraws by the link: deletes its answer, if any, and closes it, whether it is waiting, answered or past its date,
-- so a rater can also decline. True when the link exists (also when it was closed already); false otherwise.
create function public.brand_rater_withdraw(token text) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  link public.brand_rater_invites := public.brand_rater_invite_by_token(brand_rater_withdraw.token);
begin
  if link.id is null then
    return false;
  end if;
  delete from public.brand_rater_responses r where r.invite_id = link.id;
  update public.brand_rater_invites i set status = 'withdrawn', closed_at = now()
  where i.id = link.id and i.status in ('open', 'answered');
  return true;
end;
$$;

revoke execute on function public.brand_rater_invite(integer, text, text[]), public.brand_rater_overview(),
  public.brand_rater_results(), public.brand_rater_revoke(uuid), public.brand_rater_open(text),
  public.brand_rater_submit(text, jsonb, boolean), public.brand_rater_withdraw(text) from public, anon;
grant execute on function public.brand_rater_invite(integer, text, text[]), public.brand_rater_overview(),
  public.brand_rater_results(), public.brand_rater_revoke(uuid) to authenticated;
grant execute on function public.brand_rater_open(text), public.brand_rater_submit(text, jsonb, boolean),
  public.brand_rater_withdraw(text) to anon, authenticated;

-- ── The person's own data: delete and download, now with their links ───────────────────────────
-- As before (#547), and the person's links with their answers (deleted with each link).
create or replace function public.brand_delete_my_data() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := public.brand_caller();
begin
  delete from public.brand_rater_invites i where i.user_id = caller;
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

-- As before (#547), and `raters`: the person's links with their states (`links`, as their page shows them) and what
-- their raters said, pooled as their page would show it (`results`): never one rater's answer, which is the rater's
-- own and the person never sees (ADR-0061).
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
      from public.brand_ai_usage u where u.user_id = caller), '[]'::jsonb),
    'raters', jsonb_build_object(
      'links', public.brand_rater_links(caller),
      'results', public.brand_rater_aggregate(caller)));
end;
$$;

-- ── The super-admin's view (ADR-0050) ────────────────────────────────────────────────────────────
alter table public.admin_audit drop constraint admin_audit_action_check;
alter table public.admin_audit add constraint admin_audit_action_check check (action in (
  'ban', 'unban', 'sign_out', 'delete', 'view_brand_users', 'view_brand', 'view_brand_answers', 'view_brand_funnel',
  'view_brand_raters'));

-- One person's raters, as the person sees them: each link's state and what the raters said, pooled. Never a token,
-- one rater's answer or an answer's time. Gated as every admin_* function is, and audited against the person.
create function public.admin_brand_raters(target uuid) returns jsonb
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
    'links', public.brand_rater_links(u.id),
    'results', public.brand_rater_aggregate(u.id))
  into result
  from auth.users u where u.id = admin_brand_raters.target;

  insert into public.admin_audit (actor, action, target)
  values ((select auth.uid()), 'view_brand_raters', admin_brand_raters.target);
  return result;
end;
$$;

revoke execute on function public.admin_brand_raters(uuid) from public, anon;
grant execute on function public.admin_brand_raters(uuid) to authenticated;
