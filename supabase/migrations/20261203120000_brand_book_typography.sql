-- The brand book's typography block (#566): a heading font and a body font, each named from the curated list of
-- fifteen open-licensed families the website self-hosts (apps/web/src/modules/brand/domain/fonts.ts), with an optional
-- note on why it fits. `brand_book_fonts()` is that list, which `fonts.test.ts` and `brand_book.test.sql` pin to the
-- website's; `brand_valid_section` now takes the seventh kind of block, `{ type: 'typography', heading: { font, why? },
-- body: { font, why? } }`, and refuses any other font, field or shape, as blocks.ts does. Every block it took before,
-- it still takes, so every stored book stays valid.

-- The fonts a typography block may name, exactly as listed (fonts.ts).
create function public.brand_book_fonts() returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['Playfair Display', 'EB Garamond', 'Lora', 'Merriweather', 'Source Serif 4', 'Inter', 'Source Sans 3',
    'IBM Plex Sans', 'Work Sans', 'Manrope', 'Montserrat', 'Nunito', 'Fraunces', 'Space Grotesk', 'Oswald']
$$;

revoke execute on function public.brand_book_fonts() from public, anon, authenticated;

-- Whether `section` is one section of the brand book in blocks.ts's shape, within the contract's limits: its key (and
-- `expected`, when given), a title of 1 to 200 characters, at most 40 blocks of the seven kinds, each text 1 to 2,000
-- characters and not blank, each list 1 to 30 items, each colour #RRGGBB, each font one of `brand_book_fonts()`, and
-- no other field.
create or replace function public.brand_valid_section(section jsonb, expected text default null) returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  block jsonb;
  entry jsonb;
  part text;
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
      when 'typography' then
        if (select array_agg(k order by k) from jsonb_object_keys(block) k) <> array['body', 'heading', 'type'] then
          return false;
        end if;
        -- Each role: an object of `font` (one of the list) and, optionally, `why`; an empty object is no role.
        foreach part in array array['heading', 'body'] loop
          entry := block -> part;
          if jsonb_typeof(entry) is distinct from 'object'
             or not coalesce((select array_agg(k order by k) from jsonb_object_keys(entry) k) <@ array['font', 'why'],
               false)
             or jsonb_typeof(entry -> 'font') is distinct from 'string'
             or not coalesce(entry ->> 'font' = any (public.brand_book_fonts()), false)
             or (entry ? 'why' and not public.brand_valid_text(entry -> 'why')) then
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

revoke execute on function public.brand_valid_section(jsonb, text) from public, anon, authenticated;
