import { linesOf, textOf, type Word } from "./words";

export type Product = { sku: string; qty: number };

const INVOICE = /\btax\s*invoice\b/i;

/** Where the invoice starts, from the top of the page. Null when the page has none, 0 when it is all invoice. */
export function invoiceTop(words: Word[], pageHeight: number) {
  const title = linesOf(words).find((line) => INVOICE.test(textOf(line)));
  if (!title) return null;
  const top = Math.min(...title.map((w) => w.y));
  return top < pageHeight * 0.15 ? 0 : top - 2;
}

/** The products on one label, read from its SKU and Qty table. Empty when there is no such table. */
export function products(words: Word[]): Product[] {
  const lines = linesOf(words);
  const at = lines.findIndex((line) => line.some((w) => /^sku\b/i.test(w.text)) && line.some((w) => /\b(qty|quantity)\b/i.test(w.text)));
  if (at < 0) return [];
  const header = lines[at];
  const skuAt = header.findIndex((w) => /^sku\b/i.test(w.text));
  const qtyHead = header.find((w) => /\b(qty|quantity)\b/i.test(w.text))!;
  // Flipkart writes "SKU ID | Description" over one wide column; Meesho has a column for the SKU alone.
  const wide = textOf(header).includes("|");
  const end = wide ? qtyHead.x : (header[skuAt + 1]?.x ?? qtyHead.x);
  const middle = qtyHead.x + qtyHead.w / 2;
  const found: Product[] = [];
  let gap = 0;
  for (const line of lines.slice(at + 1)) {
    const cell = line.filter((w) => w.x < end - 2);
    const qty = line.find((w) => /^\d{1,4}$/.test(w.text) && w.x + w.w > qtyHead.x - 6 && Math.abs(w.x + w.w / 2 - middle) < 30);
    const text = textOf(cell);
    if (qty && text) {
      const sku = (wide ? text.replace(/^\d+\s+/, "").split("|")[0] : text).trim();
      found.push({ sku: sku || "Unknown", qty: Number(qty.text) });
      gap = 0;
    } else if (found.length && !wide && text && line.length === cell.length && line[0].x >= header[skuAt].x - 6 && gap === 0) {
      // A long SKU goes on in the line below.
      found[found.length - 1].sku += text;
      gap++;
    } else if (found.length && !wide) break;
  }
  return found;
}

const COURIERS: [RegExp, string][] = [
  [/delhivery/i, "Delhivery"],
  [/xpress\s*bees/i, "Xpressbees"],
  [/ecom\s*express/i, "Ecom Express"],
  [/shadowfax/i, "Shadowfax"],
  [/valmo/i, "Valmo"],
  [/e-?kart/i, "Ekart"],
  [/blue\s*dart/i, "Blue Dart"],
  [/dtdc/i, "DTDC"],
];

export function courier(words: Word[]) {
  const text = linesOf(words).map(textOf).join("\n");
  return COURIERS.find(([name]) => name.test(text))?.[1] ?? "";
}

export type Order = { products: Product[]; courier: string };

export function sortOrders<T extends Order>(orders: T[], by: "file" | "sku" | "courier") {
  if (by === "file") return orders;
  const sku = (o: Order) => o.products[0]?.sku ?? "";
  const compare = (a: string, b: string) => (!a || !b ? Number(!a) - Number(!b) : a.localeCompare(b, "en", { numeric: true, sensitivity: "base" }));
  const units = (o: Order) => o.products.reduce((sum, p) => sum + p.qty, 0);
  // Orders with different products are packed on their own, so they come after the rest. Unread ones are last.
  const rank = (o: Order) => (o.products.length ? Number(o.products.length > 1) : 2);
  return [...orders].sort(
    (a, b) =>
      (by === "courier" ? compare(a.courier, b.courier) : 0) ||
      rank(a) - rank(b) ||
      compare(sku(a), sku(b)) ||
      units(a) - units(b),
  );
}

/** How many of each SKU to pack. */
export function picking(orders: Order[]) {
  const totals = new Map<string, number>();
  for (const { products } of orders) for (const { sku, qty } of products) totals.set(sku, (totals.get(sku) ?? 0) + qty);
  return [...totals].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" }));
}

/** The box around what is printed above `limit`, from a page drawn at one pixel per point. */
export function inkBox(data: Uint8ClampedArray, width: number, height: number, limit: number) {
  const rows: { left: number; right: number }[] = [];
  const bottom = Math.min(height, Math.floor(limit));
  for (let y = 0; y < bottom; y++) {
    let left = width;
    let right = -1;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i] < 215 || data[i + 1] < 215 || data[i + 2] < 215) {
        left = Math.min(left, x);
        right = x;
      }
    }
    rows.push({ left, right });
  }
  // Blocks of ink with blank paper between them.
  const blocks: { from: number; to: number }[] = [];
  rows.forEach((row, y) => {
    if (row.right < 0) return;
    const last = blocks.at(-1);
    if (last && y - last.to <= 6) last.to = y;
    else blocks.push({ from: y, to: y });
  });
  // The "cut here" line above the invoice is not part of the label.
  if (blocks.length > 1 && blocks.at(-1)!.to - blocks.at(-1)!.from < 5) blocks.pop();
  if (!blocks.length) return null;
  const used = rows.slice(blocks[0].from, blocks.at(-1)!.to + 1).filter((r) => r.right >= 0);
  const pad = 4;
  return {
    left: Math.max(0, Math.min(...used.map((r) => r.left)) - pad),
    right: Math.min(width, Math.max(...used.map((r) => r.right)) + 1 + pad),
    top: Math.max(0, blocks[0].from - pad),
    bottom: Math.min(bottom, blocks.at(-1)!.to + 1 + pad),
  };
}
