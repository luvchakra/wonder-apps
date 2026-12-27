import assert from "node:assert/strict";
import { test } from "node:test";
import { unzipSync } from "fflate";
import { asTable, asText, linesInOrder, numberIn } from "@/lib/tools/page-layout";
import { excelFile } from "@/lib/tools/text-files";
import type { Word } from "@/lib/tools/words";

/** Words of 6 points a letter, 10 high, from x on the line at y. */
const line = (x: number, y: number, text: string): Word[] => {
  let at = x;
  return text.split(" ").map((word) => {
    const box = { text: word, x: at, y, w: word.length * 6, h: 10 };
    at += word.length * 6 + 4;
    return box;
  });
};

test("line breaks inside a paragraph go; short lines, lists and gaps stay", () => {
  const words = [
    ...line(50, 100, "The water will be closed on Saturday while the tank is clean-"),
    ...line(50, 114, "ed. Please store enough water for the whole day before then"),
    ...line(50, 128, "and close the taps."),
    ...line(50, 160, "1. Fill the buckets on Friday night and keep them well covered"),
    ...line(50, 174, "2. Close the taps"),
    ...line(50, 188, "Thank you"),
  ];
  assert.equal(
    asText(linesInOrder(words)),
    "The water will be closed on Saturday while the tank is cleaned. Please store enough water for the whole day before then and close the taps.\n\n1. Fill the buckets on Friday night and keep them well covered\n2. Close the taps\nThank you",
  );
});

test("a table keeps its columns, with empty places and a title across the top", () => {
  const words = [
    ...line(50, 60, "Sharma Stores bill for the month of December"),
    ...line(50, 100, "Item"), ...line(200, 100, "Qty"), ...line(300, 100, "Amount"),
    ...line(50, 120, "Basmati rice"), ...line(206, 121, "2"), ...line(294, 119, "1,280.00"),
    ...line(50, 140, "Toor dal"), ...line(206, 140, "3"), ...line(306, 140, "496.50"),
    ...line(50, 160, "Total"), ...line(294, 160, "1,776.50"),
  ];
  assert.deepEqual(asTable(linesInOrder(words)), [
    ["Sharma Stores bill for the month of December"],
    ["Item", "Qty", "Amount"],
    ["Basmati rice", "2", "1,280.00"],
    ["Toor dal", "3", "496.50"],
    ["Total", "", "1,776.50"],
  ]);
});

test("amounts become numbers; phone numbers, codes and dates stay as they are", () => {
  assert.equal(numberIn("1,28,000.50"), 128000.5);
  assert.equal(numberIn("₹ 640.00"), 640);
  assert.equal(numberIn("-12"), -12);
  for (const text of ["0482", "9876543210", "14/12/2026", "5 kg", "1,2", "", "=1+1"]) assert.equal(numberIn(text), null, text);
});

test("the Excel file holds numbers as numbers and never a formula", () => {
  const sheet = new TextDecoder().decode(unzipSync(excelFile("Item\tAmount\nRice\t1,280.00\n=1+1\t0482\n"))["xl/worksheets/sheet1.xml"]);
  assert.match(sheet, /<c r="B2" s="0"><v>1280<\/v><\/c>/);
  assert.match(sheet, /<c r="A3" t="inlineStr"><is><t xml:space="preserve">=1\+1</);
  assert.match(sheet, /<c r="B3" t="inlineStr"><is><t xml:space="preserve">0482</);
  assert.doesNotMatch(sheet, /<f>/);
});
