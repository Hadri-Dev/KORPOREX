-- Bookkeeping (/dashboard/k-books): removing a receipt that was uploaded by
-- mistake.
--
-- Apply by pasting this whole file into Supabase Dashboard -> SQL Editor and
-- clicking "Run", after 0009 to 0013. Idempotent: safe to run more than once.
--
--   * Only a receipt that is waiting (not attached to an expense) can be
--     removed. A receipt attached to an expense is part of the records and
--     stays; to detach it the expense is deleted first, which leaves the usual
--     trail.
--   * The function returns where the file is stored, so the server can delete
--     the file too.

create or replace function public.books_remove_waiting_receipt(p_id bigint) returns text
language plpgsql set search_path = public as $$
declare
  v_path text;
begin
  delete from books_receipts where id = p_id and entry_id is null returning stored_path into v_path;
  if v_path is null then
    raise exception 'That receipt is attached to an expense, or was already removed' using errcode = 'KB001';
  end if;
  return v_path;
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

-- Make the API notice the new function straight away.
notify pgrst, 'reload schema';
