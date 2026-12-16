import assert from "node:assert/strict";
import { test } from "node:test";
import type { NewExpense } from "../../src/lib/books/entries";
import { InputError } from "../../src/lib/books/errors";
import { toCents } from "../../src/lib/books/money";
import {
  addExpense,
  addReceipt,
  addSale,
  addTransfer,
  findReceipt,
  listExpenses,
  listSales,
  listTransfers,
  voidEntry,
  removeWaitingReceipt,
  waitingReceipts,
} from "../../src/lib/books/store";
import { openTestBooks, type TestBooks } from "./testBooks";

const officeSupplies: NewExpense = {
  date: "2027-02-10",
  vendor: "Staples",
  category: "6030",
  totalCents: 11300,
  taxCents: 1300,
  paidFrom: "1010",
  note: "Printer paper",
  receiptId: null,
};

async function postingsOf(books: TestBooks, entryId: number): Promise<Record<string, number>> {
  const rows = await books.sql<{ account: string; amount_cents: number }>(
    `select account, amount_cents::int as amount_cents from books_postings where entry_id = ${entryId}`,
  );
  return Object.fromEntries(rows.map((row) => [row.account, row.amount_cents]));
}

test("toCents reads typed dollar amounts exactly", () => {
  assert.equal(toCents("113"), 11300);
  assert.equal(toCents("$1,234.5"), 123450);
  assert.equal(toCents("0.07"), 7);
  assert.equal(toCents("19.99"), 1999);
  for (const bad of ["", "abc", "-5", "1.234", "1e3"]) assert.throws(() => toCents(bad), InputError);
});

test("an expense splits into net cost, claimable HST and the payment", async () => {
  const books = await openTestBooks();
  const id = await addExpense(books.rpc, officeSupplies);
  assert.deepEqual(await postingsOf(books, id), { "6030": 10000, "1210": 1300, "1010": -11300 });
});

test("meals claim only half of the HST; the rest stays in the expense", async () => {
  const books = await openTestBooks();
  const id = await addExpense(books.rpc, { ...officeSupplies, category: "6010" });
  assert.deepEqual(await postingsOf(books, id), { "6010": 10650, "1210": 650, "1010": -11300 });
});

test("an expense with no HST posts no ITC line", async () => {
  const books = await openTestBooks();
  const id = await addExpense(books.rpc, { ...officeSupplies, category: "5000", totalCents: 30000, taxCents: 0 });
  assert.deepEqual(await postingsOf(books, id), { "5000": 30000, "1010": -30000 });
});

test("bad expenses are refused and nothing is saved", async () => {
  const books = await openTestBooks();
  const refused: Partial<NewExpense>[] = [
    { date: "2027-02-30" },
    { vendor: "" },
    { category: "1010" },
    { category: "9999" },
    { paidFrom: "4000" },
    { totalCents: 0 },
    { taxCents: 11300 },
  ];
  for (const change of refused) {
    await assert.rejects(addExpense(books.rpc, { ...officeSupplies, ...change }), InputError);
  }
  assert.equal((await listExpenses(books.rpc, 2027)).length, 0);
});

test("the database refuses an entry that does not balance", async () => {
  const books = await openTestBooks();
  await assert.rejects(
    books.rpc("books_post_entry", {
      p_date: "2027-01-01",
      p_kind: "expense",
      p_description: "",
      p_counterparty: "x",
      p_province: "",
      p_postings: [
        { account: "6030", amountCents: 100 },
        { account: "1010", amountCents: -99 },
      ],
      p_receipt_id: null,
    }),
    /does not balance/,
  );
  assert.equal((await books.sql("select 1 from books_entries")).length, 0);
});

test("a sale records revenue and the HST collected", async () => {
  const books = await openTestBooks();
  const id = await addSale(books.rpc, {
    date: "2027-01-15",
    customer: "Acme Ltd.",
    province: "ON",
    subtotalCents: 49900,
    taxCents: 6487,
    depositTo: "1050",
    note: "",
  });
  assert.deepEqual(await postingsOf(books, id), { "1050": 56387, "4000": -49900, "2310": -6487 });
  const [sale] = await listSales(books.rpc, 2027);
  assert.equal(sale?.subtotalCents, 49900);
  assert.equal(sale?.taxCents, 6487);
  assert.equal(sale?.depositToName, "Stripe balance");
});

test("other money movements post between the right two accounts and can be cancelled", async () => {
  const books = await openTestBooks();
  const payout = await addTransfer(books.rpc, { date: "2027-01-20", moveId: "stripe-payout", amountCents: 50000, note: "" });
  assert.deepEqual(await postingsOf(books, payout), { "1010": 50000, "1050": -50000 });
  const ownerIn = await addTransfer(books.rpc, { date: "2027-01-21", moveId: "owner-in", amountCents: 100000, note: "Float" });
  assert.deepEqual(await postingsOf(books, ownerIn), { "1010": 100000, "2700": -100000 });

  await assert.rejects(addTransfer(books.rpc, { date: "2027-01-21", moveId: "nope", amountCents: 100, note: "" }), InputError);
  await assert.rejects(addTransfer(books.rpc, { date: "2027-01-21", moveId: "owner-in", amountCents: 0, note: "" }), InputError);

  await voidEntry(books.rpc, payout, "Wrong amount");
  const [latest, first] = await listTransfers(books.rpc, 2027);
  assert.equal(latest?.what, "Owner put money into the business");
  assert.equal(first?.voided, true);
});

test("cancelling reverses the entry, once, and frees its receipt", async () => {
  const books = await openTestBooks();
  const receipt = await addReceipt(books.rpc, { name: "staples.pdf", storedPath: "2027/abc.pdf", sha256: "abc" });
  const id = await addExpense(books.rpc, { ...officeSupplies, receiptId: receipt.id });
  assert.equal((await waitingReceipts(books.rpc)).length, 0);
  assert.equal((await listExpenses(books.rpc, 2027))[0]?.receipt?.name, "staples.pdf");

  const voidId = await voidEntry(books.rpc, id, "Entered twice");
  assert.deepEqual(await postingsOf(books, voidId), { "6030": -10000, "1210": -1300, "1010": 11300 });
  assert.equal((await listExpenses(books.rpc, 2027))[0]?.voided, true);
  assert.equal((await waitingReceipts(books.rpc)).length, 1);
  await assert.rejects(voidEntry(books.rpc, id, "Again"), InputError);
  await assert.rejects(voidEntry(books.rpc, voidId, "Cancel the cancellation"), InputError);
  await assert.rejects(voidEntry(books.rpc, id + 999, "Missing"), InputError);
  await assert.rejects(voidEntry(books.rpc, id, "  "), InputError);
});

test("a receipt cannot be attached to two expenses, and the second expense is not saved", async () => {
  const books = await openTestBooks();
  const receipt = await addReceipt(books.rpc, { name: "one.png", storedPath: "2027/one.png", sha256: "one" });
  await addExpense(books.rpc, { ...officeSupplies, receiptId: receipt.id });
  await assert.rejects(addExpense(books.rpc, { ...officeSupplies, receiptId: receipt.id }), InputError);
  assert.equal((await listExpenses(books.rpc, 2027)).length, 1);
});

test("the same receipt file is recorded once and can be found by id or fingerprint", async () => {
  const books = await openTestBooks();
  const first = await addReceipt(books.rpc, { name: "a.pdf", storedPath: "2027/same.pdf", sha256: "same" });
  const second = await addReceipt(books.rpc, { name: "renamed.pdf", storedPath: "2027/same.pdf", sha256: "same" });
  assert.equal(first.duplicate, false);
  assert.deepEqual(second, { id: first.id, name: "a.pdf", duplicate: true });
  assert.equal((await findReceipt(books.rpc, { sha256: "same" }))?.storedPath, "2027/same.pdf");
  assert.equal((await findReceipt(books.rpc, { id: first.id }))?.name, "a.pdf");
  assert.equal(await findReceipt(books.rpc, { sha256: "other" }), null);
});

test("the database itself refuses edits and deletions", async () => {
  const books = await openTestBooks();
  const id = await addExpense(books.rpc, officeSupplies);
  const refused = /cannot be edited or deleted/;
  await assert.rejects(books.sql(`update books_entries set date = '2027-03-01' where id = ${id}`), refused);
  await assert.rejects(books.sql(`delete from books_entries where id = ${id}`), refused);
  await assert.rejects(books.sql(`update books_postings set amount_cents = 1 where entry_id = ${id}`), refused);
  await assert.rejects(books.sql(`delete from books_postings where entry_id = ${id}`), refused);
  await assert.rejects(books.sql("truncate books_entries cascade"), refused);
});

test("the migration can be run a second time without losing anything", async () => {
  const books = await openTestBooks();
  const id = await addExpense(books.rpc, officeSupplies);
  await books.runMigrationAgain();
  assert.deepEqual(await postingsOf(books, id), { "6030": 10000, "1210": 1300, "1010": -11300 });
  await assert.rejects(books.sql(`delete from books_entries where id = ${id}`), /cannot be edited or deleted/);
});

test("a waiting receipt can be removed; one attached to an expense cannot", async () => {
  const books = await openTestBooks();
  const mistake = await addReceipt(books.rpc, { name: "wrong.pdf", storedPath: "aa/wrong.pdf", sha256: "c".repeat(64) });
  const kept = await addReceipt(books.rpc, { name: "kept.pdf", storedPath: "bb/kept.pdf", sha256: "d".repeat(64) });
  await addExpense(books.rpc, {
    date: "2027-02-10",
    vendor: "Staples",
    category: "6030",
    totalCents: 11300,
    taxCents: 1300,
    paidFrom: "1010",
    note: "",
    receiptId: kept.id,
  });

  assert.equal(await removeWaitingReceipt(books.rpc, mistake.id), "aa/wrong.pdf");
  assert.deepEqual(await waitingReceipts(books.rpc), []);
  await assert.rejects(removeWaitingReceipt(books.rpc, mistake.id), /already removed/);
  await assert.rejects(removeWaitingReceipt(books.rpc, kept.id), /attached to an expense/);
  // The same file can be uploaded again after a removal.
  const again = await addReceipt(books.rpc, { name: "wrong.pdf", storedPath: "aa/wrong.pdf", sha256: "c".repeat(64) });
  assert.equal(again.duplicate, false);
});
