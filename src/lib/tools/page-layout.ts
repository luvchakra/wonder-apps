import type { Word } from "./words";

/** One printed line in reading order. `part` changes where the reader saw a new block of text. */
export type Line = Word & { words: Word[]; part: number };

const right = (w: Word) => w.x + w.w;
const LIST = /^([•▪●○◦*–—-]|\(?(?:\d{1,3}|[a-zA-Z]|[ivx]{2,4})[.)])\s/;

/** Boxes in the file's own order, joined into lines. */
export function linesInOrder(words: Word[]): Line[] {
  const lines: Line[] = [];
  for (const word of words) {
    const last = lines.at(-1);
    const same = last && Math.abs(word.y + word.h - (last.y + last.h)) <= Math.max(2, Math.min(word.h, last.h) * 0.4) && word.x >= right(last) - word.h;
    if (!same) {
      lines.push({ ...word, words: [word], part: 0 });
      continue;
    }
    // PDFs often store one word in pieces; only a real gap is a space.
    last.text += (word.x - right(last) > last.h * 0.12 ? " " : "") + word.text;
    last.w = right(word) - last.x;
    last.words.push(word);
  }
  return lines;
}

/** Plain text with the page's line breaks taken out of its paragraphs. */
export function asText(lines: Line[]): string {
  let out = "";
  lines.forEach((line, i) => {
    const last = lines[i - 1];
    if (!last) return void (out = line.text);
    const height = Math.min(last.h, line.h);
    const gap = line.y - (last.y + last.h);
    const apart = last.part !== line.part || gap > height * 1.1 || gap < -height * 2;
    if (apart) return void (out += `\n\n${line.text}`);
    const near = lines.slice(Math.max(0, i - 12), i + 12).filter((l) => l.part === line.part && l.x < right(line) && right(l) > line.x);
    const edge = Math.max(...near.map(right));
    // The line ran on if the next word had no room left on it; otherwise it ended on purpose.
    const next = (line.text.split(" ")[0].length / line.text.length) * line.w + height / 2;
    const full = edge - right(last) < Math.max(next, (edge - last.x) * 0.1) && last.text.split(" ").length > 3;
    if (!full || LIST.test(line.text)) return void (out += `\n${line.text}`);
    out = /[a-z]-$/.test(out) && /^[a-z]/.test(line.text) ? out.slice(0, -1) + line.text : `${out} ${line.text}`;
  });
  return out;
}

/** Rows and columns, by where things stand on the page. */
export function asTable(lines: Line[]): string[][] {
  // Every word takes its line's height, so a comma or a "g" doesn't fall out of its row.
  const words = lines.flatMap((line) => line.words.map((w) => ({ ...w, y: line.y, h: line.h })));
  const rows: Word[][] = [];
  for (const word of words.sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2))) {
    const row = rows.at(-1);
    const middle = row && row.reduce((sum, w) => sum + w.y + w.h / 2, 0) / row.length;
    if (row && Math.abs(word.y + word.h / 2 - middle!) < Math.min(word.h, row[0].h) * 0.6) row.push(word);
    else rows.push([word]);
  }
  const cells = rows.map((row) => {
    const joined: Word[] = [];
    for (const word of row.sort((a, b) => a.x - b.x)) {
      const last = joined.at(-1);
      if (last && word.x - right(last) < Math.max(last.h, word.h) * 0.9) {
        last.text += ` ${word.text}`;
        last.w = right(word) - last.x;
      } else joined.push({ ...word });
    }
    return joined;
  });

  // Columns are the stretches of the page's width that most rows use; titles across the page don't count.
  const real = cells.filter((row) => row.length > 1);
  if (!real.length) return cells.map((row) => row.map((c) => c.text));
  const edges = [...new Set(real.flat().flatMap((c) => [c.x, right(c)]))].sort((a, b) => a - b);
  const columns: { from: number; to: number }[] = [];
  let open = false;
  for (let i = 0; i < edges.length - 1; i++) {
    const [from, to] = [edges[i], edges[i + 1]];
    const used = real.filter((row) => row.some((c) => c.x < to && right(c) > from)).length > real.length * 0.12;
    if (used && open) columns.at(-1)!.to = to;
    else if (used) columns.push({ from, to });
    open = used;
  }
  return cells.map((row) => {
    const out = columns.map(() => "");
    for (const cell of row) {
      const over = columns.map((c) => Math.min(c.to, right(cell)) - Math.max(c.from, cell.x));
      // A title that runs across several columns goes in the first of them.
      const at = row.length === 1 ? over.findIndex((o) => o > 0) : over.indexOf(Math.max(...over));
      const into = Math.max(0, at);
      out[into] = out[into] ? `${out[into]} ${cell.text}` : cell.text;
    }
    while (out.length > 1 && !out.at(-1)) out.pop();
    return out;
  });
}

/** A number a spreadsheet can add up, or null. Phone numbers, codes and anything with a leading zero stay as text. */
export function numberIn(text: string): number | null {
  const plain = text.trim().replace(/^(?:₹|Rs\.?|\$|€|£)\s*/i, "");
  if (!/^-?(\d{1,3}(,\d{2,3})*|\d+)(\.\d+)?$/.test(plain)) return null;
  const digits = plain.replace(/[,-]/g, "");
  if (/^0\d/.test(digits) || digits.replace(/\..*/, "").length > 9) return null;
  return Number(plain.replace(/,/g, ""));
}
