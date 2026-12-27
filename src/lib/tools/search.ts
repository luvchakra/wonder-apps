import { examFor, exams } from "@/content/exams";
import { EXAM_HUB, isFixedSize, tools, type ToolPage } from "@/content/tools";

/** Words people use for a job that aren't in the tool's name. */
const SAME_JOB: Record<ToolPage["tool"], string> = {
  compress: "compress resize reduce shrink smaller small less lower size file weight photo picture image jpg jpeg png heic webp",
  resize: "resize size crop cut dimensions pixels cm mm form application exam photo picture image",
  "images-to-pdf": "convert turn create change photo photos picture pictures image images scan scans jpg jpeg png document pdf",
  merge: "merge join combine add attach together into one single files documents pages pdf",
  split: "split separate extract remove delete take out cut divide pages page part pdf",
  unlock: "unlock open remove delete password protected locked secure bank statement payslip salary slip aadhaar pdf",
  chat: "whatsapp whats app chat chats export exported backup save print message messages conversation convert zip txt photos media pdf",
  email: "email emails mail eml msg outlook gmail thunderbird convert save print merge combine many attachment attachments archive pdf",
  labels: "meesho flipkart shipping label labels crop cut courier thermal printer 4x6 a4 sku sort invoice seller order orders print ecommerce pdf",
  bank: "bank statement passbook account convert excel xlsx csv tally xml spreadsheet transactions accounting hdfc sbi icici axis kotak pdf",
  resume: "resume cv ats checker check scan score keywords job description advert match apply application friendly biodata",
  cutout: "remove remover delete erase change background bg transparent see through cut out cutout white plain backdrop photo picture image product logo png",
  qr: "qr code maker generator create make barcode scan link url website wifi upi payment gpay phonepe whatsapp vcard contact menu free permanent expire logo",
  fill: "fill fillable form type write text on add edit editor tick check box date complete application pdf filler",
  sharpen: "sharpen sharp sharper unblur deblur blur blurry blurred fix clear clearer enhance enhancer improve quality restore old hd 4k upscale upscaler enlarge photo picture image",
  listen: "audio voice speech sound recording record transcribe transcription transcript transcriber text convert mp3 m4a wav ogg opus mp4 video meeting lecture interview note notes dictation english word",
  scan: "ocr text read reader extract copy convert scan scanned scanner photo picture image screenshot jpg jpeg png pdf word docx doc excel xlsx editable table hindi english type",
  svg: "svg vector vectorize trace convert png jpg jpeg picture image logo cricut sticker cut file scalable",
  grow: "increase bigger larger raise more add grow size kb photo picture image jpg jpeg png minimum",
  sign: "sign signature esign signing autograph draw initials agreement contract lease document pdf",
};
const ONLY_HERE: Record<string, string> = {
  "photo-resizer": "passport visa id portrait",
  "passport-photo-sheet": "passport visa id print printing sheet 4x6 a4 copies photos paper cut",
  "photo-with-name-and-date": "add name date dob stamp write text under below exam tnpsc upsc ssc psc",
  "signature-resizer": "signature sign background clean white ink crop",
  [EXAM_HUB]: `exam exams form official notice kb signature ${exams.map((e) => e.words).join(" ")}`,
  ...Object.fromEntries(exams.map((e) => [e.slug, `exam signature sign ${e.words}`])),
};
/** Skipped, "kb" among them: the number before it is what tells the sizes apart. */
const FILLER = new Set("a an and the my me i to in for of on or is it how do can want need with please make tool free online from under below than kb".split(" "));

const wordsIn = (text: string) =>
  text
    .toLowerCase()
    .replace(/(\d)([a-z])/g, "$1 $2")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !FILLER.has(w));

const index = tools.map((tool) => ({ tool, name: wordsIn(tool.name), words: wordsIn(`${SAME_JOB[tool.tool]} ${ONLY_HERE[tool.slug] ?? ""}`) }));

/** True when the words differ by one letter added, dropped or changed, or two neighbours swapped. */
function typo(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
function closeness(typed: string, word: string) {
  if (typed === word) return 4;
  if (/\d/.test(typed)) return 0;
  if (word.startsWith(typed) || (word.length > 3 && typed.startsWith(word))) return 3;
  return typo(typed, word) ? 2 : 0;
}

/**
 * The tools that fit what someone typed, best first. `exact` is false when part of it matched nothing, so
 * the page can say these are only the closest. Runs in the browser; what is typed goes nowhere.
 */
export function searchTools(query: string): { found: ToolPage[]; exact: boolean } {
  const typed = wordsIn(query);
  const ranked = index
    // A fixed size shows only to someone who typed that size.
    .filter(({ tool }) => !isFixedSize(tool) || typed.includes(String(tool.targetKb)))
    // An exam's page shows only to someone who typed that exam.
    .filter(({ tool }) => !examFor(tool.slug) || wordsIn(examFor(tool.slug)!.name).some((w) => typed.includes(w)))
    .map(({ tool, name, words }) => {
      const each = typed.map((t) => Math.max(0, ...name.map((w) => closeness(t, w) * 1.5), ...words.map((w) => closeness(t, w))));
      return { tool, score: each.reduce((a, b) => a + b, 0), all: each.every(Boolean) };
    })
    .sort((a, b) => b.score - a.score);
  const best = ranked[0].score;
  if (!best) return { found: ["compress-image", "photo-resizer", "sign-pdf", "merge-pdf"].map((slug) => tools.find((t) => t.slug === slug)!), exact: false };
  const exact = ranked.some((r) => r.all);
  return { found: ranked.filter((r) => (exact ? r.all : r.score >= best * 0.6)).slice(0, 5).map((r) => r.tool), exact };
}
