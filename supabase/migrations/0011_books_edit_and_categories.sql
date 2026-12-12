-- Bookkeeping (/dashboard/k-books): correcting an expense, and the owner's own
-- expense categories.
--
-- Apply by pasting this whole file into Supabase Dashboard -> SQL Editor and
-- clicking "Run", after 0009 and 0010. Idempotent: safe to run more than once.
--
--   * books_replace_entry is what the "Edit" button does. Entries still can
--     never be changed (CRA audit trail, see 0009): the old entry is cancelled
--     by a reversing entry and a corrected one is posted, in one step, so the
--     records show both what was first entered and what it was corrected to.
--   * books_categories holds the owner's changes to the expense categories:
--     a new name for a built-in category, or a category of their own. The
--     built-in chart, GIFI codes and tax treatment stay in
--     src/lib/books/chart.ts; an added category takes them from the built-in
--     category it is "most like" (based_on).

create table if not exists public.books_categories (
  code       text primary key,
  name       text not null check (btrim(name) <> ''),
  -- null: a new name for the built-in category with this code.
  based_on   text,
  created_at timestamptz not null default now()
);

alter table public.books_categories enable row level security;

create or replace function public.books_list_categories() returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'name', name, 'basedOn', based_on) order by code), '[]'::jsonb)
  from books_categories;
$$;

-- p_code null: add a category modelled on p_based_on and return its new code.
-- p_code set: rename that category (built-in or added).
-- The caller has already checked the codes against the chart.
create or replace function public.books_save_category(p_code text, p_name text, p_based_on text) returns text
language plpgsql set search_path = public as $$
declare
  v_code text := p_code;
  v_next int;
begin
  if v_code is null then
    -- Two categories added at once would be given the same code.
    lock table books_categories in share row exclusive mode;
    -- Added categories are numbered 6200, 6210, ... so they sort among the
    -- other expenses, ahead of "Other expenses" (6900).
    select coalesce(max(code::int), 6190) + 10 into v_next from books_categories where based_on is not null;
    if v_next >= 6900 then
      raise exception 'No room for more categories. Rename one that is no longer used.' using errcode = 'KB001';
    end if;
    v_code := v_next::text;
    insert into books_categories (code, name, based_on) values (v_code, btrim(p_name), p_based_on);
  else
    insert into books_categories (code, name, based_on) values (v_code, btrim(p_name), null)
      on conflict (code) do update set name = excluded.name;
  end if;
  return v_code;
end;
$$;

-- Corrects an entry: cancels it and posts the corrected version in its place.
-- The receipt and the credit card statement line stay with the corrected entry.
create or replace function public.books_replace_entry(
  p_entry_id bigint,
  p_date date,
  p_description text,
  p_counterparty text,
  p_province text,
  p_postings jsonb
) returns bigint
language plpgsql set search_path = public as $$
declare
  v_kind text;
  v_receipt_id bigint;
  v_new_id bigint;
begin
  select kind into v_kind from books_entries where id = p_entry_id for update;
  select id into v_receipt_id from books_receipts where entry_id = p_entry_id order by id limit 1;

  -- Refuses an entry that does not exist, cannot be cancelled or already was.
  perform books_void_entry(p_entry_id, 'Replaced by a corrected entry');

  v_new_id := books_post_entry(p_date, v_kind, p_description, p_counterparty, p_province, p_postings, v_receipt_id);
  update books_card_lines set entry_id = v_new_id where entry_id = p_entry_id;
  return v_new_id;
end;
$$;

-- Only the server (service_role) may call the bookkeeping functions.
do $$
declare
  v_function regprocedure;
begin
  for v_function in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'books\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', v_function);
    execute format('grant execute on function %s to service_role', v_function);
  end loop;
end;
$$;

-- Make the API notice the new functions straight away.
notify pgrst, 'reload schema';
