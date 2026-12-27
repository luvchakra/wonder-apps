import { FILES_HOST } from "@/content/files-host";
import { asParagraphs, clock, level, pieces, RATE, withTimes, type Sentence } from "./listen-text";
import { textButtons } from "./text-buttons";
import { el, onFiles, run, say, UserError, working } from "./ui";

const MAX_MINUTES = 120;
const MODEL = `${FILES_HOST}/speech-1`;
const FAILED = "The speech reader could not load. Check your connection and try again. Very old browsers can’t run it.";

type Files = Record<string, unknown>;
type Reply = { ready?: true; files?: Files; loaded?: number; found?: Sentence[]; failed?: string };

let crew: Promise<Worker[]> | null = null;
let loading: (part: number) => void = () => {};

const answer = (worker: Worker, message: unknown, hand: Transferable[] = []) =>
  new Promise<Reply>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (data.loaded !== undefined) loading(data.loaded);
      else if (data.failed) reject(new Error(data.failed));
      else resolve(data);
    };
    worker.onerror = () => reject(new Error("The worker could not start."));
    worker.postMessage(message, hand);
  });

/** Loads the model once. A computer with cores to spare gets a second worker, which halves the wait. */
function start() {
  crew ??= (async () => {
    const workers = [new Worker("/listen/worker.mjs", { type: "module" })];
    const two = (navigator.hardwareConcurrency || 2) >= 6 && !/Mobi|Android|iPad/i.test(navigator.userAgent);
    try {
      const { files } = await answer(workers[0], { base: MODEL, share: two });
      if (two) {
        workers.push(new Worker("/listen/worker.mjs", { type: "module" }));
        await answer(workers[1], { files });
      }
      return workers;
    } catch (error) {
      workers.forEach((worker) => worker.terminate());
      throw error;
    }
  })().catch((error) => {
    console.error(error);
    crew = null;
    throw new UserError(FAILED);
  });
  return crew;
}

/** The sound of a recording or a video, as one channel at the speed the model hears. */
async function soundOf(file: File) {
  let decoded: AudioBuffer;
  try {
    decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new UserError(`${file.name} could not be opened. Your browser can’t play this kind of file, or it is too large. Try an MP3, M4A or WAV copy.`);
  }
  if (decoded.duration > MAX_MINUTES * 60) throw new UserError(`This recording is ${clock(decoded.duration)} long. Cut it into parts of up to ${MAX_MINUTES / 60} hours.`);
  const sound = decoded.getChannelData(0);
  for (let c = 1; c < decoded.numberOfChannels; c++) decoded.getChannelData(c).forEach((v, i) => (sound[i] += v));
  if (decoded.numberOfChannels > 1) sound.forEach((v, i) => (sound[i] = v / decoded.numberOfChannels));
  level(sound);
  return sound;
}

export function mountListen(root: HTMLElement) {
  const box = el<HTMLTextAreaElement>(root, "[data-text]");
  const layout = el<HTMLSelectElement>(root, "[data-layout]");
  const stop = el<HTMLButtonElement>(root, "[data-stop]");
  let source = "recording";
  let found: Sentence[] = [];
  let job = 0;

  const show = () => {
    // Follow the text as it comes in, unless the reader has scrolled up.
    const follow = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.value = layout.value === "times" ? withTimes(found) : asParagraphs(found);
    if (follow) box.scrollTop = box.scrollHeight;
  };

  const work = async (file: File, mine: number) => {
    const still = () => mine === job;
    await working(root, "Opening the recording…");
    const sound = await soundOf(file);
    const queue = pieces(sound);
    if (!still()) return;
    if (!queue.length) throw new UserError("This recording is silent.");
    loading = (part) => still() && void working(root, "Loading the speech reader, once, about 80 MB…", part);
    await working(root, "Getting the speech reader ready…");
    const workers = await start();
    if (!still()) return;
    source = file.name;
    const parts: Sentence[][] = queue.map(() => []);
    const total = queue.length;
    let next = 0;
    let done = 0;
    const began = performance.now();
    found = [];
    show();
    layout.disabled = box.readOnly = true;
    el(root, "[data-work]").hidden = false;
    stop.hidden = false;
    const tell = () => {
      const left = ((performance.now() - began) / Math.max(1, done)) * (total - done);
      void working(root, `Listening${done > 1 && left > 20_000 ? `, about ${left > 90_000 ? `${Math.round(left / 60_000)} minutes` : "a minute"} left` : ""}…`, done / total);
    };
    tell();
    try {
      await Promise.all(
        workers.map(async (worker) => {
          while (next < total && still()) {
            const i = next++;
            const piece = sound.slice(queue[i].from, queue[i].to);
            const reply = await answer(worker, { sound: piece, from: queue[i].from }, [piece.buffer]);
            if (!still()) return;
            parts[i] = reply.found ?? [];
            done++;
            found = parts.flat();
            show();
            tell();
          }
        }),
      );
    } catch (error) {
      console.error(error);
      workers.forEach((worker) => worker.terminate());
      crew = null;
      if (still()) throw new UserError("Your device ran out of memory. What was heard so far is below. Close other tabs, or try a shorter part.");
    }
    if (!still()) return;
    if (!found.length) throw new UserError("No speech was heard. This works for spoken English, not for songs or other languages.");
    say(root, "Done. Check names and numbers before you use it.");
  };

  const finish = () => {
    layout.disabled = box.readOnly = false;
    stop.hidden = true;
  };
  onFiles(root, ([file]) => {
    const mine = ++job;
    void run(root, null, () => work(file, mine)).finally(() => mine === job && finish());
  });
  stop.addEventListener("click", () => {
    job++;
    finish();
    say(root, found.length ? "Stopped. What was heard so far is below." : "Stopped.");
  });
  layout.addEventListener("change", show);

  textButtons(root, box, () => source, {
    word: ["docx", async (text) => (await import("./text-files")).wordFile(text)],
    txt: ["txt", async (text) => new Blob([`\uFEFF${text.replace(/\n/g, "\r\n")}\r\n`], { type: "text/plain" })],
  });
}
