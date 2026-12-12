-- Bookkeeping for Korporex Business Solutions Inc. (/dashboard/quickbooks):
-- expenses with receipts, sales, other money movements, quarterly GST/HST
-- return figures and the year-end package for the accountant.
--
-- Apply by pasting this whole file into Supabase Dashboard -> SQL Editor and
-- clicking "Run". Idempotent: safe to run more than once.
--
-- Design rules this file enforces (do not weaken them):
--   * Double entry in whole cents. Debits are positive, credits negative, and
--     every entry sums to zero. books_post_entry refuses anything else.
--   * CRA expects an audit trail, so entries and postings can never be edited
--     or deleted. A mistake is fixed by a reversing entry (books_void_entry).
--     The only change allowed is stamping an entry with the GST/HST return it
--     was reported on. Triggers enforce this for every role.
--   * A GST/HST return covers every entry not yet reported and dated on or
--     before the period end. Late items from a filed quarter therefore land on
--     the next return and a filed return never changes.
--   * Every write happens inside one function call, so it is all saved or none
--     of it is.
--
-- Account codes are not stored here. The chart of accounts lives in
-- src/lib/books/chart.ts and the code passes the codes it needs.
--
-- Messages meant for the owner are raised with SQLSTATE KB001; the app shows
-- those as-is and treats anything else as a fault.
--
-- RLS is enabled with no policies and the functions are executable by
-- service_role only, the same as every other table in this project.

create table if not exists public.books_hst_filings (
  id              bigint generated always as identity primary key,
  period_start    date not null,
  period_end      date not null unique,
  filed_on        date not null,
  sales_cents     bigint not null,
  collected_cents bigint not null,
  itc_cents       bigint not null
);

create table if not exists public.books_entries (
  id                bigint generated always as identity primary key,
  date              date not null,
  kind              text not null,
  description       text not null default '',
  counterparty      text not null default '',
  province          text not null default '',
  reverses_entry_id bigint unique references public.books_entries(id),
  hst_filing_id     bigint references public.books_hst_filings(id),
  created_at        timestamptz not null default now()
);

create table if not exists public.books_postings (
  id           bigint generated always as identity primary key,
  entry_id     bigint not null references public.books_entries(id),
  account      text not null,
  amount_cents bigint not null check (amount_cents <> 0)
);

create table if not exists public.books_receipts (
  id            bigint generated always as identity primary key,
  original_name text not null,
  stored_path   text not null,
  sha256        text not null unique,
  uploaded_at   timestamptz not null default now(),
  entry_id      bigint references public.books_entries(id)
);

create index if not exists books_entries_by_date on public.books_entries(date);
create index if not exists books_entries_unfiled on public.books_entries(date) where hst_filing_id is null;
create index if not exists books_postings_by_entry on public.books_postings(entry_id);
create index if not exists books_postings_by_account on public.books_postings(account);
create index if not exists books_receipts_by_entry on public.books_receipts(entry_id);

alter table public.books_hst_filings enable row level security;
alter table public.books_entries enable row level security;
alter table public.books_postings enable row level security;
alter table public.books_receipts enable row level security;

-- ---------------------------------------------------------------------------
-- Audit trail: nothing is edited, nothing is deleted.
-- ---------------------------------------------------------------------------

create or replace function public.books_forbid_change() returns trigger
language plpgsql as $$
begin
  raise exception 'Bookkeeping records cannot be edited or deleted; cancel the entry instead';
end;
$$;

create or replace function public.books_entries_guard_update() returns trigger
language plpgsql as $$
begin
  if old.hst_filing_id is not null
     or (to_jsonb(new) - 'hst_filing_id') is distinct from (to_jsonb(old) - 'hst_filing_id') then
    raise exception 'Bookkeeping records cannot be edited or deleted; cancel the entry instead';
  end if;
  return new;
end;
$$;

drop trigger if exists books_entries_no_edit on public.books_entries;
create trigger books_entries_no_edit before update on public.books_entries
  for each row execute function public.books_entries_guard_update();

drop trigger if exists books_entries_no_delete on public.books_entries;
create trigger books_entries_no_delete before delete on public.books_entries
  for each row execute function public.books_forbid_change();

drop trigger if exists books_entries_no_truncate on public.books_entries;
create trigger books_entries_no_truncate before truncate on public.books_entries
  for each statement execute function public.books_forbid_change();

drop trigger if exists books_postings_frozen on public.books_postings;
create trigger books_postings_frozen before update or delete on public.books_postings
  for each row execute function public.books_forbid_change();

drop trigger if exists books_postings_no_truncate on public.books_postings;
create trigger books_postings_no_truncate before truncate on public.books_postings
  for each statement execute function public.books_forbid_change();

drop trigger if exists books_hst_filings_frozen on public.books_hst_filings;
create trigger books_hst_filings_frozen before update or delete on public.books_hst_filings
  for each row execute function public.books_forbid_change();

-- ---------------------------------------------------------------------------
-- Entries
-- ---------------------------------------------------------------------------

-- p_postings: [{"account": "6030", "amountCents": 10000}, ...]
create or replace function public.books_post_entry(
  p_date date,
  p_kind text,
  p_description text,
  p_counterparty text,
  p_province text,
  p_postings jsonb,
  p_receipt_id bigint default null
) returns bigint
language plpgsql set search_path = public as $$
declare
  v_entry_id bigint;
  v_sum bigint;
  v_lines int;
begin
  select coalesce(sum((line->>'amountCents')::bigint), 0), count(*)
    into v_sum, v_lines
    from jsonb_array_elements(p_postings) line;
  if v_lines < 2 then raise exception 'An entry needs at least two lines'; end if;
  if v_sum <> 0 then raise exception 'Entry does not balance (off by % cents)', v_sum; end if;

  insert into books_entries (date, kind, description, counterparty, province)
    values (p_date, p_kind, p_description, p_counterparty, p_province)
    returning id into v_entry_id;

  insert into books_postings (entry_id, account, amount_cents)
    select v_entry_id, line->>'account', (line->>'amountCents')::bigint
    from jsonb_array_elements(p_postings) with ordinality as lines(line, position)
    order by position;

  if p_receipt_id is not null then
    update books_receipts set entry_id = v_entry_id where id = p_receipt_id and entry_id is null;
    if not found then
      raise exception 'That receipt is already attached to another expense' using errcode = 'KB001';
    end if;
  end if;

  return v_entry_id;
end;
$$;

-- Cancels an expense, sale or money movement by posting its mirror image on
-- the same date, and puts its receipt back on the waiting list.
create or replace function public.books_void_entry(p_entry_id bigint, p_reason text) returns bigint
language plpgsql set search_path = public as $$
declare
  v_original books_entries%rowtype;
  v_void_id bigint;
begin
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Say why this is being cancelled' using errcode = 'KB001';
  end if;

  select * into v_original from books_entries where id = p_entry_id for update;
  if not found then
    raise exception 'That entry does not exist' using errcode = 'KB001';
  end if;
  if v_original.kind not in ('expense', 'sale', 'transfer') then
    raise exception 'That entry cannot be cancelled' using errcode = 'KB001';
  end if;
  if exists (select 1 from books_entries where reverses_entry_id = p_entry_id) then
    raise exception 'That entry is already cancelled' using errcode = 'KB001';
  end if;

  insert into books_entries (date, kind, description, counterparty, province, reverses_entry_id)
    values (v_original.date, 'void', 'Cancelled: ' || btrim(p_reason), v_original.counterparty,
            v_original.province, p_entry_id)
    returning id into v_void_id;

  insert into books_postings (entry_id, account, amount_cents)
    select v_void_id, account, -amount_cents from books_postings where entry_id = p_entry_id order by id;

  update books_receipts set entry_id = null where entry_id = p_entry_id;
  return v_void_id;
end;
$$;

-- One year of entries of one kind, newest first, as a single JSON value so the
-- API row limit can never silently cut the list short.
create or replace function public.books_list_entries(p_kind text, p_start date, p_end date) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(item order by (item->>'date') desc, (item->>'id')::bigint desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'id', e.id,
      'date', e.date,
      'description', e.description,
      'counterparty', e.counterparty,
      'province', e.province,
      'onFiledReturn', e.hst_filing_id is not null,
      'voided', exists (select 1 from books_entries v where v.reverses_entry_id = e.id),
      'postings', (
        select jsonb_agg(jsonb_build_object('account', p.account, 'amountCents', p.amount_cents) order by p.id)
        from books_postings p where p.entry_id = e.id
      ),
      'receipt', (
        select jsonb_build_object('id', r.id, 'name', r.original_name)
        from books_receipts r where r.entry_id = e.id order by r.id limit 1
      )
    ) as item
    from books_entries e
    where e.kind = p_kind and e.date between p_start and p_end
  ) items;
$$;

-- ---------------------------------------------------------------------------
-- Receipts (the files themselves are in the private "books-receipts" bucket)
-- ---------------------------------------------------------------------------

create or replace function public.books_find_receipt(p_id bigint default null, p_sha256 text default null)
returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', id, 'name', original_name, 'storedPath', stored_path)
  from books_receipts
  where (p_id is not null and id = p_id) or (p_sha256 is not null and sha256 = p_sha256)
  limit 1;
$$;

-- The fingerprint makes the same file impossible to record twice.
create or replace function public.books_add_receipt(p_name text, p_path text, p_sha256 text) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_id bigint;
begin
  insert into books_receipts (original_name, stored_path, sha256)
    values (p_name, p_path, p_sha256)
    on conflict (sha256) do nothing
    returning id into v_id;
  if v_id is null then
    return (select jsonb_build_object('id', id, 'name', original_name, 'duplicate', true)
            from books_receipts where sha256 = p_sha256);
  end if;
  return jsonb_build_object('id', v_id, 'name', p_name, 'duplicate', false);
end;
$$;

create or replace function public.books_waiting_receipts() returns jsonb
language sql stable set search_path = public as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('id', id, 'name', original_name, 'uploadedAt', uploaded_at) order by id),
    '[]'::jsonb)
  from books_receipts where entry_id is null;
$$;

-- ---------------------------------------------------------------------------
-- GST/HST returns
-- ---------------------------------------------------------------------------

create or replace function public.books_unfiled_totals(
  p_end date,
  p_revenue_accounts text[],
  p_collected_account text,
  p_itc_account text,
  out sales_cents bigint,
  out collected_cents bigint,
  out itc_cents bigint
)
language sql stable set search_path = public as $$
  select
    coalesce(-sum(p.amount_cents) filter (where p.account = any(p_revenue_accounts)), 0)::bigint,
    coalesce(-sum(p.amount_cents) filter (where p.account = p_collected_account), 0)::bigint,
    coalesce(sum(p.amount_cents) filter (where p.account = p_itc_account), 0)::bigint
  from books_postings p
  join books_entries e on e.id = p.entry_id
  where e.hst_filing_id is null and e.kind <> 'hst_settlement' and e.date <= p_end;
$$;

-- Why a quarter cannot be marked as filed right now, or null when it can.
-- Used both to explain the disabled button and to refuse the filing itself.
create or replace function public.books_filing_blocker(
  p_start date,
  p_end date,
  p_today date,
  p_previous_end date,
  p_label text,
  p_previous_label text
) returns text
language plpgsql stable set search_path = public as $$
begin
  if exists (select 1 from books_hst_filings where period_end = p_end) then
    return p_label || ' is already marked as filed';
  end if;
  if p_end >= p_today then
    return p_label || ' has not ended yet';
  end if;
  if exists (select 1 from books_entries where kind <> 'hst_settlement' and date < p_start)
     and not exists (select 1 from books_hst_filings where period_end = p_previous_end) then
    return 'Mark ' || p_previous_label || ' as filed first';
  end if;
  return null;
end;
$$;

create or replace function public.books_hst_report(
  p_start date,
  p_end date,
  p_today date,
  p_previous_end date,
  p_label text,
  p_previous_label text,
  p_revenue_accounts text[],
  p_collected_account text,
  p_itc_account text
) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_filing books_hst_filings%rowtype;
  v_totals record;
begin
  select * into v_filing from books_hst_filings where period_end = p_end;
  if found then
    return jsonb_build_object(
      'filedOn', v_filing.filed_on,
      'salesCents', v_filing.sales_cents,
      'collectedCents', v_filing.collected_cents,
      'itcCents', v_filing.itc_cents,
      'lateEntryCount', 0,
      'blocker', p_label || ' is already marked as filed');
  end if;

  select * into v_totals from books_unfiled_totals(p_end, p_revenue_accounts, p_collected_account, p_itc_account);
  return jsonb_build_object(
    'filedOn', null,
    'salesCents', v_totals.sales_cents,
    'collectedCents', v_totals.collected_cents,
    'itcCents', v_totals.itc_cents,
    'lateEntryCount', (select count(*) from books_entries
                       where hst_filing_id is null and kind <> 'hst_settlement' and date < p_start),
    'blocker', books_filing_blocker(p_start, p_end, p_today, p_previous_end, p_label, p_previous_label));
end;
$$;

-- Locks the quarter: saves the figures as filed, stamps every entry on the
-- return so it can never be counted twice, and moves the collected tax and the
-- ITCs into one "owing to CRA" balance.
create or replace function public.books_mark_filed(
  p_start date,
  p_end date,
  p_today date,
  p_previous_end date,
  p_label text,
  p_previous_label text,
  p_revenue_accounts text[],
  p_collected_account text,
  p_itc_account text,
  p_owing_account text
) returns bigint
language plpgsql set search_path = public as $$
declare
  v_blocker text;
  v_totals record;
  v_filing_id bigint;
  v_entry_id bigint;
begin
  -- Two filings of the same quarter at once would both pass the check below.
  lock table books_hst_filings in share row exclusive mode;

  v_blocker := books_filing_blocker(p_start, p_end, p_today, p_previous_end, p_label, p_previous_label);
  if v_blocker is not null then
    raise exception '%', v_blocker using errcode = 'KB001';
  end if;

  select * into v_totals from books_unfiled_totals(p_end, p_revenue_accounts, p_collected_account, p_itc_account);

  insert into books_hst_filings (period_start, period_end, filed_on, sales_cents, collected_cents, itc_cents)
    values (p_start, p_end, p_today, v_totals.sales_cents, v_totals.collected_cents, v_totals.itc_cents)
    returning id into v_filing_id;

  update books_entries set hst_filing_id = v_filing_id
    where hst_filing_id is null and kind <> 'hst_settlement' and date <= p_end;

  if v_totals.collected_cents <> 0 or v_totals.itc_cents <> 0 then
    insert into books_entries (date, kind, description, counterparty, hst_filing_id)
      values (p_end, 'hst_settlement', 'GST/HST return ' || p_label, 'Canada Revenue Agency', v_filing_id)
      returning id into v_entry_id;
    insert into books_postings (entry_id, account, amount_cents)
      select v_entry_id, line.account, line.amount_cents
      from (values
        (p_collected_account, v_totals.collected_cents),
        (p_itc_account, -v_totals.itc_cents),
        (p_owing_account, v_totals.itc_cents - v_totals.collected_cents)
      ) as line(account, amount_cents)
      where line.amount_cents <> 0;
  end if;

  return v_filing_id;
end;
$$;

create or replace function public.books_filed_returns(p_start date, p_end date) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'periodStart', period_start,
      'periodEnd', period_end,
      'filedOn', filed_on,
      'salesCents', sales_cents,
      'collectedCents', collected_cents,
      'itcCents', itc_cents) order by period_end), '[]'::jsonb)
  from books_hst_filings where period_end between p_start and p_end;
$$;

-- ---------------------------------------------------------------------------
-- Year-end package
-- ---------------------------------------------------------------------------

create or replace function public.books_account_sums(p_start date, p_end date) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'account', account, 'beforeCents', before_cents, 'duringCents', during_cents)), '[]'::jsonb)
  from (
    select p.account,
           coalesce(sum(p.amount_cents) filter (where e.date < p_start), 0)::bigint as before_cents,
           coalesce(sum(p.amount_cents) filter (where e.date >= p_start), 0)::bigint as during_cents
    from books_postings p
    join books_entries e on e.id = p.entry_id
    where e.date <= p_end
    group by p.account
  ) sums;
$$;

create or replace function public.books_ledger_lines(p_start date, p_end date) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'account', p.account,
      'date', e.date,
      'entryId', e.id,
      'kind', e.kind,
      'description', e.description,
      'counterparty', e.counterparty,
      'amountCents', p.amount_cents) order by p.account, e.date, e.id, p.id), '[]'::jsonb)
  from books_postings p
  join books_entries e on e.id = p.entry_id
  where e.date between p_start and p_end;
$$;

-- ---------------------------------------------------------------------------
-- Only the server (service_role) may call these.
-- ---------------------------------------------------------------------------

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
