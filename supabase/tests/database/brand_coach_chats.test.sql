-- Xomoni's chats (#748, ADR-0072): a person starts, reads, renames and deletes their own chats, and nobody else's; a
-- message goes only into a chat of their own; a chat's messages go with it; a new message moves its chat to the top of
-- the history; a person writes a chat's title and nothing else of it. Run with `supabase test db`.
begin;
select plan(14);

insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-4000-b000-0000000000c1', 'ana@coach-chats.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000000c2', 'bo@coach-chats.test.xomoni.com', 'authenticated', 'authenticated');

-- Claims for `who`, signed in a minute ago without an authenticator app.
create function pg_temp.session(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', who, 'role', 'authenticated', 'aal', 'aal1',
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint - 60))
  )::text, true);
end $$;
grant execute on function pg_temp.session(text) to authenticated;

-- Bo's chat, with one message, made as the website makes them.
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000000c2');
insert into public.brand_coach_conversations (title) values ('bo-chat');
insert into public.brand_coach_messages (role, content, in_domain, conversation_id)
select 'user', 'bo-asks', true, c.id from public.brand_coach_conversations c;
reset role;
create temp table bo_chat as select id from public.brand_coach_conversations where title = 'bo-chat';
grant select on bo_chat to authenticated;

-- ── Ana's own ───────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000000c1');
select lives_ok($$ insert into public.brand_coach_conversations (title) values ('ana-first') $$, 'Ana starts a chat');
select is((select array_agg(title) from public.brand_coach_conversations), array['ana-first'],
  'and sees hers alone, never Bo''s');
select is((select user_id::text from public.brand_coach_conversations), '00000000-0000-4000-b000-0000000000c1',
  'which is hers by her session');
select lives_ok(
  $$ insert into public.brand_coach_messages (role, content, in_domain, conversation_id)
     select 'user', 'ana-asks', true, c.id from public.brand_coach_conversations c $$,
  'she adds a message to it');
select throws_ok(
  $$ insert into public.brand_coach_messages (role, content, in_domain, conversation_id)
     select 'user', 'ana-into-bo', true, id from bo_chat $$,
  '42501', null, 'but never to Bo''s chat');
select throws_ok(
  $$ insert into public.brand_coach_conversations (title, user_id)
     values ('as-bo', '00000000-0000-4000-b000-0000000000c2') $$,
  '42501', null, 'nor starts one as Bo: only a title is hers to write');
select throws_ok(
  $$ update public.brand_coach_conversations set updated_at = now() - interval '1 day' $$,
  '42501', null, 'nor sets a chat''s times');
select lives_ok($$ update public.brand_coach_conversations set title = 'ana-renamed' $$, 'she renames her chat');
select is((select title from public.brand_coach_conversations), 'ana-renamed', 'which keeps the new title');
update public.brand_coach_conversations set title = 'ana-into-bo' where id = (select id from bo_chat);
delete from public.brand_coach_conversations where id = (select id from bo_chat);
reset role;
select is((select title from public.brand_coach_conversations where id = (select id from bo_chat)), 'bo-chat',
  'Bo''s chat is neither renamed nor deleted by her');

-- ── A new message moves its chat to the top ─────────────────────────────────────────────────────
update public.brand_coach_conversations set updated_at = now() - interval '2 days' where title = 'ana-renamed';
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000000c1');
insert into public.brand_coach_messages (role, content, in_domain, conversation_id)
select 'assistant', 'ana-answer', null, c.id from public.brand_coach_conversations c;
select ok((select updated_at > now() - interval '1 minute' from public.brand_coach_conversations),
  'her chat is touched by the message added to it');

-- ── Deleting a chat ─────────────────────────────────────────────────────────────────────────────
select lives_ok($$ delete from public.brand_coach_conversations $$, 'she deletes her chat');
select is((select count(*)::integer from public.brand_coach_messages), 0, 'and its messages go with it');
reset role;
select is((select count(*)::integer from public.brand_coach_messages where conversation_id = (select id from bo_chat)),
  1, 'while Bo''s stay');

select * from finish();
rollback;
