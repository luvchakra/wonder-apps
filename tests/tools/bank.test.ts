import assert from "node:assert/strict";
import test from "node:test";
import { readStatement, StatementError } from "../../src/lib/tools/bank-parse";
import { csv, tally } from "../../src/lib/tools/sheet-file";
import type { Word } from "../../src/lib/tools/words";

/* Made-up statements. `>` in front of a text sets it against a right edge, as amounts are. */
type Cell = [text: string, x: number];
const page = (lines: [y: number, ...Cell[]][]): Word[] =>
  lines.flatMap(([y, ...cells]) =>
    cells.map(([text, x]) => {
      const right = text.startsWith(">");
      const t = right ? text.slice(1) : text;
      const w = t.length * 4;
      return { text: t, x: right ? x - w : x, y, w, h: 8 };
    }),
  );

const narrow: [number, ...Cell[]][] = [
  [80, ["Statement of account", 30]],
  [100, ["Date", 40], ["Narration", 130], ["Chq./Ref.No.", 290], ["Value Dt", 360], ["Withdrawal Amt.", 410], ["Deposit Amt.", 490], ["Closing Balance", 560]],
  [115, ["01/04/24", 35], ["UPI-ASHA RAO-ASHA@BANK", 72], ["0000412345678", 285], ["01/04/24", 360], [">1,500.00", 470], [">48,500.00", 620]],
  [125, ["-PAYMENT FOR RENT", 72]],
  [135, ["03/04/24", 35], ["NEFT CR-SAMPLE LTD 02/04/24", 72], ["N094242", 285], ["03/04/24", 360], [">50,000.00", 545], [">98,500.00", 620]],
];

test("reads withdrawals, deposits and descriptions that run on", () => {
  const { entries, opening } = readStatement([page(narrow), page([[60, ["05/04/24", 35], ["ATM WDL", 72], ["05/04/24", 360], [">500.00", 470], [">98,000.00", 620]], [90, ["STATEMENT SUMMARY", 30]], [100, ["50,000.00", 300], ["98,000.00", 400]]])]);
  assert.equal(opening, 5_000_000);
  assert.deepEqual(
    entries.map((e) => [e.date.toISOString().slice(0, 10), e.text, e.ref, e.change, e.balance]),
    [
      ["2024-04-01", "UPI-ASHA RAO-ASHA@BANK -PAYMENT FOR RENT", "0000412345678", -150_000, 4_850_000],
      ["2024-04-03", "NEFT CR-SAMPLE LTD 02/04/24", "N094242", 5_000_000, 9_850_000],
      ["2024-04-05", "ATM WDL", "", -50_000, 9_800_000],
    ],
  );
});

test("reads dates whose year is on the next line, and a two-line heading", () => {
  const { entries } = readStatement([
    page([
      [100, ["Txn Date", 30], ["Value", 80], ["Description", 130], ["Ref No./Cheque", 270], ["Debit", 380], ["Credit", 450], ["Balance", 520]],
      [109, ["Date", 80], ["No.", 270]],
      [125, ["1 Apr", 30], ["1 Apr", 80], ["BY TRANSFER-", 130], ["TRANSFER", 270], [">2,000.00", 475], [">12,000.00", 550]],
      [134, ["2024", 30], ["2024", 80], ["UPI/CR/4091", 130], ["FROM 4897", 270]],
      [150, ["2 Apr", 30], ["2 Apr", 80], ["TO DEBIT CARD", 130], [">300.50", 402], [">11,699.50", 550]],
      [159, ["2024", 30], ["2024", 80]],
    ]),
  ]);
  assert.deepEqual(entries.map((e) => [e.date.toISOString().slice(0, 10), e.change]), [["2024-04-01", 200_000], ["2024-04-02", -30_050]]);
  assert.match(entries[0].text, /BY TRANSFER- .*UPI\/CR\/4091/);
});

test("reads centred rows, serial numbers, newest first, and Cr and Dr marks", () => {
  const centred = readStatement([
    page([
      [100, ["S No.", 20], ["Value Date", 50], ["Transaction Date", 110], ["Cheque Number", 190], ["Transaction Remarks", 270], ["Withdrawal Amount", 390], ["Deposit Amount", 470], ["Balance", 545]],
      [109, ["(INR )", 400], ["(INR )", 480], ["(INR )", 545]],
      [120, ["UPI/shop", 270]],
      [125, ["1", 25], ["02/05/2024", 50], ["01/05/2024", 115], ["-", 200], [">100.00", 440], [">0.00", 515], [">900.00", 580]],
      [130, ["groceries", 270]],
      [140, ["Salary", 270]],
      [145, ["2", 25], ["03/05/2024", 50], ["03/05/2024", 115], ["-", 200], [">0.00", 440], [">600.00", 515], [">1,500.00", 580]],
      [150, ["May", 270]],
    ]),
  ]);
  assert.deepEqual(centred.entries.map((e) => [e.date.getUTCDate(), e.text.replace("- ", ""), e.change]), [[1, "UPI/shop groceries", -10_000], [3, "Salary May", 60_000]].map(([d, t, c]) => [d, t, c]));
  const newest = readStatement([
    page([
      [100, ["Date", 30], ["Description", 100], ["Amount", 350], ["Dr/Cr", 420], ["Balance", 480]],
      [115, ["07-May-2024", 30], ["Fee", 100], [">50.00", 380], ["DR", 425], [">20.00 Dr", 520]],
      [130, ["06-May-2024", 30], ["Refund", 100], [">10.00", 380], ["CR", 425], [">30.00", 520]],
    ]),
  ]);
  assert.deepEqual(newest.entries.map((e) => [e.text, e.change, e.balance]), [["Refund", 1000, 3000], ["Fee", -5000, -2000]]);
});

test("refuses a statement that doesn’t add up, a scan and a page without balances", () => {
  const change = (row: number, cell: number, text: string) => narrow.map((line, i) => (i === row ? line.map((c, j) => (j === cell ? [text, (c as Cell)[1]] : c)) : line)) as typeof narrow;
  assert.throws(() => readStatement([page(change(4, 6, ">98,400.00"))]), (e) => e instanceof StatementError && /should be 98,500\.00.*says 98,400\.00/.test(e.message));
  // A row that could not be read breaks the chain, so it can't go missing unseen.
  assert.throws(() => readStatement([page([...narrow, [150, ["09/04/24", 35], ["LATER", 72], [">1.00", 470], [">97,000.00", 620]]])]), StatementError);
  assert.throws(() => readStatement([[]]), /scan or a photo/);
  assert.throws(() => readStatement([page([[10, ["Some", 10], ["words", 40], ["with", 80], ["no", 120], ["table", 150]]])]), /No table/);
});

test("Tally vouchers balance, and text can’t break the files", () => {
  const entries = [
    { date: new Date("2024-04-01"), text: "=A1 & <Co>", ref: "77", change: -150_050, balance: 0 },
    { date: new Date("2024-04-02"), text: 'Say "hi"', ref: "", change: 20_000, balance: 20_000 },
  ];
  const out = tally(entries, "HDFC & Co", "Suspense");
  assert.match(out, /VCHTYPE="Payment".*<DATE>20240401<.*=A1 &amp; &lt;Co&gt; Ref 77/);
  for (const voucher of out.match(/<VOUCHER .*?<\/VOUCHER>/g)!) {
    const sums = [...voucher.matchAll(/<AMOUNT>(-?[\d.]+)</g)].map((m) => Number(m[1]));
    assert.equal(sums[0] + sums[1], 0);
  }
  assert.match(out, /HDFC &amp; Co<\/LEDGERNAME><ISDEEMEDPOSITIVE>No<\/ISDEEMEDPOSITIVE><AMOUNT>1500\.50</);
  assert.match(csv(entries), /2024-04-01,"'=A1 & <Co>","77",1500\.50,,0\.00\r\n2024-04-02,"Say ""hi"""/);
});
