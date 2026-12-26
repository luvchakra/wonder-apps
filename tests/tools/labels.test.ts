import assert from "node:assert/strict";
import test from "node:test";
import { courier, invoiceTop, picking, products, sortOrders } from "../../src/lib/tools/label-parse";
import type { Word } from "../../src/lib/tools/words";

const word = (text: string, x: number, y: number): Word => ({ text, x, y, w: text.length * 4, h: 8 });

test("reads the products on a label, also when a SKU runs over two lines", () => {
  const header = [word("SKU", 30, 100), word("Size", 180, 100), word("Qty", 260, 100), word("Color", 320, 100)];
  const words = [...header, word("BLUE-COTTON-KURTA-", 30, 115), word("XL", 180, 115), word("1", 262, 115), word("Blue", 320, 115), word("SET", 30, 125), word("BAG", 30, 140), word("Free", 180, 140), word("12", 262, 140)];
  assert.deepEqual(products(words), [{ sku: "BLUE-COTTON-KURTA-SET", qty: 1 }, { sku: "BAG", qty: 12 }]);
  assert.deepEqual(products([word("Hello", 1, 1)]), []);
});

test("finds the invoice only below the label", () => {
  assert.equal(invoiceTop([word("Ship to", 30, 40), word("Tax Invoice", 200, 400)], 842), 398);
  assert.equal(invoiceTop([word("TAX", 200, 30), word("INVOICE", 215, 30)], 842), 0);
  assert.equal(invoiceTop([word("Ship to", 30, 40)], 842), null);
});

test("sorts by SKU with mixed orders after single ones and unread labels last", () => {
  const order = (skus: string[], name = "") => ({ products: skus.map((sku) => ({ sku, qty: 1 })), courier: name });
  const orders = [order([]), order(["A", "B"]), order(["K-10"], "Valmo"), order(["K-2"], "Delhivery")];
  assert.deepEqual(sortOrders(orders, "sku").map((o) => o.products.map((p) => p.sku).join("+")), ["K-2", "K-10", "A+B", ""]);
  assert.deepEqual(picking(orders), [["A", 1], ["B", 1], ["K-2", 1], ["K-10", 1]]);
  assert.equal(courier([word("Xpress Bees", 1, 1)]), "Xpressbees");
});
