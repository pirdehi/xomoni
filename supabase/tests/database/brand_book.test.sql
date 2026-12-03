-- The brand book and what the brand AI makes (#539, ADR-0050): a book's twenty sections are generated one job each,
-- and only a section in the blocks' shape (apps/web/src/modules/brand/domain/blocks.ts) is kept; the twenty become a
-- version, every edit and restore another, all kept; the analyses are kept, each one; the AI usage log counts the
-- day's calls. Each moves the stage forward, and only on the person's own book. Run with `supabase test db`.
begin;
select plan(76);

-- Dee makes a book; Eli tries to touch it; Fay has her analyses made.
insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-4000-b000-0000000004a1', 'dee@brand-book.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000004a2', 'eli@brand-book.test.xomoni.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-b000-0000000004a3', 'fay@brand-book.test.xomoni.com', 'authenticated', 'authenticated');

create function pg_temp.session(who text, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated', 'aal', aal)::text,
    true);
end $$;
create function pg_temp.hint_of(statement text) returns text language plpgsql as $$
declare
  found text;
begin
  execute statement;
  return null;
exception when others then
  get stacked diagnostics found = pg_exception_hint;
  return found;
end $$;
grant execute on function pg_temp.session(text, text), pg_temp.hint_of(text) to authenticated;

-- A section in the blocks' shape for each key, and the twenty as a book, made as the owner (who may read the list).
create temporary table fixtures (name text primary key, body jsonb) on commit drop;
grant all on fixtures to authenticated;
insert into fixtures
select 'section:' || k, jsonb_build_object('key', k, 'title', 'About ' || k, 'blocks', jsonb_build_array(
  jsonb_build_object('type', 'heading', 'text', 'On ' || k),
  jsonb_build_object('type', 'paragraph', 'text', 'Plain text, <b>never</b> HTML.'),
  jsonb_build_object('type', 'list', 'items', jsonb_build_array('One', 'Two')),
  jsonb_build_object('type', 'quote', 'text', 'Know thyself.', 'by', 'Delphi'),
  jsonb_build_object('type', 'quote', 'text', 'Unattributed.'),
  jsonb_build_object('type', 'pairs', 'items', jsonb_build_array(jsonb_build_object('label', 'Tone', 'value', 'Warm'))),
  jsonb_build_object('type', 'swatches', 'items', jsonb_build_array(jsonb_build_object('name', 'Ink', 'hex', '#1a2B3c')))))
from unnest(public.brand_book_section_keys()) k;
insert into fixtures
select 'book', jsonb_agg(f.body order by n)
from unnest(public.brand_book_section_keys()) with ordinality as x (k, n)
join fixtures f on f.name = 'section:' || x.k;
create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

-- ── The section keys are book.ts's ───────────────────────────────────────────────────────────────
select is(public.brand_book_section_keys(),
  array['cover', 'at-a-glance', 'story', 'primary-archetype', 'secondary-archetype', 'personality', 'values',
    'strengths', 'identity-prism', 'audience', 'positioning', 'promise-proof', 'pillars', 'voice', 'messages', 'bios',
    'visual', 'channels', 'plan-90', 'guardrails'],
  'the twenty sections, in order');
select ok(public.brand_valid_book((select body from fixtures where name = 'book')), 'the fixture book is valid');

-- The blocks' shape and limits, as blocks.ts has them.
select ok(not public.brand_valid_section(jsonb_set((select body from fixtures where name = 'section:voice'),
  '{blocks}', (select jsonb_agg(jsonb_build_object('type', 'paragraph', 'text', 'P.')) from generate_series(1, 41)))),
  'at most 40 blocks');
select ok(public.brand_valid_section(jsonb_set((select body from fixtures where name = 'section:voice'),
  '{blocks}', '[]')), 'and none is fine');
select ok(not public.brand_valid_section(jsonb_build_object('key', 'voice', 'title', 'V', 'blocks',
  jsonb_build_array(jsonb_build_object('type', 'paragraph', 'text', repeat('x', 2001))))), 'a text of at most 2,000');
select ok(public.brand_valid_section(jsonb_build_object('key', 'voice', 'title', 'V', 'blocks',
  jsonb_build_array(jsonb_build_object('type', 'paragraph', 'text', repeat('🦉', 2000))))),
  'counted in characters');
select ok(not public.brand_valid_section(jsonb_build_object('key', 'voice', 'title', 'V', 'blocks',
  jsonb_build_array(jsonb_build_object('type', 'list', 'items',
    (select jsonb_agg('x'::text) from generate_series(1, 31)))))), 'a list of at most 30');
select ok(not public.brand_valid_section(jsonb_build_object('key', 'voice', 'title', 'V', 'blocks',
  jsonb_build_array(jsonb_build_object('type', 'list', 'items', '[]'::jsonb)))), 'and at least one');
select ok(not public.brand_valid_section(jsonb_build_object('key', 'voice', 'title', 'V', 'blocks',
  jsonb_build_array(jsonb_build_object('type', 'html', 'text', '<b>x</b>')))), 'no other kind of block');
select ok(not public.brand_valid_section(jsonb_build_object('key', 'voice', 'title', 'V', 'blocks',
  jsonb_build_array(jsonb_build_object('type', 'paragraph', 'text', 'x', 'html', '<b>x</b>')))),
  'no other field in a block');
select ok(not public.brand_valid_section(jsonb_build_object('key', 'voice', 'title', 'V', 'blocks',
  jsonb_build_array(jsonb_build_object('type', 'swatches', 'items',
    jsonb_build_array(jsonb_build_object('name', 'Red', 'hex', 'red')))))), 'a colour is #RRGGBB');
select ok(not public.brand_valid_section(jsonb_build_object('key', 'voice', 'title', 'V', 'blocks',
  jsonb_build_array(jsonb_build_object('type', 'pairs', 'items',
    jsonb_build_array(jsonb_build_object('label', 'Tone', 'value', '  ')))))), 'no blank text');
select ok(not public.brand_valid_section(jsonb_build_object('key', 'voice', 'title', 'V', 'blocks',
  jsonb_build_array(jsonb_build_object('type', 'quote', 'text', 'Q', 'by', '')))), 'not even an attribution');
select ok(not public.brand_valid_section(jsonb_build_object('key', 'appendix', 'title', 'A', 'blocks', '[]'::jsonb)),
  'no other section');
select ok(not public.brand_valid_section(jsonb_build_object('key', 'voice', 'title', ' ', 'blocks', '[]'::jsonb)),
  'and a title that isn''t blank');
-- The typography block (#566): a heading font and a body font, each one of fonts.ts's list, with an optional why.
select is(public.brand_book_fonts(),
  array['Playfair Display', 'EB Garamond', 'Lora', 'Merriweather', 'Source Serif 4', 'Inter', 'Source Sans 3',
    'IBM Plex Sans', 'Work Sans', 'Manrope', 'Montserrat', 'Nunito', 'Fraunces', 'Space Grotesk', 'Oswald'],
  'the fifteen fonts, as fonts.ts lists them');
create function pg_temp.typography(heading jsonb, body jsonb, extra jsonb default '{}') returns jsonb
language sql immutable as $$
  select jsonb_build_object('key', 'visual', 'title', 'V', 'blocks',
    jsonb_build_array(jsonb_build_object('type', 'typography', 'heading', heading, 'body', body) || extra))
$$;
select ok(public.brand_valid_section(pg_temp.typography('{"font": "Fraunces", "why": "Soft and crafted."}',
  '{"font": "Inter"}')), 'a typography block of two listed fonts, the why optional');
select ok(not public.brand_valid_section(pg_temp.typography('{"font": "Comic Sans"}', '{"font": "Inter"}')),
  'no font outside the list');
select ok(not public.brand_valid_section(pg_temp.typography('{"font": "inter"}', '{"font": "Inter"}')),
  'named exactly as listed');
select ok(not public.brand_valid_section(pg_temp.typography('{"font": "Inter; background: url(x)"}',
  '{"font": "Inter"}')), 'never a CSS value');
select ok(not public.brand_valid_section(pg_temp.typography('{}', '{"font": "Inter"}')), 'each role names its font');
select ok(not public.brand_valid_section(pg_temp.typography('"Inter"', '{"font": "Inter"}')), 'as an object');
select ok(not public.brand_valid_section(pg_temp.typography('{"font": "Inter", "css": "x"}', '{"font": "Inter"}')),
  'with no other field in a role');
select ok(not public.brand_valid_section(pg_temp.typography('{"font": "Inter"}', '{"font": "Inter"}',
  '{"style": "x"}')), 'nor in the block');
select ok(not public.brand_valid_section(jsonb_build_object('key', 'visual', 'title', 'V', 'blocks',
  jsonb_build_array(jsonb_build_object('type', 'typography', 'heading', '{"font": "Inter"}'::jsonb)))),
  'and both roles');
select ok(not public.brand_valid_section(pg_temp.typography(
  jsonb_build_object('font', 'Inter', 'why', repeat('x', 2001)), '{"font": "Inter"}')),
  'a why of at most 2,000 characters');
select ok(not public.brand_valid_book(jsonb_path_query_array((select body from fixtures where name = 'book'), '$[1 to last]')),
  'a book has all twenty sections');

-- ── Dee's book ───────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.session('00000000-0000-4000-b000-0000000004a1', 'aal1');
insert into public.brand_books default values;
insert into ids select 'book', id from public.brand_books;
select is((select title from public.brand_books), 'My brand book', 'Dee starts her book');
select lives_ok(format($$ select public.brand_queue_book(%L) $$, (select id from ids where name = 'book')),
  'and queues its twenty sections');
select is((select count(*)::integer from public.brand_book_sections_jobs where status = 'queued' and attempts = 0), 20,
  'a job each, queued, none tried');
select is((select stage from public.brand_profiles), 'signed_up', 'queueing is on the timeline, not a stage');

select lives_ok(format($$ select public.brand_update_section_job(%L, 'cover', 'running') $$,
  (select id from ids where name = 'book')), 'a section runs');
select is((select attempts from public.brand_book_sections_jobs where section_key = 'cover'), 1, 'counting the attempt');
select is(pg_temp.hint_of(format($$ select public.brand_update_section_job(%L, 'cover', 'done', %L) $$,
  (select id from ids where name = 'book'), (select body from fixtures where name = 'section:story'))),
  'invalid_section', 'another section than its own isn''t kept');
select is(pg_temp.hint_of(format($$ select public.brand_update_section_job(%L, 'cover', 'done',
  '{"key": "cover", "title": "C", "blocks": [{"type": "html", "text": "<script>"}]}') $$,
  (select id from ids where name = 'book'))), 'invalid_section', 'nor one that isn''t in the blocks'' shape');
select throws_ok(format($$ select public.brand_update_section_job(%L, 'cover', 'failed', null, ' ') $$,
  (select id from ids where name = 'book')), '22023', null, 'a failure says why');
select lives_ok(format($$ select public.brand_update_section_job(%L, 'cover', 'failed', null, 'Invalid JSON twice.') $$,
  (select id from ids where name = 'book')), 'and is kept with its reason');
select lives_ok(format($$ select public.brand_update_section_job(%L, 'cover', 'running') $$,
  (select id from ids where name = 'book')), 'a failed section runs again');
select is((select jsonb_build_object('attempts', attempts, 'error', error) from public.brand_book_sections_jobs
           where section_key = 'cover'), '{"attempts": 2, "error": null}'::jsonb, 'as its second attempt');
select lives_ok(format($$ select public.brand_update_section_job(%L, 'cover', 'done', %L) $$,
  (select id from ids where name = 'book'), (select body from fixtures where name = 'section:cover')),
  'and is done with its section');
select is(pg_temp.hint_of(format($$ select public.brand_update_section_job(%L, 'cover', 'running') $$,
  (select id from ids where name = 'book'))), 'bad_transition', 'a done section doesn''t run again');
select is(pg_temp.hint_of(format($$ select public.brand_update_section_job(%L, 'story', 'done', %L) $$,
  (select id from ids where name = 'book'), (select body from fixtures where name = 'section:story'))),
  'bad_transition', 'a queued one isn''t done before it runs');
select is(pg_temp.hint_of(format($$ select public.brand_update_section_job(%L, 'story', 'failed', null, 'x') $$,
  (select id from ids where name = 'book'))), 'bad_transition', 'nor fails');
select is(pg_temp.hint_of(format($$ select public.brand_update_section_job(%L, 'story', 'queued') $$,
  (select id from ids where name = 'book'))), 'bad_transition', 'and a job isn''t queued one by one');
select throws_ok(format($$ select public.brand_update_section_job(%L, 'appendix', 'running') $$,
  (select id from ids where name = 'book')), 'P0002', null, 'a section that isn''t queued');
select is(pg_temp.hint_of(format($$ select public.brand_finish_book(%L) $$, (select id from ids where name = 'book'))),
  'sections_pending', 'the book isn''t finished while sections are pending');

do $$
declare
  section_key text;
begin
  for section_key in select k from unnest(array['at-a-glance', 'story', 'primary-archetype', 'secondary-archetype',
    'personality', 'values', 'strengths', 'identity-prism', 'audience', 'positioning', 'promise-proof', 'pillars',
    'voice', 'messages', 'bios', 'visual', 'channels', 'plan-90', 'guardrails']) k loop
    perform public.brand_update_section_job((select id from ids where name = 'book'), section_key, 'running');
    perform public.brand_update_section_job((select id from ids where name = 'book'), section_key, 'done',
      (select body from fixtures where name = 'section:' || section_key));
  end loop;
end $$;
insert into ids values ('generated', public.brand_finish_book((select id from ids where name = 'book')));
select is((select sections from public.brand_book_versions where id = (select id from ids where name = 'generated')),
  (select body from fixtures where name = 'book'), 'the twenty sections become a version, in the book''s order');
select is((select source from public.brand_book_versions where id = (select id from ids where name = 'generated')),
  'generated', 'a generated one');
select is((select current_version_id from public.brand_books), (select id from ids where name = 'generated'),
  'which the book shows');
select is((select stage from public.brand_profiles), 'book_ready', 'Dee''s book is ready');

select is(pg_temp.hint_of(format($$ select public.brand_save_book_version(%L, %L) $$,
  (select id from ids where name = 'book'),
  jsonb_path_query_array((select body from fixtures where name = 'book'), '$[1 to last]'))), 'invalid_book',
  'an edit is saved only as a whole book');
insert into ids values ('edited', public.brand_save_book_version((select id from ids where name = 'book'),
  jsonb_set((select body from fixtures where name = 'book'), '{0,title}', '"Dee''s brand"')));
select is((select sections -> 0 ->> 'title' from public.brand_book_versions
           where id = (select id from ids where name = 'edited')), 'Dee''s brand', 'her edit is a new version');
select is((select current_version_id from public.brand_books), (select id from ids where name = 'edited'),
  'shown');
select is((select stage from public.brand_profiles), 'book_edited', 'and she is at the last stage');
insert into ids values ('restored',
  public.brand_restore_book_version((select id from ids where name = 'generated')));
select is(
  (select jsonb_build_object('source', source, 'same', sections = (select body from fixtures where name = 'book'))
   from public.brand_book_versions where id = (select id from ids where name = 'restored')),
  '{"source": "restored", "same": true}'::jsonb, 'restoring the generated version makes a copy of it');
select is((select count(*)::integer from public.brand_book_versions), 3, 'and every version is kept');
select is((select detail ->> 'from' from public.brand_events where kind = 'book_restored'),
  (select id::text from ids where name = 'generated'), 'the timeline says which one');
select is(public.brand_record_event('book_exported', '{"format": "pdf"}'), 'book_edited',
  'exporting is reported, and stays at the last stage');
select lives_ok(format($$ select public.brand_queue_book(%L) $$, (select id from ids where name = 'book')),
  'queueing the book again');
select is((select count(*)::integer from public.brand_book_sections_jobs
           where status = 'queued' and attempts = 0 and section is null and error is null), 20,
  'starts every section afresh');

-- ── Eli can't touch Dee's book ───────────────────────────────────────────────────────────────────
select pg_temp.session('00000000-0000-4000-b000-0000000004a2', 'aal1');
select throws_ok(format($$ select public.brand_queue_book(%L) $$, (select id from ids where name = 'book')), 'P0002',
  'No such brand book.', 'Eli can''t queue Dee''s book');
select throws_ok(format($$ select public.brand_update_section_job(%L, 'cover', 'running') $$,
  (select id from ids where name = 'book')), 'P0002', null, 'nor run its sections');
select throws_ok(format($$ select public.brand_save_book_version(%L, %L) $$, (select id from ids where name = 'book'),
  (select body from fixtures where name = 'book')), 'P0002', null, 'nor save a version of it');
select throws_ok(format($$ select public.brand_restore_book_version(%L) $$, (select id from ids where name = 'edited')),
  'P0002', null, 'nor restore one');

-- ── Analyses and the AI usage log ────────────────────────────────────────────────────────────────
select pg_temp.session('00000000-0000-4000-b000-0000000004a3', 'aal1');
select throws_ok($$ select public.brand_save_analysis('horoscope', '{}', '{}', 'glm-4.7-flash', 1) $$, '22023', null,
  'an analysis is one of the three');
select ok(public.brand_save_analysis('archetype', '{"scores": {}}', '{"blocks": []}', 'glm-4.7-flash', 3) is not null
  and public.brand_save_analysis('personality', '{}', '[]', 'glm-4.7-flash', 2) is not null,
  'Fay''s first two analyses are kept');
select is((select stage from public.brand_profiles), 'signed_up', 'two of three don''t make her analysed');
select ok(public.brand_save_analysis('professional', '{}', '{"blocks": []}', 'glm-4.7-flash', 1) is not null
  and public.brand_save_analysis('archetype', '{}', '{"blocks": ["again"]}', 'glm-4.7-flash', 4) is not null,
  'the third, and a regenerated first');
select is((select stage from public.brand_profiles), 'analysed', 'all three make her analysed');
select is(
  (select jsonb_build_object('analyses', (select count(*) from public.brand_analyses),
     'saved', (select count(*) from public.brand_events where kind = 'analysis_saved'),
     'analysed', (select count(*) from public.brand_events where kind = 'analysed'))),
  '{"analyses": 4, "saved": 4, "analysed": 1}'::jsonb, 'every analysis is kept and recorded; "analysed" once');

select is(public.brand_log_ai_usage('analysis.archetype', 'glm-4.7-flash', 1200, 800, 2100, true), 1,
  'a call to the AI is logged, the first of the day');
select is(public.brand_log_ai_usage('book.cover', 'glm-4.7-flash', 0, 0, 30000, false), 2,
  'a failed one counts too');
select throws_ok($$ select public.brand_log_ai_usage('Book Cover!', 'glm', 0, 0, 0, true) $$, '23514', null,
  'a purpose is a key');
select throws_ok($$ select public.brand_log_ai_usage('coach', 'glm', -1, 0, 0, true) $$, '23514', null,
  'and tokens never go below zero');
reset role;
insert into public.brand_ai_usage (user_id, purpose, model, tokens_in, tokens_out, ms, ok, created_at)
values ('00000000-0000-4000-b000-0000000004a3', 'coach', 'glm-4.7-flash', 1, 1, 1, true,
  (now() at time zone 'utc')::date::timestamp at time zone 'utc' - interval '1 second');
set local role authenticated;
select is(public.brand_ai_calls_today(), 2, 'yesterday''s calls, in UTC, don''t count today');
select pg_temp.session('00000000-0000-4000-b000-0000000004a2', 'aal1');
select is(public.brand_ai_calls_today(), 0, 'and nobody else''s do');

select * from finish();
rollback;
