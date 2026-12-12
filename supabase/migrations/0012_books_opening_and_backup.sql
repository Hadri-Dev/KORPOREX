-- Bookkeeping (/dashboard/k-books): starting balances and the backup download.
--
-- Apply by pasting this whole file into Supabase Dashboard -> SQL Editor and
-- clicking "Run", after 0009 to 0011. Idempotent: safe to run more than once.
--
--   * Starting balances are one entry of kind 'opening': what the company
--     owned and owed on the day before these books begin, taken from the
--     balance sheet of the old system. books_set_opening replaces it by
--     cancelling the old one and posting the new one, so a correction leaves
--     the usual trail.
--   * An 'opening' entry is not business of any quarter, so it never holds up
--     a GST/HST filing and is not counted as a late entry.
--   * books_backup returns every bookkeeping row as one document, for the
--     owner to keep a copy on their own computer (CRA: records must stay
--     retrievable in Canada, and the ledger kept for the life of the company
--     plus two years).

-- Same as in 0009, with 'opening' added to what can be cancelled.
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
  if v_original.kind not in ('expense', 'sale', 'transfer', 'opening') then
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

-- True for entries that belong to a quarter's business. Starting balances, the
-- cancellation of starting balances and the return's own settlement do not.
create or replace function public.books_counts_for_filing(p_entry books_entries) returns boolean
language sql stable set search_path = public as $$
  select p_entry.kind not in ('hst_settlement', 'opening')
     and not exists (select 1 from books_entries o where o.id = p_entry.reverses_entry_id and o.kind = 'opening');
$$;

-- Same as in 0009, except that starting balances no longer count as "earlier
-- entries" that force the previous quarter to be filed first.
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
  if exists (select 1 from books_entries e where books_counts_for_filing(e) and e.date < p_start)
     and not exists (select 1 from books_hst_filings where period_end = p_previous_end) then
    return 'Mark ' || p_previous_label || ' as filed first';
  end if;
  return null;
end;
$$;

-- Same as in 0009, with the late-entry count ignoring starting balances.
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
    'lateEntryCount', (select count(*) from books_entries e
                       where e.hst_filing_id is null and books_counts_for_filing(e) and e.date < p_start),
    'blocker', books_filing_blocker(p_start, p_end, p_today, p_previous_end, p_label, p_previous_label));
end;
$$;

-- Sets the starting balances, replacing any set before. Returns the entry id.
create or replace function public.books_set_opening(p_date date, p_postings jsonb) returns bigint
language plpgsql set search_path = public as $$
declare
  v_old_id bigint;
begin
  -- Two saves at once would leave two sets of starting balances.
  lock table books_entries in share row exclusive mode;

  if exists (select 1 from books_entries e where books_counts_for_filing(e) and e.kind <> 'void' and e.date <= p_date
             and not exists (select 1 from books_entries v where v.reverses_entry_id = e.id)) then
    raise exception 'The starting balances must be dated before the first entry in the books' using errcode = 'KB001';
  end if;

  for v_old_id in
    select e.id from books_entries e
    where e.kind = 'opening' and not exists (select 1 from books_entries v where v.reverses_entry_id = e.id)
  loop
    perform books_void_entry(v_old_id, 'Starting balances replaced');
  end loop;

  return books_post_entry(p_date, 'opening', 'Starting balances carried over from QuickBooks Online', '', '', p_postings);
end;
$$;

-- Every bookkeeping row, for the owner's own copy.
create or replace function public.books_backup() returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'entries', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from books_entries t),
    'postings', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from books_postings t),
    'receipts', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from books_receipts t),
    'hstFilings', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from books_hst_filings t),
    'importedLines', (select coalesce(jsonb_agg(to_jsonb(t) order by t.reference), '[]'::jsonb) from books_card_lines t),
    'vendorRules', (select coalesce(jsonb_agg(to_jsonb(t) order by t.vendor_key), '[]'::jsonb) from books_vendor_rules t),
    'categories', (select coalesce(jsonb_agg(to_jsonb(t) order by t.code), '[]'::jsonb) from books_categories t)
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
