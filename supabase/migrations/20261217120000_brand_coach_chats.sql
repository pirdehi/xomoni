-- Xomoni, the brand agent (#748): the brand coach's one conversation becomes chats, as the founder asked on 2026-12-17
-- (ADR-0072). A person keeps any number of chats, each with its title and its own memory: the agent reads only the
-- chat's own messages as its history. Additive and backward compatible: a message without a chat is still allowed (the
-- website before this always wrote one conversation), and each person's earlier messages move into one chat of their
-- own, "Earlier chat".

-- ── The chats ────────────────────────────────────────────────────────────────────────────────────
create table public.brand_coach_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The first question's words, cut short by the website (`domain/coach-chats.ts`), or what the person renames it to.
  title text not null check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  -- When its last message was added: the history's order, newest first.
  updated_at timestamptz not null default now()
);

create index brand_coach_conversations_user on public.brand_coach_conversations (user_id, updated_at desc);

alter table public.brand_coach_conversations enable row level security;

create policy "People read their own chats" on public.brand_coach_conversations
  for select to authenticated using (user_id = (select auth.uid()));
create policy "People start their own chats" on public.brand_coach_conversations
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "People rename their own chats" on public.brand_coach_conversations
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "People delete their own chats" on public.brand_coach_conversations
  for delete to authenticated using (user_id = (select auth.uid()));
create policy "Accounts with an authenticator app need aal2" on public.brand_coach_conversations
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

-- Only what a person types, by name (#149): the title. Never the owner or the times.
grant select, delete on public.brand_coach_conversations to authenticated;
grant insert (title), update (title) on public.brand_coach_conversations to authenticated;
grant all on public.brand_coach_conversations to service_role;

-- ── Each message in its chat ─────────────────────────────────────────────────────────────────────
alter table public.brand_coach_messages
  add column conversation_id uuid references public.brand_coach_conversations (id) on delete cascade;

create index brand_coach_messages_conversation on public.brand_coach_messages (conversation_id, created_at);

-- A message goes only into a chat of the person's own (or none, as before this).
drop policy "People add to their own coach messages" on public.brand_coach_messages;
create policy "People add to their own coach messages" on public.brand_coach_messages
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and (conversation_id is null or exists (
      select 1 from public.brand_coach_conversations c
      where c.id = conversation_id and c.user_id = (select auth.uid()))));

grant insert (conversation_id) on public.brand_coach_messages to authenticated;

-- A message added to a chat moves it to the top of the history. As its owner wrote the message, the chat is theirs.
create function public.brand_coach_touch_conversation() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.conversation_id is not null then
    update public.brand_coach_conversations c set updated_at = now()
    where c.id = new.conversation_id and c.user_id = new.user_id;
  end if;
  return new;
end;
$$;

revoke all on function public.brand_coach_touch_conversation() from public;

create trigger brand_coach_messages_touch_conversation after insert on public.brand_coach_messages
  for each row execute function public.brand_coach_touch_conversation();

-- ── Earlier messages: one chat per person ────────────────────────────────────────────────────────
with earlier as (
  select m.user_id, min(m.created_at) as first_at, max(m.created_at) as last_at
  from public.brand_coach_messages m
  where m.conversation_id is null
  group by m.user_id
), made as (
  insert into public.brand_coach_conversations (user_id, title, created_at, updated_at)
  select e.user_id, 'Earlier chat', e.first_at, e.last_at from earlier e
  returning id, user_id
)
update public.brand_coach_messages m set conversation_id = made.id
from made
where m.user_id = made.user_id and m.conversation_id is null;

-- ── The person's own data: delete and export, now with the chats ─────────────────────────────────
-- As 20261214120000_brand_report_narratives.sql's, and the chats (their messages go first, and with them by cascade).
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
  delete from public.brand_report_narratives n where n.user_id = caller;
  delete from public.brand_test_sessions s where s.user_id = caller;
  delete from public.brand_books b where b.user_id = caller;
  delete from public.brand_interview_turns t where t.user_id = caller;
  delete from public.brand_analyses a where a.user_id = caller;
  delete from public.brand_coach_messages m where m.user_id = caller;
  delete from public.brand_coach_conversations c where c.user_id = caller;
  delete from public.brand_events e where e.user_id = caller;
  delete from public.brand_ai_usage u where u.user_id = caller;
  delete from public.brand_consents c where c.user_id = caller;
  delete from public.brand_profiles p where p.user_id = caller;
  delete from public.my_cloud_sessions c where c.user_id = caller;
  delete from public.my_cloud_unlocks u where u.user_id = caller;
end;
$$;

-- As 20261214120000_brand_report_narratives.sql's, each coach message with its chat, and `coach_chats`: each chat with
-- its title and times (oldest first).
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
          'conversation_id', m.conversation_id, 'created_at', m.created_at)
        order by m.created_at, m.id)
      from public.brand_coach_messages m where m.user_id = caller), '[]'::jsonb),
    'coach_chats', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'created_at', c.created_at,
          'updated_at', c.updated_at)
        order by c.created_at, c.id)
      from public.brand_coach_conversations c where c.user_id = caller), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('kind', e.kind, 'detail', e.detail, 'created_at', e.created_at)
        order by e.created_at, e.id)
      from public.brand_events e where e.user_id = caller), '[]'::jsonb),
    'ai_usage', coalesce((
      select jsonb_agg(jsonb_build_object('purpose', u.purpose, 'model', u.model, 'tokens_in', u.tokens_in,
          'tokens_out', u.tokens_out, 'ms', u.ms, 'ok', u.ok, 'created_at', u.created_at)
        order by u.created_at, u.id)
      from public.brand_ai_usage u where u.user_id = caller), '[]'::jsonb),
    'report_narratives', coalesce((
      select jsonb_agg(jsonb_build_object('test', i.key, 'session_id', n.session_id, 'level', n.level,
          'content', n.content, 'model', n.model, 'prompt_version', n.prompt_version, 'created_at', n.created_at,
          'updated_at', n.updated_at)
        order by n.created_at, n.session_id, n.level)
      from public.brand_report_narratives n
      join public.brand_test_sessions s on s.id = n.session_id
      join public.brand_instruments i on i.id = s.instrument_id
      where n.user_id = caller), '[]'::jsonb),
    'raters', jsonb_build_object(
      'links', public.brand_rater_links(caller),
      'rounds', coalesce((
        select jsonb_agg(jsonb_build_object('opened_at', r.opened_at, 'closed_at', r.closed_at)
          order by r.seq)
        from public.brand_rater_rounds r where r.user_id = caller), '[]'::jsonb),
      'results', public.brand_rater_aggregate(caller)));
end;
$$;
