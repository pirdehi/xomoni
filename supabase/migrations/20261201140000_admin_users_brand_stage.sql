-- The console's users list shows each account's brand stage and its last brand activity, and keeps one stage (#545,
-- ADR-0050). `admin_users` takes a `stage` (the accounts at that stage; one that never started is at `signed_up`),
-- returns `stage` and `brand_activity_at` with each row, and sorts by `brand_activity_at` too. A stage is a person's
-- brand data, so each call now writes `view_brand_users` to `admin_audit` in the same transaction, as
-- `admin_brand_users` does; the list was a read the log never saw. Doing it in the one function keeps the console's
-- search, sorts, pages and columns in one call, instead of two lists the website would have to stitch page by page.
--
-- The last brand activity (a change of the profile, an event, an answer, an interview or coach message) is
-- `brand_last_activity`, which only the database's own functions call.

create function public.brand_last_activity(target uuid) returns timestamptz
language sql
stable
set search_path = ''
as $$
  select greatest(
    (select p.updated_at from public.brand_profiles p where p.user_id = brand_last_activity.target),
    (select max(e.created_at) from public.brand_events e where e.user_id = brand_last_activity.target),
    (select max(a.answered_at) from public.brand_test_answers a
       join public.brand_test_sessions s on s.id = a.session_id where s.user_id = brand_last_activity.target),
    (select max(t.created_at) from public.brand_interview_turns t where t.user_id = brand_last_activity.target),
    (select max(m.created_at) from public.brand_coach_messages m where m.user_id = brand_last_activity.target))
$$;

revoke execute on function public.brand_last_activity(uuid) from public, anon, authenticated;

-- A new argument is a new function to Postgres: the old one goes, and the same grants come back.
drop function public.admin_users(text, text, boolean, integer, integer);

create function public.admin_users(
  search text default null,
  sort text default 'created_at',
  descending boolean default true,
  page_size integer default 25,
  page_index integer default 0,
  stage text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  pattern text;
  down boolean := coalesce(admin_users.descending, true);
  skip bigint;
  result jsonb;
begin
  if not coalesce(public.is_superadmin() and public.mfa_satisfied(), false) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if admin_users.sort is null or admin_users.sort not in (
       'created_at', 'last_sign_in_at', 'email', 'devices', 'last_seen_at', 'brand_activity_at') then
    raise exception 'Sort by created_at, last_sign_in_at, email, devices, last_seen_at or brand_activity_at.'
      using errcode = '22023';
  end if;
  if admin_users.stage is not null and not (admin_users.stage = any (public.brand_stages())) then
    raise exception 'No such stage.' using errcode = '22023';
  end if;
  if admin_users.page_size is null or admin_users.page_size not between 1 and 100 then
    raise exception 'A page holds 1 to 100 accounts.' using errcode = '22023';
  end if;
  if admin_users.page_index is null or admin_users.page_index < 0 then
    raise exception 'Pages are numbered from 0.' using errcode = '22023';
  end if;
  if coalesce(admin_users.search, '') <> '' then
    pattern := '%' || replace(replace(replace(admin_users.search, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  skip := admin_users.page_size::bigint * admin_users.page_index;

  with matching as (
    select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at, u.banned_until,
      coalesce(d.devices, 0) as devices, d.last_seen_at, coalesce(p.stage, 'signed_up') as brand_stage,
      -- Only a sort by it needs every account's; the page's rows read their own below.
      case when admin_users.sort = 'brand_activity_at' then public.brand_last_activity(u.id) end as brand_activity_at
    from auth.users u
    left join (
      select v.user_id, count(*)::integer as devices, max(v.last_seen_at) as last_seen_at
      from public.devices v group by v.user_id) d on d.user_id = u.id
    left join public.brand_profiles p on p.user_id = u.id
    where (pattern is null or u.email ilike pattern)
      and (admin_users.stage is null or coalesce(p.stage, 'signed_up') = admin_users.stage)
  ),
  ranked as (
    select m.*, row_number() over (order by
      case when admin_users.sort = 'created_at' and not down then m.created_at end asc nulls last,
      case when admin_users.sort = 'created_at' and down then m.created_at end desc nulls last,
      case when admin_users.sort = 'last_sign_in_at' and not down then m.last_sign_in_at end asc nulls last,
      case when admin_users.sort = 'last_sign_in_at' and down then m.last_sign_in_at end desc nulls last,
      case when admin_users.sort = 'email' and not down then m.email end asc nulls last,
      case when admin_users.sort = 'email' and down then m.email end desc nulls last,
      case when admin_users.sort = 'devices' and not down then m.devices end asc nulls last,
      case when admin_users.sort = 'devices' and down then m.devices end desc nulls last,
      case when admin_users.sort = 'last_seen_at' and not down then m.last_seen_at end asc nulls last,
      case when admin_users.sort = 'last_seen_at' and down then m.last_seen_at end desc nulls last,
      case when admin_users.sort = 'brand_activity_at' and not down then m.brand_activity_at end asc nulls last,
      case when admin_users.sort = 'brand_activity_at' and down then m.brand_activity_at end desc nulls last,
      m.id) as place
    from matching m
  )
  select jsonb_build_object(
    'total', (select count(*)::integer from matching),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', r.id,
          'email', r.email,
          'created_at', r.created_at,
          'last_sign_in_at', r.last_sign_in_at,
          'confirmed', r.email_confirmed_at is not null,
          'providers', coalesce((
            select jsonb_agg(p.provider order by p.provider)
            from (select distinct i.provider from auth.identities i where i.user_id = r.id) p), '[]'::jsonb),
          'mfa', exists (select 1 from auth.mfa_factors f where f.user_id = r.id and f.status = 'verified'),
          'banned', coalesce(r.banned_until > now(), false),
          'superadmin', exists (select 1 from public.app_admins a where a.user_id = r.id and a.role = 'superadmin'),
          'devices', r.devices,
          'last_seen_at', r.last_seen_at,
          'jobs', (select count(*)::integer from public.jobs j where j.user_id = r.id),
          'tier', public.entitlement_of(r.id) ->> 'tier',
          'stage', r.brand_stage,
          'brand_activity_at', coalesce(r.brand_activity_at, public.brand_last_activity(r.id)))
        order by r.place)
      from ranked r
      where r.place > skip and r.place <= skip + admin_users.page_size), '[]'::jsonb))
  into result;

  insert into public.admin_audit (actor, action, detail)
  values ((select auth.uid()), 'view_brand_users', jsonb_strip_nulls(jsonb_build_object(
    'search', nullif(admin_users.search, ''), 'stage', admin_users.stage, 'page_index', admin_users.page_index)));
  return result;
end;
$$;

revoke execute on function public.admin_users(text, text, boolean, integer, integer, text) from public, anon;
grant execute on function public.admin_users(text, text, boolean, integer, integer, text) to authenticated;
