import assert from "node:assert/strict";
import { test } from "node:test";
import { htmlToText } from "../../src/lib/htmlToText";
import { buildReminderEmail } from "../../src/lib/officeRenewalEmails";

test("paragraphs and headings become separate blocks, with no tags left", () => {
  const text = htmlToText(
    `<!DOCTYPE html><html><body style="margin:0;"><div><h1 style="x">Order received</h1><p>Thank you.</p><p>We will be in touch.</p></div></body></html>`,
  );
  assert.equal(text, "Order received\n\nThank you.\n\nWe will be in touch.");
});

test("a table row of label and value reads as one line", () => {
  const text = htmlToText(
    `<table><tr><td style="a">Order reference</td><td>KPX-20270115-TEST</td></tr><tr><td>Urgent matter?</td><td>No</td></tr></table>`,
  );
  assert.equal(text, "Order reference: KPX-20270115-TEST\nUrgent matter? No");
});

test("a link keeps its address", () => {
  assert.equal(
    htmlToText(`<p><a href="https://example.com/pay?a=1&amp;b=2" style="x">Renew now</a></p>`),
    "Renew now <https://example.com/pay?a=1&b=2>",
  );
  assert.equal(htmlToText(`<a href="mailto:someone@example.com">someone@example.com</a>`), "someone@example.com");
});

test("escaped customer text comes back as typed, once", () => {
  assert.equal(
    htmlToText(`<p>Sample &amp; Sons &lt;sample@example.com&gt; said &quot;it&#39;s fine&quot; &amp;lt;</p>`),
    `Sample & Sons <sample@example.com> said "it's fine" &lt;`,
  );
});

test("line breaks typed by the customer, br tags and list items are kept", () => {
  const text = htmlToText(
    `<div style="white-space:pre-wrap;"><strong>Notes:</strong><br>first line\nsecond line</div><ul><li>Topic one</li><li>Topic two</li></ul>`,
  );
  assert.equal(text, "Notes:\nfirst line\nsecond line\n\n- Topic one\n- Topic two");
});

test("a real reminder email keeps its details and both links", () => {
  const built = buildReminderEmail("d30", {
    businessName: "Sample Holdings Inc.",
    locationLabel: "Toronto",
    annualFee: 599.88,
    renewsOn: "2027-03-01",
    renewLink: "https://example.com/renew?t=abc",
    movingLink: "https://example.com/moving?t=abc",
  });
  const text = htmlToText(built.html);
  assert.doesNotMatch(text, /<\/?[a-z][^>]*\bstyle=/i);
  assert.doesNotMatch(text, /&[a-z#0-9]+;/i);
  assert.match(text, /^KORPOREX\./);
  assert.match(text, /Sample Holdings Inc\./);
  assert.match(text, /<https:\/\/example\.com\/renew\?t=abc>/);
  assert.match(text, /<https:\/\/example\.com\/moving\?t=abc>/);
  assert.doesNotMatch(text, /\n{3,}/);
});
