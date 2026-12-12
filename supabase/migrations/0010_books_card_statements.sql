-- Bookkeeping (/dashboard/quickbooks): credit card statement import.
--
-- The owner uploads the RBC credit card statement PDF; each charge becomes its
-- own expense and each payment a "paid the credit card" movement. This file
-- adds what that needs on top of 0009_books.sql:
--   * books_card_lines remembers which statement lines are already in the
--     books, by RBC's reference number, so uploading a statement twice (or two
--     statements that overlap) can never record a charge twice.
--   * books_vendor_rules remembers the category the owner chose for a vendor,
--     so next month's statement arrives already sorted.
--
-- Apply by pasting this whole file into Supabase Dashboard -> SQL Editor and
-- clicking "Run", after 0009_books.sql. Idempotent: safe to run more than once.
--
-- Neither table is part of the audit trail: the entries themselves are still
-- written by books_post_entry and can never be edited or deleted.

create table if not exists public.books_card_lines (
  reference   text primary key,
  entry_id    bigint not null references public.books_entries(id),
  imported_at timestamptz not null default now()
);

create table if not exists public.books_vendor_rules (
  vendor_key  text primary key,
  vendor_name text not null,
  category    text not null,
  charges_tax boolean not null,
  updated_at  timestamptz not null default now()
);

create index if not exists books_card_lines_by_entry on public.books_card_lines(entry_id);

alter table public.books_card_lines enable row level security;
alter table public.books_vendor_rules enable row level security;

-- Which of these statement lines are in the books right now. A line whose
-- entry was cancelled does not count, so it can be brought in again.
create or replace function public.books_find_card_lines(p_references text[]) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(c.reference), '[]'::jsonb)
  from books_card_lines c
  where c.reference = any(p_references)
    and not exists (select 1 from books_entries v where v.reverses_entry_id = c.entry_id);
$$;

create or replace function public.books_find_vendor_rules(p_keys text[]) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'vendorKey', vendor_key,
      'vendorName', vendor_name,
      'category', category,
      'chargesTax', charges_tax)), '[]'::jsonb)
  from books_vendor_rules where vendor_key = any(p_keys);
$$;

-- Records a batch of statement lines, all or none.
-- p_lines: [{"reference": "...", "date": "2027-01-05", "kind": "expense",
--            "description": "...", "counterparty": "...", "province": "",
--            "postings": [...],
--            "rule": {"vendorKey": "...", "vendorName": "...", "category": "6020", "chargesTax": true} | null}]
create or replace function public.books_import_card_lines(p_lines jsonb) returns int
language plpgsql set search_path = public as $$
declare
  v_line jsonb;
  v_entry_id bigint;
  v_count int := 0;
begin
  -- Two imports of the same statement at once would both pass the check below.
  lock table books_card_lines in share row exclusive mode;

  for v_line in select line from jsonb_array_elements(p_lines) with ordinality as lines(line, position) order by position
  loop
    if exists (
      select 1 from books_card_lines c
      where c.reference = v_line->>'reference'
        and not exists (select 1 from books_entries v where v.reverses_entry_id = c.entry_id)
    ) then
      raise exception '% on % is already in the books. Nothing was added.',
        v_line->>'counterparty', v_line->>'date' using errcode = 'KB001';
    end if;

    v_entry_id := books_post_entry(
      (v_line->>'date')::date, v_line->>'kind', v_line->>'description',
      v_line->>'counterparty', v_line->>'province', v_line->'postings');

    insert into books_card_lines (reference, entry_id)
      values (v_line->>'reference', v_entry_id)
      on conflict (reference) do update set entry_id = excluded.entry_id, imported_at = now();

    if jsonb_typeof(v_line->'rule') = 'object' then
      insert into books_vendor_rules (vendor_key, vendor_name, category, charges_tax)
        values (v_line->'rule'->>'vendorKey', v_line->'rule'->>'vendorName',
                v_line->'rule'->>'category', (v_line->'rule'->>'chargesTax')::boolean)
        on conflict (vendor_key) do update
          set vendor_name = excluded.vendor_name, category = excluded.category,
              charges_tax = excluded.charges_tax, updated_at = now();
    end if;

    v_count := v_count + 1;
  end loop;

  return v_count;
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
