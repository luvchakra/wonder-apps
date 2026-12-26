/** A piece of text and its box, measured from the top left of the page in PDF points. */
export type Word = { text: string; x: number; y: number; w: number; h: number };

/** Groups words that sit on one line, top to bottom, each line left to right. */
export function linesOf(words: Word[]): Word[][] {
  const lines: Word[][] = [];
  for (const word of [...words].sort((a, b) => a.y + a.h - (b.y + b.h) || a.x - b.x)) {
    const line = lines.at(-1);
    const base = line && line[0].y + line[0].h;
    if (line && Math.abs(word.y + word.h - base!) <= Math.max(2, Math.min(word.h, line[0].h) * 0.4)) line.push(word);
    else lines.push([word]);
  }
  return lines.map((line) => line.sort((a, b) => a.x - b.x));
}

export const textOf = (line: Word[]) => line.map((w) => w.text).join(" ").replace(/\s+/g, " ");
