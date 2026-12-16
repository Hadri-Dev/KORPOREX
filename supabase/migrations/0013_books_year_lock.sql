-- Bookkeeping (/dashboard/k-books): closing a year.
--
-- Apply by pasting this whole file into Supabase Dashboard -> SQL Editor and
-- clicking "Run", after 0009 to 0012. Idempotent: safe to run more than once.
--
--   * Once the accountant has the year-end package, the owner closes the year.
--     From then on nothing dated in that year can be added: no new entry, no
--     correction and no cancellation (a cancellation is an entry dated the
--     same day as the one it cancels), so the figures the accountant filed
--     from cannot drift.
--   * The rule sits in a trigger on books_entries, so it holds for every way
--     an entry is made (forms, card statements, Stripe, GST/HST filing,
--     starting balances), including any added later.
--   * A year can be reopened, for an accountant's adjustment. Reopening and
--     closing are the owner's deliberate acts on the Year-end tab.

create table if not exists public.books_year_locks (
  year      integer primary key check (year between 2000 and 2100),
  closed_at timestamptz not null default now()
);

alter table public.books_year_locks enable row level security;

create or replace function public.books_refuse_closed_year() returns trigger
language plpgsql set search_path = public as $$
begin
  if exists (select 1 from books_year_locks where year = extract(year from new.date)::integer) then
    raise exception 'The year % is closed. Reopen it on the Year-end tab before changing anything in it.',
      extract(year from new.date)::integer using errcode = 'KB001';
  end if;
  return new;
end;
$$;

drop trigger if exists books_entries_closed_year on public.books_entries;
create trigger books_entries_closed_year
  before insert on public.books_entries
  for each row execute function public.books_refuse_closed_year();

create or replace function public.books_closed_years() returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(year order by year), '[]'::jsonb) from books_year_locks;
$$;

create or replace function public.books_close_year(p_year integer, p_today date) returns void
language plpgsql set search_path = public as $$
begin
  if p_today <= make_date(p_year, 12, 31) then
    raise exception 'The year % is not over yet', p_year using errcode = 'KB001';
  end if;
  insert into books_year_locks (year) values (p_year) on conflict (year) do nothing;
end;
$$;

create or replace function public.books_reopen_year(p_year integer) returns void
language sql set search_path = public as $$
  delete from books_year_locks where year = p_year;
$$;

-- Same as in 0012, with the closed years added.
create or replace function public.books_backup() returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'entries', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from books_entries t),
    'postings', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from books_postings t),
    'receipts', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from books_receipts t),
    'hstFilings', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from books_hst_filings t),
    'importedLines', (select coalesce(jsonb_agg(to_jsonb(t) order by t.reference), '[]'::jsonb) from books_card_lines t),
    'vendorRules', (select coalesce(jsonb_agg(to_jsonb(t) order by t.vendor_key), '[]'::jsonb) from books_vendor_rules t),
    'categories', (select coalesce(jsonb_agg(to_jsonb(t) order by t.code), '[]'::jsonb) from books_categories t),
    'closedYears', (select coalesce(jsonb_agg(to_jsonb(t) order by t.year), '[]'::jsonb) from books_year_locks t)
  );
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
