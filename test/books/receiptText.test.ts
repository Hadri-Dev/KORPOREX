import assert from "node:assert/strict";
import { test } from "node:test";
import { readReceiptText } from "../../src/lib/books/receiptText";

// Made-up receipts in the shapes real ones come in. No real receipt is kept in the repository.
const TODAY = "2026-12-15";
const read = (text: string, fileName = "scan.pdf") => readReceiptText(text.split("\n"), fileName, TODAY);

test("an Ontario store receipt gives date, shop, total and HST", () => {
  const facts = read(`Maple Office Supply Ltd.
123 Example Road, Toronto ON
HST # 12345 6789 RT0001
2026-11-03 14:22
Printer paper 2 x 20.00 40.00
Pens 10.00
Subtotal 50.00
HST 13% 6.50
TOTAL 56.50
VISA ****1234 56.50`);
  assert.deepEqual(facts, { date: "2026-11-03", vendor: "Maple Office Supply Ltd.", totalCents: 5650, taxCents: 650, foreignCurrency: null });
});

test("an online invoice in US dollars is flagged, and its supplier is found in the second column", () => {
  const facts = read(`Invoice
Date: 27 Oct 2026
Invoice No: IV000111
To:\tAuthor:
Sample Buyer\tSomeone Else
Supplier for HST purposes:
Widget Market Pty Ltd
HST Number: 123456789RT9999
Item 1 Plugin - Regular License $13.00
HST @ 13.0% $1.69
Invoice Total: USD $14.69
Paid via Credit Card`);
  assert.deepEqual(facts, { date: "2026-10-27", vendor: "Widget Market Pty Ltd", totalCents: 1469, taxCents: 169, foreignCurrency: "USD" });
});

test("the file name points to the supplier when the receipt has no clear heading", () => {
  const facts = read(
    `Transactions\tHostco, Inc.
www.hostco.example Transaction # 2155
Transaction Date : Jul 29, 2026 05:42:47 PM
Payment Method : CreditCard
Charge Amount : $34.36
Status : Success`,
    "hostco_Hosting_Domain (Scanned to QB).pdf",
  );
  assert.deepEqual(facts, { date: "2026-07-29", vendor: "Hostco, Inc.", totalCents: 3436, taxCents: null, foreignCurrency: null });
});

test("a total printed on the line after its label is still found", () => {
  const facts = read(`Receipt
Date: 25 Aug 2026
Received via Description Amount
Credit Card Credit to user $47.46
Total
$47.46`);
  assert.equal(facts.totalCents, 4746);
  assert.equal(facts.date, "2026-08-25");
});

test("the amount paid wins over a subtotal, and thousands separators are read", () => {
  const facts = read(`Northern Movers Inc.
12/01/2026
Subtotal $1,000.00
GST/HST 13.00% $130.00
Total $1,130.00
Deposit -$130.00
Amount paid $1,130.00`);
  assert.equal(facts.totalCents, 113000);
  assert.equal(facts.taxCents, 13000);
  assert.equal(facts.date, "2026-12-01");
});

test("what cannot be read is left empty rather than guessed", () => {
  assert.deepEqual(read("~~ ;; ##\n\n"), { date: null, vendor: null, totalCents: null, taxCents: null, foreignCurrency: null });
  // A date in the future is a due date or a misread, and Quebec's QST is not GST/HST.
  const facts = read(`Atelier Exemple\nDue 2027-03-01\nQST 9.975% 9.98\nTotal 109.98`);
  assert.equal(facts.date, null);
  assert.equal(facts.taxCents, null);
  assert.equal(facts.totalCents, 10998);
});

test("an invoice number in the file name is not taken for the supplier", () => {
  const facts = read("Invoice\nInvoice No:\tIV000111\nSample Buyer\tWidget Market Pty Ltd\nTotal $20.00", "IV000111.pdf");
  assert.equal(facts.vendor, "Widget Market Pty Ltd");
});
