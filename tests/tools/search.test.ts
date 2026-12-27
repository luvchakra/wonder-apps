import assert from "node:assert/strict";
import { test } from "node:test";
import { searchTools } from "../../src/lib/tools/search";

const first = (q: string) => searchTools(q).found[0].slug;

test("everyday words find the right tool", () => {
  for (const [typed, slug] of [
    ["reduce photo size", "compress-image"],
    ["ssc signature", "ssc-signature-resizer"],
    ["neet photo size", "neet-photo-signature-resizer"],
    ["sbi po signature", "bank-exam-photo-signature-resizer"],
    ["upsc", "upsc-photo-signature-resizer"],
    ["exam photo", "exam-photo-signature-size"],
    ["make picture smaller", "compress-image"],
    ["unlock pdf", "remove-pdf-password"],
    ["bank statement password", "remove-pdf-password"],
    ["print passport photos", "passport-photo-sheet"],
    ["add name on photo", "photo-with-name-and-date"],
    ["increase photo size", "increase-image-size-in-kb"],
    ["whatsapp chat to pdf", "whatsapp-chat-to-pdf"],
    ["print whatsapp messages", "whatsapp-chat-to-pdf"],
    ["eml to pdf", "email-to-pdf"],
    ["outlook msg", "email-to-pdf"],
    ["meesho label", "meesho-flipkart-label-crop"],
    ["thermal printer", "meesho-flipkart-label-crop"],
    ["bank statement to excel", "bank-statement-to-excel"],
    ["tally", "bank-statement-to-excel"],
    ["ats resume checker", "resume-checker"],
    ["job description", "resume-checker"],
    ["remove bg", "remove-background"],
    ["background remover", "remove-background"],
    ["make transparent", "remove-background"],
    ["qr code", "qr-code-generator"],
    ["upi qr", "qr-code-generator"],
    ["fill form", "fill-pdf-form"],
    ["image to text", "image-to-word-excel"],
    ["pdf to word", "image-to-word-excel"],
    ["photo to excel", "image-to-word-excel"],
    ["unblur image", "sharpen-blurry-photo"],
    ["photo enhancer", "sharpen-blurry-photo"],
    ["make picture clear", "sharpen-blurry-photo"],
    ["transcribe audio", "audio-to-text"],
    ["mp3 to text", "audio-to-text"],
    ["voice note to text", "audio-to-text"],
    ["ocr hindi", "image-to-word-excel"],
    ["type on pdf", "fill-pdf-form"],
    ["png to svg", "picture-to-svg"],
    ["vectorize logo", "picture-to-svg"],
    ["join pdf", "merge-pdf"],
    ["combine files into one", "merge-pdf"],
    ["remove pages", "split-pdf"],
    ["passport photo", "passport-photo-sheet"],
    ["crop photo to pixels", "photo-resizer"],
    ["clean signature", "signature-resizer"],
    ["esign contract", "sign-pdf"],
    ["photos to pdf", "jpg-to-pdf"],
    ["image 20kb", "compress-image-to-20kb"],
    ["compress to 50 KB", "compress-image-to-50kb"],
    ["marge pdf", "merge-pdf"],
    ["comprss", "compress-image"],
  ])
    assert.deepEqual([typed, first(typed), searchTools(typed).exact], [typed, slug, true]);
});

test("a half-typed word already finds something", () => {
  assert.equal(first("mer"), "merge-pdf");
  assert.equal(first("sig"), "signature-resizer");
});

test("what no tool does shows the closest tools and says so", () => {
  for (const typed of ["pdf to powerpoint", "calculator", "compress to 200 kb", "🙂", "the"]) {
    const { found, exact } = searchTools(typed);
    assert.ok(found.length > 0, typed);
    if (typed !== "the") assert.equal(exact, false, typed);
  }
  assert.equal(first("compress to 200 kb"), "compress-image");
  assert.deepEqual(searchTools("compress image").found.map((t) => t.slug), ["compress-image"]);
});
