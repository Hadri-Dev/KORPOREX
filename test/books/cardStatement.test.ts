import assert from "node:assert/strict";
import { test } from "node:test";
import { importCardLines, previewStatement, type CardImportLine } from "../../src/lib/books/cardImport";
import { readCardStatement, vendorKey } from "../../src/lib/books/cardStatement";
import { InputError } from "../../src/lib/books/errors";
import { listExpenses, listTransfers, voidEntry } from "../../src/lib/books/store";
import { openTestBooks } from "./testBooks";

// Made-up figures in the layout RBC prints (the lines statementPdf.ts produces).
const ROWS = [
  "RBC Business Cash Back Mastercard",
  "STATEMENT FROM DEC 15, 2026 TO JAN 15, 2027",
  "1 OF 2",
  "PREVIOUS STATEMENT BALANCE $100.00",
  "EXAMPLE COMPANY INC",
  "5500 12** **** 0001",
  "TRANSACTION POSTING",
  "ACTIVITY DESCRIPTION AMOUNT ($)",
  "DATE DATE",
  "DEC 20 DEC 21 PAYMENT - THANK YOU / PAIEMENT - MERCI -$100.00",
  "11111111111111111111111",
  "SUBTOTAL OF MONTHLY ACTIVITY -$100.00",
  "MS EXAMPLE OWNER",
  "5500 12** **** 0002",
  "TRANSACTION POSTING",
  "ACTIVITY DESCRIPTION AMOUNT ($)",
  "DATE DATE",
  "DEC 30 JAN 02 STAPLES #12 BURLINGTON ON $1,130.00",
  "22222222222222222222222",
  "JAN 05 JAN 06 CLOUD HOST 800-555-0100 CA $20.00",
  "33333333333333333333333",
  "Foreign Currency - USD 14.00 Exchange rate - 1.428571",
  "JAN 09 JAN 12 STAPLES #12 BURLINGTON ON -$113.00",
  "44444444444444444444444",
  "SUBTOTAL OF MONTHLY ACTIVITY $1,037.00",
  "NEW BALANCE $1,037.00",
  "NEW BALANCE MINIMUM PAYMENT",
  "$1,037.00 $10.00",
];

const PAYMENT = "11111111111111111111111";
const STAPLES = "22222222222222222222222";
const CLOUD = "33333333333333333333333";
const REFUND = "44444444444444444444444";

test("a statement is read line by line, with the year worked out from the period", () => {
  const statement = readCardStatement(ROWS);
  assert.equal(statement.periodEnd, "2027-01-15");
  assert.equal(statement.newBalanceCents, 103700);
  assert.deepEqual(statement.lines, [
    { reference: PAYMENT, date: "2026-12-20", description: "PAYMENT - THANK YOU / PAIEMENT - MERCI", type: "payment", amountCents: 10000, foreignAmount: null },
    { reference: STAPLES, date: "2026-12-30", description: "STAPLES #12 BURLINGTON ON", type: "charge", amountCents: 113000, foreignAmount: null },
    { reference: CLOUD, date: "2027-01-05", description: "CLOUD HOST 800-555-0100 CA", type: "charge", amountCents: 2000, foreignAmount: "USD 14.00" },
    { reference: REFUND, date: "2027-01-09", description: "STAPLES #12 BURLINGTON ON", type: "refund", amountCents: 11300, foreignAmount: null },
  ]);
});

test("a statement whose lines do not add up to its balance is refused", () => {
  const missingOneCharge = ROWS.filter((row) => !row.startsWith("JAN 05"));
  assert.throws(() => readCardStatement(missingOneCharge), /do not add up/);
  assert.throws(() => readCardStatement(["Some other PDF"]), InputError);
});

test("a vendor is remembered by the statement text without long order numbers", () => {
  assert.equal(vendorKey("Amzn Mktp  CA 4471928837 TORONTO ON"), "AMZN MKTP CA TORONTO ON");
  assert.equal(vendorKey("MR. LUBE #94 BURLINGTON ON"), "MR. LUBE #94 BURLINGTON ON");
});

const staplesCharge: CardImportLine = {
  type: "charge",
  reference: STAPLES,
  date: "2026-12-30",
  statementDescription: "STAPLES #12 BURLINGTON ON",
  vendor: "Staples",
  category: "6030",
  totalCents: 113000,
  taxCents: 13000,
  foreignAmount: null,
};
const staplesRefund: CardImportLine = { ...staplesCharge, type: "refund", reference: REFUND, date: "2027-01-09", totalCents: 11300, taxCents: 1300 };
const cardPayment: CardImportLine = { type: "payment", reference: PAYMENT, date: "2026-12-20", amountCents: 10000 };

test("statement lines become expenses, a refund and a card payment", async () => {
  const books = await openTestBooks();
  assert.equal(await importCardLines(books.rpc, [cardPayment, staplesCharge, staplesRefund]), 3);

  const [charge] = await listExpenses(books.rpc, 2026);
  assert.equal(charge?.vendor, "Staples");
  assert.equal(charge?.totalCents, 113000);
  assert.equal(charge?.itcCents, 13000);
  assert.equal(charge?.paidFromName, "RBC credit card");
  assert.match(charge?.note ?? "", new RegExp(STAPLES));

  const [refund] = await listExpenses(books.rpc, 2027);
  assert.equal(refund?.totalCents, -11300);
  assert.equal(refund?.itcCents, -1300);

  const [payment] = await listTransfers(books.rpc, 2026);
  assert.equal(payment?.amountCents, 10000);

  // What is still owed on the card: 1,130.00 charged, 113.00 refunded, 100.00 paid.
  const [card] = await books.sql<{ owed: number }>(
    "select (-sum(amount_cents))::int as owed from books_postings where account = '2100'",
  );
  assert.equal(card?.owed, 91700);
});

test("a line already in the books cannot be added twice, and the batch is all or nothing", async () => {
  const books = await openTestBooks();
  await importCardLines(books.rpc, [staplesCharge]);
  await assert.rejects(importCardLines(books.rpc, [cardPayment, staplesCharge]), /already in the books/);
  assert.equal((await listTransfers(books.rpc, 2026)).length, 0);

  const preview = await previewStatement(books.rpc, readCardStatement(ROWS));
  assert.deepEqual(preview.lines.map((line) => line.inBooks), [false, true, false, false]);
});

test("the category chosen for a vendor is offered on the next statement", async () => {
  const books = await openTestBooks();
  const before = await previewStatement(books.rpc, readCardStatement(ROWS));
  assert.equal(before.lines[1]?.remembered, null);

  await importCardLines(books.rpc, [staplesCharge]);
  const after = await previewStatement(books.rpc, readCardStatement(ROWS));
  const remembered = { vendorName: "Staples", category: "6030", chargesTax: true };
  assert.deepEqual(after.lines[1]?.remembered, remembered);
  assert.deepEqual(after.lines[3]?.remembered, remembered);
  assert.equal(after.lines[0]?.remembered, null);
  assert.equal(after.lines[2]?.remembered, null);
});

test("a cancelled statement line can be brought in again", async () => {
  const books = await openTestBooks();
  await importCardLines(books.rpc, [staplesCharge]);
  const [charge] = await listExpenses(books.rpc, 2026);
  await voidEntry(books.rpc, charge!.id, "Wrong category");

  const preview = await previewStatement(books.rpc, readCardStatement(ROWS));
  assert.equal(preview.lines[1]?.inBooks, false);
  assert.equal(await importCardLines(books.rpc, [{ ...staplesCharge, category: "6900" }]), 1);
  const live = (await listExpenses(books.rpc, 2026)).filter((expense) => !expense.voided);
  assert.deepEqual(live.map((expense) => expense.categoryName), ["Other expenses"]);
});
