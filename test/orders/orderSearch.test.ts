import assert from "node:assert/strict";
import { test } from "node:test";
import { orderMatchesSearch, type SearchableOrder } from "../../src/lib/orderSearch";

// A made-up order.
const order: SearchableOrder = {
  sessionId: "cs_test_a1b2c3d4e5f6g7h8",
  orderRef: "KPX-20270115-TEST",
  customerName: "André Sample",
  customerEmail: "andre@example.com",
  businessName: "Sample Holdings Inc.",
};

test("an empty search matches every order", () => {
  assert.equal(orderMatchesSearch(order, ""), true);
  assert.equal(orderMatchesSearch(order, "   "), true);
});

test("finds an order by its number, in full or in part, any letter case", () => {
  assert.equal(orderMatchesSearch(order, "KPX-20270115-TEST"), true);
  assert.equal(orderMatchesSearch(order, "0115-te"), true);
  assert.equal(orderMatchesSearch(order, "KPX-20270116"), false);
});

test("finds an order by customer name, ignoring accents and word order", () => {
  assert.equal(orderMatchesSearch(order, "andre"), true);
  assert.equal(orderMatchesSearch(order, "sample andré"), true);
  assert.equal(orderMatchesSearch(order, "andre smith"), false);
});

test("also finds an order by email or business name", () => {
  assert.equal(orderMatchesSearch(order, "andre@example"), true);
  assert.equal(orderMatchesSearch(order, "holdings"), true);
});

test("an order with no name or number on it still searches by what it has", () => {
  const bare: SearchableOrder = {
    sessionId: "cs_test_zzz999",
    orderRef: null,
    customerName: null,
    customerEmail: null,
    businessName: null,
  };
  assert.equal(orderMatchesSearch(bare, "zzz999"), true);
  assert.equal(orderMatchesSearch(bare, "andre"), false);
});
