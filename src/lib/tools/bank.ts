import { readStatement, StatementError, type Statement } from "./bank-parse";
import { readPdf, wordsOf } from "./reader";
import { csv, tally, workbook } from "./sheet-file";
import { baseName, download, el, onFiles, run, say, UserError, working } from "./ui";

const money = (paise: number) => (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (d: Date) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

export function mountBank(root: HTMLElement) {
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const open = el<HTMLButtonElement>(root, "[data-open]");
  const password = el<HTMLInputElement>(root, "[data-password]");
  const as = el<HTMLSelectElement>(root, "[data-as]");
  const work = el(root, "[data-work]");
  const locked = el(root, "[data-locked]");
  let file: File | null = null;
  let statement: Statement | null = null;

  const read = (button: HTMLButtonElement) =>
    run(root, button, async () => {
      if (!file) return;
      work.hidden = true;
      statement = null;
      await working(root, "Reading the statement…");
      let pdf;
      try {
        pdf = await readPdf(file, password.value || undefined);
      } catch (error) {
        locked.hidden = !(error instanceof UserError && /password/i.test(error.message));
        throw error;
      }
      locked.hidden = true;
      password.value = "";
      const pages = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        await working(root, `Reading page ${n} of ${pdf.numPages}…`, (n - 1) / pdf.numPages);
        pages.push(await wordsOf(await pdf.getPage(n)));
      }
      void pdf.loadingTask.destroy();
      try {
        statement = readStatement(pages);
      } catch (error) {
        throw error instanceof StatementError ? new UserError(error.message) : error;
      }
      show(statement);
    });

  function show({ entries, opening }: Statement) {
    const sum = (sign: number) => entries.reduce((total, e) => (Math.sign(e.change) === sign ? total + Math.abs(e.change) : total), 0);
    el(root, "[data-loaded]").textContent = `${entries.length.toLocaleString("en-IN")} ${entries.length === 1 ? "transaction" : "transactions"}, ${date(entries[0].date)} to ${date(entries.at(-1)!.date)}`;
    const facts: [string, number][] = [["Opening balance", opening], ["Money in", sum(1)], ["Money out", sum(-1)], ["Closing balance", entries.at(-1)!.balance]];
    el(root, "[data-totals]").replaceChildren(
      ...facts.map(([label, value]) => {
        const item = document.createElement("li");
        const name = document.createElement("span");
        name.textContent = label;
        const amount = document.createElement("b");
        amount.textContent = money(value);
        item.append(name, amount);
        return item;
      }),
    );
    el(root, "[data-rows]").replaceChildren(
      ...entries.slice(0, 8).map((e) => {
        const row = document.createElement("tr");
        for (const text of [date(e.date), e.text, e.change < 0 ? money(-e.change) : "", e.change > 0 ? money(e.change) : "", money(e.balance)]) row.insertCell().textContent = text;
        return row;
      }),
    );
    work.hidden = false;
    say(root, "Every balance adds up. Compare the four totals with your statement before you use the file.");
  }

  onFiles(root, ([picked]) => {
    file = picked;
    password.value = "";
    void read(go);
  });
  open.addEventListener("click", () => read(open));
  password.addEventListener("keydown", (e) => e.key === "Enter" && read(open));
  as.addEventListener("change", () => (el(root, "[data-tally]").hidden = as.value !== "tally"));

  go.addEventListener("click", () =>
    run(root, go, async () => {
      if (!file || !statement) return;
      const name = baseName(file.name);
      const { entries } = statement;
      await working(root, "Making your file…");
      if (as.value === "xlsx") download(new Blob([workbook(entries) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${name}.xlsx`);
      else if (as.value === "csv") download(new Blob([csv(entries)], { type: "text/csv" }), `${name}.csv`);
      else {
        const bank = el<HTMLInputElement>(root, "[data-bank]").value.trim();
        const other = el<HTMLInputElement>(root, "[data-other]").value.trim();
        if (!bank || !other) throw new UserError("Type both ledger names, exactly as they are in Tally.");
        download(new Blob([tally(entries, bank, other)], { type: "text/xml" }), `${name} Tally.xml`);
      }
      say(root, "Saved. Every balance adds up.");
    }),
  );
}
