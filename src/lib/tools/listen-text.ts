export const RATE = 16_000;
export type Sentence = { from: number; to: number; text: string };

/** How loud each twentieth of a second is. */
const BLOCK = RATE / 20;
const loudness = (sound: Float32Array) =>
  Float32Array.from({ length: Math.ceil(sound.length / BLOCK) }, (_, i) => {
    const part = sound.subarray(i * BLOCK, (i + 1) * BLOCK);
    return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
  });

/** Raises soft voices to the level of loud ones, in place: the model skips someone far from the microphone. */
export function level(sound: Float32Array) {
  const loud = loudness(sound);
  const hush = loud.slice().sort()[Math.floor(loud.length / 10)] ?? 0;
  const reach = 40; // Two seconds each way.
  const gains = loud.map((_, i) => {
    const near = loud.subarray(Math.max(0, i - reach), i + reach + 1).reduce((a, b) => Math.max(a, b), 0);
    // Where nothing stands out from the background, leave it alone.
    return near > hush * 3 && near > 0.0003 ? Math.max(1, 0.12 / near) : 1;
  });
  for (let i = 0; i < sound.length; i++) {
    const at = i / BLOCK - 0.5;
    const left = Math.max(0, Math.floor(at));
    const right = Math.min(gains.length - 1, left + 1);
    const share = Math.min(1, Math.max(0, at - left));
    sound[i] = Math.max(-1, Math.min(1, sound[i] * (gains[left] * (1 - share) + gains[right] * share)));
  }
}

/**
 * Cuts a recording into pieces of up to 28 seconds, at the quietest moment near the end of each, so that no
 * word is cut in half. Pieces with no sound in them are left out.
 */
export function pieces(sound: Float32Array) {
  const step = BLOCK;
  const loud = loudness(sound);
  const longest = 28 * 20;
  const out: { from: number; to: number }[] = [];
  for (let from = 0; from < loud.length; ) {
    let to = loud.length;
    if (to - from > longest) {
      let best = Infinity;
      for (let i = from + 15 * 20; i < from + longest; i++) {
        const quiet = loud[i - 1] + loud[i] + loud[i + 1];
        if (quiet <= best) [best, to] = [quiet, i];
      }
    }
    if (loud.subarray(from, to).some((v) => v > 0.002)) out.push({ from: from * step, to: Math.min(sound.length, to * step) });
    from = to;
  }
  return out;
}

export const clock = (seconds: number) => {
  const s = Math.floor(seconds);
  const two = (n: number) => String(n).padStart(2, "0");
  return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
};

/** Running text, with a new paragraph after a pause or when one gets long. */
export function asParagraphs(found: Sentence[]) {
  let out = "";
  let length = 0;
  found.forEach((s, i) => {
    const last = found[i - 1];
    if (!last) return void ((out = s.text), (length = s.text.length));
    const ended = /[.?!]$/.test(last.text);
    if (s.from - last.to > 2 || (ended && length > 500)) {
      out += `\n\n${s.text}`;
      length = s.text.length;
    } else {
      out += ` ${s.text}`;
      length += s.text.length;
    }
  });
  return out;
}

export const withTimes = (found: Sentence[]) => found.map((s) => `[${clock(s.from)}] ${s.text}`).join("\n");
