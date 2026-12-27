// The sums around the speech model: sound to the picture it reads, and its answers to words. No browser or
// model needed here, so tests/tools/speech.test.ts can run it.

const RATE = 16000;
/** The model always looks at 30 seconds. */
const FRAMES = 3000;
const MELS = 80;
const WINDOW = 400;
const HOP = 160;
const BINS = WINDOW / 2 + 1;

const toMel = (hz) => (hz < 1000 ? (3 * hz) / 200 : 15 + (Math.log(hz / 1000) * 27) / Math.log(6.4));
const toHz = (mel) => (mel < 15 ? (200 * mel) / 3 : 1000 * Math.exp((Math.log(6.4) * (mel - 15)) / 27));

/** Which part of the spectrum each of the 80 bands listens to (Slaney's scale, as the model was trained with). */
export function melBands() {
  const edges = Array.from({ length: MELS + 2 }, (_, i) => toHz((toMel(RATE / 2) * i) / (MELS + 1)));
  return Array.from({ length: MELS }, (_, m) => {
    const [low, mid, high] = edges.slice(m, m + 3);
    return Float32Array.from({ length: BINS }, (_, k) => {
      const hz = (k * RATE) / WINDOW;
      return (Math.max(0, Math.min((hz - low) / (mid - low), (high - hz) / (high - mid))) * 2) / (high - low);
    });
  });
}

let tables;
function prepare() {
  const half = WINDOW / 2;
  const [cos, sin] = [Math.cos, Math.sin].map((f) => Float32Array.from({ length: WINDOW }, (_, i) => f((2 * Math.PI * i) / WINDOW)));
  const hann = Float32Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW));
  const bands = melBands().map((band) => {
    const from = band.findIndex((v) => v > 0);
    const to = band.findLastIndex((v) => v > 0) + 1;
    return { from, weights: band.slice(from, to) };
  });
  return { half, cos, sin, hann, bands };
}

/** Up to 30 seconds of sound as the picture the model reads: 80 bands by 3000 moments. */
export function spectrogram(sound) {
  const { half, cos, sin, hann, bands } = (tables ??= prepare());
  const out = new Float32Array(MELS * FRAMES).fill(-10);
  // The ends are mirrored, as in training.
  const at = (i) => sound[i < 0 ? -i : i] ?? 0;
  const even = new Float32Array(half + 1);
  const odd = new Float32Array(half + 1);
  const power = new Float32Array(BINS);
  const used = Math.min(FRAMES, Math.ceil((sound.length + half) / HOP) + 1);
  for (let t = 0; t < used; t++) {
    const start = t * HOP - half;
    const x = (n) => at(start + n) * hann[n];
    even[0] = x(0);
    odd[0] = odd[half] = 0;
    even[half] = x(half);
    for (let n = 1; n < half; n++) {
      const [a, b] = [x(n), x(WINDOW - n)];
      even[n] = a + b;
      odd[n] = a - b;
    }
    for (let k = 0; k < BINS; k++) {
      let re = 0;
      let im = 0;
      for (let n = 0, i = 0; n <= half; n++, i = (i + k) % WINDOW) {
        re += even[n] * cos[i];
        im += odd[n] * sin[i];
      }
      power[k] = re * re + im * im;
    }
    bands.forEach(({ from, weights }, m) => {
      let sum = 0;
      for (let k = 0; k < weights.length; k++) sum += weights[k] * power[from + k];
      out[m * FRAMES + t] = Math.log10(Math.max(1e-10, sum));
    });
  }
  const floor = out.reduce((a, b) => Math.max(a, b), -Infinity) - 8;
  return out.map((v) => (Math.max(v, floor) + 4) / 4);
}

const END = 50257;
export const START = [50258, 50259, 50359]; // Begin, English, write down what is said.
const NO_SPEECH = 50362;
const ZERO = 50364; // The first time mark, 0.00 s; each next one is 0.02 s later.
const LAST = 51864;
// Sounds and signs such as "♪" and "((" that the model puts where nobody speaks.
const NEVER = [1, 2, 7, 8, 9, 10, 14, 25, 26, 27, 28, 29, 31, 58, 59, 60, 61, 62, 63, 90, 91, 92, 93, 359, 503, 522, 542, 873, 893, 902, 918, 922, 931, 1350, 1853, 1982, 2460, 2627, 3246, 3253, 3268, 3536, 3846, 3961, 4183, 4667, 6585, 6647, 7273, 9061, 9383, 10428, 10929, 11938, 12033, 12331, 12562, 13793, 14157, 14635, 15265, 15618, 16553, 16604, 18362, 18956, 20075, 21675, 22520, 26130, 26161, 26435, 28279, 29464, 31650, 32302, 32470, 36865, 42863, 47425, 49870, 50254];

/** The next token: the likeliest one that the rules for time marks allow. */
export function choose(scores, said) {
  for (const id of NEVER) scores[id] = -Infinity;
  for (let id = END + 1; id < ZERO; id++) scores[id] = -Infinity;
  const isTime = (id) => id >= ZERO;
  const last = said.at(-1);
  if (!said.length) {
    // Begin with a time in the first second.
    scores.fill(-Infinity, 0, ZERO);
    scores.fill(-Infinity, ZERO + 51);
  } else if (isTime(last)) {
    // Marks come in pairs: one ends a sentence, the next begins another.
    if (said.length === 1 || isTime(said.at(-2))) scores.fill(-Infinity, ZERO);
    else scores.fill(-Infinity, 0, END);
  }
  const latest = said.findLast(isTime);
  if (latest !== undefined) scores.fill(-Infinity, ZERO, latest + (isTime(last) && !isTime(said.at(-2) ?? ZERO) ? 0 : 1));

  let top = -Infinity;
  for (const v of scores) if (v > top) top = v;
  // If a time mark is likelier than all words together, it is a time mark.
  let [words, times] = [0, 0];
  let [word, time] = [END, ZERO];
  for (let id = 0; id <= LAST && id < scores.length; id++) {
    const share = Math.exp(scores[id] - top);
    if (id < ZERO) {
      words = Math.max(words, share);
      if (scores[id] > scores[word]) word = id;
    } else {
      times += share;
      if (scores[id] > scores[time]) time = id;
    }
  }
  return times > words ? time : word;
}

/** How likely it is that nobody speaks, from the scores after the very first token. */
export function silence(scores) {
  let top = -Infinity;
  for (const v of scores) if (v > top) top = v;
  let all = 0;
  for (const v of scores) all += Math.exp(v - top);
  return Math.exp(scores[NO_SPEECH] - top) / all;
}

/** True once the model says the same thing over and over, which it does with music and noise. */
export function stuck(said) {
  const words = said.filter((id) => id < END);
  for (let size = 1; size <= 12; size++) {
    const times = size < 4 ? 6 : 4;
    const tail = words.slice(-size * times);
    if (tail.length === size * times && tail.every((id, i) => id === tail[i % size])) return true;
  }
  return false;
}

/** The model spells bytes as letters; this turns them back. */
const byteOf = (() => {
  const plain = [...Array(256).keys()].filter((b) => (b > 32 && b < 127) || (b > 160 && b < 256 && b !== 173));
  const map = new Map(plain.map((b) => [String.fromCharCode(b), b]));
  let next = 256;
  for (let b = 0; b < 256; b++) if (!plain.includes(b)) map.set(String.fromCharCode(next++), b);
  return map;
})();

/** Sentences with their start and end in seconds. `words` is the model's word list. */
export function sentences(said, words, offset, length) {
  const out = [];
  let from = 0;
  let ids = [];
  const flush = (to) => {
    const bytes = ids.flatMap((id) => [...(words[id] ?? "")].map((c) => byteOf.get(c) ?? 32));
    const text = new TextDecoder().decode(new Uint8Array(bytes)).trim();
    if (text) out.push({ from: offset + from, to: offset + Math.min(length, Math.max(from, to)), text });
    ids = [];
  };
  for (const id of said) {
    if (id >= ZERO) {
      const time = (id - ZERO) * 0.02;
      flush(time);
      from = time;
    } else if (id < END) ids.push(id);
  }
  flush(length);
  return out;
}

/** The last time the model marked, in seconds. */
export function lastTime(said) {
  const id = said.findLast((v) => v >= ZERO);
  return said.filter((v) => v >= ZERO).length > 1 ? (id - ZERO) * 0.02 : undefined;
}

/** How loud each twentieth of a second is. */
export function loudness(sound) {
  const step = RATE / 20;
  return Float32Array.from({ length: Math.ceil(sound.length / step) }, (_, i) => {
    const part = sound.subarray(i * step, (i + 1) * step);
    return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
  });
}

export { END };
