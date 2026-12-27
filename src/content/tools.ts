/**
 * The free tools: one page each at /tools/<slug>. Titles aim at specific searches ("compress image to
 * 50 KB"). To add a tool, add an entry here, its screen in src/components/tools/screens.tsx and its
 * script in src/lib/tools/, and add it to the home page (categories in ads.ts), the drawings (ToolArt.tsx) and the search words (src/lib/tools/search.ts).
 */
import type { AdId } from "./ads";
import { examFor } from "./exams";

export type ToolPage = {
  slug: string;
  tool: "images-to-pdf" | "compress" | "resize" | "merge" | "split" | "sign" | "unlock" | "grow" | "chat" | "email" | "labels" | "svg" | "cutout" | "qr" | "fill" | "bank" | "resume";
  /** Short name for links and cards. */
  name: string;
  blurb: string;
  title: string;
  description: string;
  h1: string;
  intro: string;
  steps: string[];
  faq: { q: string; a: string }[];
  /** The app advertised on the page: mostly WonderWorks or The Ways of the Wise (see docs/tools.md, Ads). */
  app: AdId;
  related: string[];
  /** Compress pages: starting size limit in KB. */
  targetKb?: number;
  /** Resize pages: starting preset. */
  preset?: "photo" | "signature" | "sheet" | "named" | "exam";
};

const EXAM_STEPS = ["Choose what you are uploading. The pixels and KB are filled in from the notice.", "Add the picture, then drag and zoom until it fills the frame.", "Download the JPG and upload it to your form."];

const privacy = {
  q: "Are my files uploaded anywhere?",
  a: "No. The work happens inside your browser, so your files stay on your device. Once the page has loaded, we never receive them.",
};

export const tools: ToolPage[] = [
  {
    slug: "jpg-to-pdf",
    tool: "images-to-pdf",
    name: "JPG to PDF",
    blurb: "Put photos and scans into one PDF, in the order you want.",
    title: "JPG to PDF: combine images into one PDF, free",
    description: "Turn JPG, PNG or WebP images into a single PDF. Set the order, page size and margins. Free, no watermark, and nothing is uploaded.",
    h1: "JPG to PDF",
    intro: "Add your photos or scans, put them in order and save them as one PDF.",
    steps: ["Add one or more images.", "Use the arrows to set the page order.", "Pick a page size, then select Create PDF."],
    faq: [
      privacy,
      {
        q: "Will my photos lose quality?",
        a: "JPG and PNG images normally go into the PDF exactly as they are. Other formats, and photos that need turning the right way up, are saved again as high-quality JPG.",
      },
      {
        q: "Which page size should I choose?",
        a: "Choose A4 for documents you will print or submit in most countries, and Letter for the US and Canada. “Same as image” makes each page fit its picture with no white border.",
      },
      {
        q: "Can I add iPhone HEIC photos?",
        a: "Only in browsers that can open HEIC, such as Safari. In other browsers, save the photo as JPG first.",
      },
    ],
    app: "waysofwise",
    related: ["merge-pdf", "compress-image", "sign-pdf"],
  },
  {
    slug: "compress-image",
    tool: "compress",
    name: "Compress image to a set size",
    blurb: "Get a photo under any limit, such as 20, 50 or 100 KB.",
    title: "Compress image to an exact size in KB, free",
    description:
      "Type the size limit in KB and get a JPG that fits under it, at the best quality that will fit. Free, works on several images at once, nothing uploaded.",
    h1: "Compress an image to a set size",
    intro: "Type the limit you were given. You get the best-looking JPG that fits under it.",
    steps: ["Enter the size limit in KB.", "Add one or more images.", "Download each result, or all of them together."],
    faq: [
      privacy,
      {
        q: "How does it reach the exact limit?",
        a: "It tries different quality levels and keeps the best one that fits. If the limit is very small, it also reduces the width and height, because a smaller sharp picture looks better than a large blurry one.",
      },
      {
        q: "Why is the result a little under my limit?",
        a: "Some websites count 1 KB as 1,000 bytes and others as 1,024. We use the smaller figure so the file passes either way.",
      },
      { q: "What happens to a transparent background?", a: "It becomes white, because JPG has no transparency." },
    ],
    app: "waysofwise",
    related: ["compress-image-to-20kb", "compress-image-to-50kb", "compress-image-to-100kb", "photo-resizer"],
    targetKb: 100,
  },
  {
    slug: "compress-image-to-20kb",
    tool: "compress",
    name: "Compress image to 20 KB",
    blurb: "For signatures and very small upload limits.",
    title: "Compress or resize image to 20 KB, free",
    description: "Make a JPG smaller than 20 KB for an online form or signature upload. Add the image and download the result. Nothing is uploaded.",
    h1: "Compress an image to 20 KB",
    intro: "Add your image and get a JPG just under 20 KB. It is compressed first, and resized only if it still doesn’t fit.",
    steps: ["Add your image. The limit is already set to 20 KB.", "Compare the new size and dimensions.", "Download the JPG."],
    faq: [
      {
        q: "Will a photo still look good at 20 KB?",
        a: "At the size of a passport photo, yes. A full phone photo has to be made much smaller to fit, so crop to the part you need first.",
      },
      {
        q: "How do I keep a signature readable at 20 KB?",
        a: "Crop close to the signature so there is little empty paper around it. Our signature resizer does the cropping, the white background and the size limit together.",
      },
      { q: "The form also asks for a minimum size. What then?", a: "Use the photo or signature resizer, which has both a minimum and a maximum." },
      privacy,
    ],
    app: "wonderworks",
    related: ["exam-photo-signature-size", "signature-resizer", "photo-resizer", "compress-image-to-50kb"],
    targetKb: 20,
  },
  {
    slug: "compress-image-to-50kb",
    tool: "compress",
    name: "Compress image to 50 KB",
    blurb: "A common limit for application photos.",
    title: "Compress or resize image to 50 KB, free",
    description:
      "Make a JPG smaller than 50 KB for an application form or profile photo. Add the image and download the result. Nothing is uploaded.",
    h1: "Compress an image to 50 KB",
    intro: "Add your photo and get a JPG just under 50 KB, a common limit for application photos. It is resized only if it needs to be.",
    steps: ["Add your photo. The limit is already set to 50 KB.", "Compare the new size and dimensions.", "Download the JPG."],
    faq: [
      {
        q: "What picture size works well at 50 KB?",
        a: "A head-and-shoulders photo of about 400 to 600 pixels wide usually stays sharp. Larger photos are scaled down when they need to be.",
      },
      {
        q: "The form wants exact width and height too. Can I set those?",
        a: "Yes, in the photo resizer. Enter the width, height and size limit there and it does all three in one step.",
      },
      { q: "Can I do several photos at once?", a: "Yes. Add them together and use Download all to save them in one ZIP file." },
      privacy,
    ],
    app: "wonderworks",
    related: ["exam-photo-signature-size", "photo-resizer", "compress-image-to-20kb", "compress-image-to-100kb"],
    targetKb: 50,
  },
  {
    slug: "compress-image-to-100kb",
    tool: "compress",
    name: "Compress image to 100 KB",
    blurb: "For document scans and website images.",
    title: "Compress or resize image to 100 KB, free",
    description:
      "Make a JPG smaller than 100 KB for a document upload, email or website. Add the image and download the result. Nothing is uploaded.",
    h1: "Compress an image to 100 KB",
    intro: "Add your image and get a JPG just under 100 KB, small enough for most uploads and fast on a website.",
    steps: ["Add your image. The limit is already set to 100 KB.", "Compare the new size and dimensions.", "Download the JPG."],
    faq: [
      {
        q: "Can I read a scanned page at 100 KB?",
        a: "Large print usually stays readable. For small print, crop away the edges first, or use a higher limit if the form allows it.",
      },
      {
        q: "Is 100 KB good for a website?",
        a: "Yes, it is a sensible target for most pictures in an article or product listing, and it helps the page load quickly on phones.",
      },
      { q: "What if my image is already under 100 KB?", a: "A JPG that already fits is returned unchanged, so it loses no quality." },
      privacy,
    ],
    app: "waysofwise",
    related: ["compress-image", "compress-image-to-50kb", "jpg-to-pdf"],
    targetKb: 100,
  },
  {
    slug: "photo-resizer",
    tool: "resize",
    name: "Photo resizer for forms",
    blurb: "Crop to passport or form size and meet the KB range.",
    title: "Passport and form photo resizer: set pixels and KB, free",
    description:
      "Crop a photo to passport size or the exact pixels a form asks for, and keep it between the minimum and maximum KB. Free and private.",
    h1: "Photo resizer for forms and passports",
    intro: "Crop your photo to the exact width and height, and keep it inside the KB range, in one step.",
    steps: [
      "Add your photo and choose a preset, or type the size you were given.",
      "Drag the photo and zoom until your face is framed.",
      "Download a JPG that meets the size limits.",
    ],
    faq: [
      privacy,
      {
        q: "How many pixels is a 35 × 45 mm photo?",
        a: "At 300 dots per inch, which is normal print quality, it is 413 × 531 pixels. A 2 × 2 inch photo is 600 × 600 pixels.",
      },
      {
        q: "What is a passport size photo in cm and inches?",
        a: "Two sizes are common: 3.5 × 4.5 cm, which is about 1.4 × 1.8 inches, and 2 × 2 inches, which is about 5.1 × 5.1 cm and is what the United States uses. Both are presets here.",
      },
      {
        q: "Does this guarantee my photo is accepted?",
        a: "No. It gets the dimensions and file size right. Background, lighting, expression and head size have their own rules, so check the instructions on your form.",
      },
      {
        q: "What if my form needs a minimum file size?",
        a: "Fill in the minimum KB. If the picture is too small at full quality, blank data that does not change the image is added to the file.",
      },
    ],
    app: "wonderworks",
    related: ["exam-photo-signature-size", "passport-photo-sheet", "remove-background", "photo-with-name-and-date", "increase-image-size-in-kb", "signature-resizer"],
    preset: "photo",
  },
  {
    slug: "signature-resizer",
    tool: "resize",
    name: "Signature resizer",
    blurb: "Clean up a signature photo and fit it to a form.",
    title: "Signature resizer for online forms: set pixels and KB, free",
    description:
      "Turn a photo of your signature into a clean JPG with a white background, at the exact pixels and KB a form asks for. Free and private.",
    h1: "Signature resizer for online forms",
    intro: "Take a photo of your signature on paper. This whitens the paper, crops it and fits the size limit.",
    steps: [
      "Sign on plain white paper, take a photo and add it here.",
      "Zoom and drag until the signature fills the frame.",
      "Download the JPG and upload it to your form.",
    ],
    faq: [
      privacy,
      {
        q: "What does “Whiten the paper” do?",
        a: "It removes the grey shadow a phone photo leaves on paper and keeps the ink. Turn it off if your signature becomes too faint.",
      },
      {
        q: "What size should a signature be?",
        a: "Follow your form. 140 × 60 pixels between 10 and 20 KB is one common request, and it is the starting setting here.",
      },
      { q: "Which pen works best?", a: "A black or dark blue pen with a thick line. Thin or light ink can fade when the picture is made small." },
    ],
    app: "wonderworks",
    related: ["exam-photo-signature-size", "photo-resizer", "compress-image-to-20kb", "sign-pdf"],
    preset: "signature",
  },
  {
    slug: "exam-photo-signature-size",
    tool: "resize",
    name: "Exam photo and signature sizes",
    blurb: "Sizes from the official notices, and a resizer already set to them.",
    title: "Exam photo and signature size: official KB and pixels, free tool",
    description: "Photo and signature sizes for SSC, UPSC, NEET, JEE Main, CUET, GATE, CTET, IBPS, SBI and RBI, read in the official notices. Resize to them free, no upload.",
    h1: "Exam photo and signature sizes",
    intro: "Pick your exam and what you are uploading. The pixels and KB are set for you, each one read in the organiser’s own notice.",
    steps: EXAM_STEPS,
    faq: [
      privacy,
      { q: "My exam isn’t listed. What should I do?", a: "Choose My own size and type the pixels and KB from your notice. If it gives centimetres, 1 cm is about 118 pixels at 300 dots per inch." },
      { q: "Why do other websites show different sizes?", a: "Notices change from year to year, and old numbers stay on many pages. Each size here links to the document it was read in, so you can check it yourself." },
      { q: "The form still rejects my file. Why?", a: "Check that it asks for the file you made, that the name has no odd characters, and that your picture is a JPG. Then compare the numbers with this year’s notice, because the limit may have changed." },
    ],
    app: "wonderworks",
    related: ["photo-resizer", "signature-resizer", "increase-image-size-in-kb"],
    preset: "exam",
  },
  {
    slug: "ssc-signature-resizer",
    tool: "resize",
    name: "SSC signature resizer",
    blurb: "6 × 2 cm and 10 to 20 KB, as the SSC notice asks.",
    title: "SSC signature resizer: 6 × 2 cm, 10 to 20 KB, free",
    description: "Make your SSC signature 6.0 × 2.0 cm and 10 to 20 KB, as the CGL 2026 notice asks. Whitens the paper too. Free, and your signature is never uploaded to us.",
    h1: "SSC signature resizer",
    intro: "Turn a phone photo of your signature into the JPG that SSC asks for: about 6 cm wide, 2 cm high and between 10 and 20 KB.",
    steps: EXAM_STEPS,
    faq: [
      privacy,
      { q: "Which photo size does SSC want?", a: "None. SSC takes your photo live with the camera while you apply, so there is no photo file to resize." },
      { q: "Is it 4 × 2 cm or 6 × 2 cm?", a: "The CGL 2026 notice says about 6.0 × 2.0 cm for the candidate’s own signature. If the notice of your exam gives another size, choose My own size and type it." },
      { q: "Why was my signature rejected as blurred or too small?", a: "Usually the pen was thin or the signature filled only a corner of the picture. Sign larger with a dark pen, then zoom here until it nearly fills the frame." },
    ],
    app: "wonderworks",
    related: ["exam-photo-signature-size", "signature-resizer", "compress-image-to-20kb"],
    preset: "exam",
  },
  {
    slug: "upsc-photo-signature-resizer",
    tool: "resize",
    name: "UPSC photo and triple signature",
    blurb: "Three signatures in one image, and the photo, at UPSC’s sizes.",
    title: "UPSC triple signature and photo resizer, free",
    description: "Resize the UPSC triple signature to 350 to 500 pixels and 20 to 100 KB, and the photo to 20 to 200 KB. From UPSC’s own instructions. Free, not uploaded.",
    h1: "UPSC photo and triple signature resizer",
    intro: "UPSC wants your signature three times in one image. Photograph all three together, and get a clean JPG inside its limits.",
    steps: EXAM_STEPS,
    faq: [
      privacy,
      { q: "How do I make the triple signature?", a: "Sign three times on plain white paper with a black pen, one below the other, leaving a gap. Take one photo of all three, choose Triple signature here and zoom until they fill the frame." },
      { q: "Can I sign once and copy it three times?", a: "UPSC tells candidates to sign three times on paper. This tool resizes your picture and does not copy signatures." },
      { q: "What does three-quarter face coverage mean?", a: "Your face must take up at least 75% of the picture. Zoom in until little is left around your head, but keep your chin, hair and both ear lobes in view." },
    ],
    app: "wonderworks",
    related: ["exam-photo-signature-size", "signature-resizer", "photo-resizer"],
    preset: "exam",
  },
  {
    slug: "neet-photo-signature-resizer",
    tool: "resize",
    name: "NEET photo and signature",
    blurb: "Photo, signature and finger impressions within the NEET limits.",
    title: "NEET photo and signature size: resize to the KB limit, free",
    description: "Resize your NEET UG photo to 10 to 200 KB, signature to 10 to 100 KB and finger impressions to fit too, from the 2026 bulletin. Free, not uploaded.",
    h1: "NEET photo and signature resizer",
    intro: "Get the photo, signature, and finger and thumb impressions for NEET UG inside the limits in the official bulletin.",
    steps: EXAM_STEPS,
    faq: [
      privacy,
      { q: "What is the signature size for NEET?", a: "The 2026 bulletin says JPG or JPEG between 10 and 100 KB. Some websites still show 4 to 30 KB, which is not what this bulletin says." },
      { q: "Does NEET need a postcard-size photo?", a: "Not as an upload in the 2026 bulletin, which lists only a passport-size photo. You do need printed postcard-size photos (4 × 6 inches, white background) to bring with you." },
      { q: "How do I photograph the finger impressions?", a: "Press them on plain white paper, photograph the sheet from straight above in good light, then crop here so the prints fill the picture." },
    ],
    app: "wonderworks",
    related: ["exam-photo-signature-size", "compress-image-to-100kb", "jpg-to-pdf"],
    preset: "exam",
  },
  {
    slug: "jee-main-cuet-photo-signature-resizer",
    tool: "resize",
    name: "JEE Main and CUET photo and signature",
    blurb: "The two exams differ in one number: the signature limit.",
    title: "JEE Main and CUET photo and signature size in KB, free resizer",
    description: "JEE Main 2027 signature: 10 to 100 KB. CUET 2026: 10 to 50 KB. Photo for both: 10 to 200 KB. Resize to the official limits, free and without uploading.",
    h1: "JEE Main and CUET photo and signature resizer",
    intro: "Resize your photo and signature to the limits in the JEE Main 2027 and CUET 2026 bulletins.",
    steps: EXAM_STEPS,
    faq: [
      privacy,
      { q: "Can I use the same files for JEE Main and CUET?", a: "Yes, if the signature is under 50 KB. The photo rules in the two bulletins are the same." },
      { q: "What does 80% face mean?", a: "Your face, ears included, should fill about 80% of the picture. Zoom in until there is only a narrow white border around your head." },
      { q: "My Class 10 marksheet is a photo. How do I upload it?", a: "JEE Main wants a PDF of 50 to 300 KB. Reduce the photo to about 200 KB with our compress tool, then turn it into a PDF with JPG to PDF." },
    ],
    app: "wonderworks",
    related: ["exam-photo-signature-size", "compress-image-to-50kb", "jpg-to-pdf"],
    preset: "exam",
  },
  {
    slug: "gate-photo-signature-resizer",
    tool: "resize",
    name: "GATE photo and signature",
    blurb: "Right pixels, right shape and right KB for the GATE form.",
    title: "GATE 2027 photo and signature size: free resizer",
    description: "GATE 2027 wants photos of 200 × 260 to 530 × 690 pixels and signatures of 250 × 80 to 580 × 180, each in its own shape. Get both right, free, no upload.",
    h1: "GATE photo and signature resizer",
    intro: "GATE checks the shape of your picture as well as its pixels and KB. These settings meet all three.",
    steps: EXAM_STEPS,
    faq: [
      privacy,
      { q: "What is the aspect ratio for GATE?", a: "Width divided by height. For the photo it must be between 0.66 and 0.89, and the usual 3.5 × 4.5 cm passport shape is 0.78. For the signature it must be between 2.75 and 3.75." },
      { q: "Can I correct a rejected photo?", a: "The GATE page says that photographs outside the criteria could lead to rejection without a refund, so compare yours with its samples before you submit." },
      { q: "Can I wear glasses in the photo?", a: "Yes, normal spectacles are allowed if the lenses show no glare. Sunglasses and coloured glasses are not." },
    ],
    app: "wonderworks",
    related: ["exam-photo-signature-size", "photo-resizer", "signature-resizer"],
    preset: "exam",
  },
  {
    slug: "ctet-photo-signature-resizer",
    tool: "resize",
    name: "CTET photo and signature",
    blurb: "The CTET signature must stay under 30 KB.",
    title: "CTET photo and signature size: 100 KB and 30 KB, free resizer",
    description: "Make your CTET photo 3.5 × 4.5 cm and 10 to 100 KB, and your signature 3.5 × 1.5 cm and 3 to 30 KB, as the 2026 bulletin asks. Free, nothing uploaded.",
    h1: "CTET photo and signature resizer",
    intro: "Set your photo and signature to the centimetres and KB in the CTET bulletin, in one step each.",
    steps: EXAM_STEPS,
    faq: [
      privacy,
      { q: "How many pixels is 3.5 × 1.5 cm?", a: "At 300 dots per inch, 413 × 177 pixels. The bulletin gives only centimetres, so that is what we set." },
      { q: "Can I use an old photo?", a: "The bulletin asks for your latest photo, because it is compared with you at the exam centre." },
      { q: "My signature looks thin at 30 KB. What can I do?", a: "The size in KB is rarely the reason. Sign with a thicker black pen, larger on the page, and zoom until it fills the frame." },
    ],
    app: "wonderworks",
    related: ["exam-photo-signature-size", "signature-resizer", "increase-image-size-in-kb"],
    preset: "exam",
  },
  {
    slug: "bank-exam-photo-signature-resizer",
    tool: "resize",
    name: "IBPS, SBI and RBI photo and signature",
    blurb: "Photo, signature, thumb impression and declaration.",
    title: "IBPS, SBI PO photo, signature and declaration resizer, free",
    description: "Photo 200 × 230, signature 140 × 60, thumb impression 240 × 240 and handwritten declaration 800 × 400, each in its KB range. For IBPS, SBI, RBI. Not uploaded.",
    h1: "Bank exam photo, signature and declaration resizer",
    intro: "Bank forms ask for four pictures, each with its own size. Choose one, add the photo you took, and it comes out at the size IBPS, SBI and RBI ask for.",
    steps: EXAM_STEPS,
    faq: [
      privacy,
      { q: "What should the handwritten declaration say?", a: "Copy the words from the notice of your own exam, because they can differ. Write them by hand in English in black ink, not in capital letters." },
      { q: "How do I take the thumb impression?", a: "Ink your left thumb in black or blue, press it once on white paper and photograph it from straight above. Smudged prints can lead to rejection." },
      { q: "The declaration is too large for 100 KB. What now?", a: "It won’t be here: the tool lowers the quality only as far as needed for 800 × 400 pixels. Photograph the paper in daylight so the writing stays easy to read." },
    ],
    app: "wonderworks",
    related: ["exam-photo-signature-size", "signature-resizer", "compress-image-to-50kb"],
    preset: "exam",
  },
  {
    slug: "merge-pdf",
    tool: "merge",
    name: "Merge PDF",
    blurb: "Join several PDFs into one file.",
    title: "Merge PDF files into one, free and private",
    description: "Join PDF files in the order you choose. Free, no watermark, no sign-up, and your documents are never uploaded.",
    h1: "Merge PDF files",
    intro: "Add your PDFs, put them in order and save them as one file.",
    steps: ["Add two or more PDFs.", "Use the arrows to set the order.", "Select Merge PDFs to save the result."],
    faq: [
      privacy,
      { q: "Is there a limit on files or pages?", a: "We set none. Very large files depend on the memory of your phone or computer." },
      { q: "Can I merge a JPG with a PDF?", a: "Yes, in two steps. Turn the picture into a PDF with JPG to PDF, then add both PDFs here." },
      { q: "Can I merge a password-protected PDF?", a: "Remove the password first with our Remove PDF password tool, then add that copy." },
      { q: "What happens to fillable form fields?", a: "The answers stay visible, but they become part of the page and can no longer be edited." },
    ],
    app: "waysofwise",
    related: ["split-pdf", "remove-pdf-password", "jpg-to-pdf", "sign-pdf"],
  },
  {
    slug: "split-pdf",
    tool: "split",
    name: "Split PDF",
    blurb: "Take out the pages you need, or save each page on its own.",
    title: "Split PDF or extract pages, free and private",
    description: "Pull selected pages out of a PDF, or save every page as its own file. Free, no watermark, and your document is never uploaded.",
    h1: "Split a PDF or extract pages",
    intro: "Save just the pages you need as a new PDF, or turn every page into its own file.",
    steps: ["Add your PDF.", "Type the pages you want, such as 1-3, 5.", "Select Split PDF to save the result."],
    faq: [
      privacy,
      {
        q: "How do I write the page numbers?",
        a: "Use commas between pages and a hyphen for a range. For example, 1-3, 5, 8-10 takes seven pages. They are saved in the order you type them.",
      },
      { q: "Does this change my original file?", a: "No. You always get a new file and the original stays as it was." },
      {
        q: "How are separate pages saved?",
        a: "As one ZIP file holding a PDF for each page. Phones and computers can open ZIP files without extra software.",
      },
    ],
    app: "waysofwise",
    related: ["merge-pdf", "sign-pdf", "jpg-to-pdf"],
  },
  {
    slug: "sign-pdf",
    tool: "sign",
    name: "Sign PDF",
    blurb: "Draw, type or upload a signature and place it on the page.",
    title: "Sign PDF online, free with no sign-up",
    description:
      "Draw, type or upload your signature and place it anywhere on a PDF. Free, no account, no watermark, and your document is never uploaded.",
    h1: "Sign a PDF",
    intro: "Draw, type or upload your signature, place it on the page and save the signed PDF.",
    steps: [
      "Add your PDF.",
      "Draw, type or upload your signature, then add it to the page.",
      "Drag it into place, resize it from the corner and save.",
    ],
    faq: [
      privacy,
      {
        q: "Is this a legally valid signature?",
        a: "It adds a picture of your signature, which many people accept for everyday paperwork. It is not a certificate-based digital signature, and the rules depend on your country and the document. If in doubt, ask whoever needs it signed.",
      },
      { q: "Can I sign more than one page?", a: "Yes. Move to another page and add the signature again. You can place as many as you need." },
      { q: "Do you keep my signature?", a: "No. It exists only while this page is open and disappears when you close it." },
    ],
    app: "wonderworks",
    related: ["fill-pdf-form", "merge-pdf", "signature-resizer", "split-pdf"],
  },
  {
    slug: "remove-pdf-password",
    tool: "unlock",
    name: "Remove PDF password",
    blurb: "Save a copy that opens without asking, when you know the password.",
    title: "Remove password from PDF, free and private",
    description: "Type the password once and save a copy of your PDF that opens without it. For bank statements and payslips. Nothing is uploaded.",
    h1: "Remove a password from a PDF",
    intro: "Tired of typing the password on every bank statement or payslip? Type it once here and save a copy that just opens.",
    steps: ["Add the locked PDF.", "Type the password you use to open it.", "Select Remove password to save an open copy."],
    faq: [
      {
        q: "Is my password or PDF sent to you?",
        a: "No. The PDF is opened inside your browser and the password is used there and then forgotten. We never receive either.",
      },
      {
        q: "I don’t know the password. Can this open the PDF?",
        a: "No. It does not guess or break passwords. Banks and employers usually explain the password in the email that brought the file, often a mix of your name and date of birth.",
      },
      { q: "Does my original file change?", a: "No. You get a new copy, and the original keeps its password." },
      { q: "Is it safe to keep a copy without a password?", a: "Anyone who can open your phone or computer can then read it, so delete the copy once you no longer need it." },
    ],
    app: "waysofwise",
    related: ["merge-pdf", "split-pdf", "sign-pdf"],
  },
  {
    slug: "passport-photo-sheet",
    tool: "resize",
    name: "Passport photo sheet",
    blurb: "Fill one sheet of photo paper with passport photos to print.",
    title: "Passport photo sheet maker: print 35 × 45 mm or 2 × 2, free",
    description: "Turn one photo into a print-ready sheet of passport photos on 4 × 6, 5 × 7 or A4 paper, with cutting lines. Free, no watermark, private.",
    h1: "Make a sheet of passport photos",
    intro: "Crop your photo once and get a full sheet at the right size, ready to print at home or at a photo shop.",
    steps: ["Add your photo and choose the photo size.", "Drag and zoom until your face is framed.", "Choose the paper, download the sheet and print it at full size."],
    faq: [
      privacy,
      {
        q: "How many photos fit on one sheet?",
        a: "Eight photos of 35 × 45 mm fit on 4 × 6 inch paper. A4 holds many more. The paper is turned sideways when that fits more.",
      },
      {
        q: "Why did my photos print too small?",
        a: "The printer shrank the page. Choose 100% or “Actual size” in the print window, not “Fit to page”, then measure one photo with a ruler before you cut.",
      },
      {
        q: "Does it change the background or check the rules?",
        a: "No. It sets the size and layout only. Take the photo against a plain light wall and check your country’s rules for background, expression and head size.",
      },
    ],
    app: "wonderworks",
    related: ["photo-resizer", "photo-with-name-and-date", "signature-resizer"],
    preset: "sheet",
  },
  {
    slug: "photo-with-name-and-date",
    tool: "resize",
    name: "Photo with name and date",
    blurb: "Print your name and the photo date under an exam photo.",
    title: "Add name and date on photo for exam forms, free",
    description: "Put your name and the date taken in a white strip under your photo, at the pixels and KB your exam form asks for. Free and private.",
    h1: "Add your name and date to a photo",
    intro: "Some exam forms want your name and the date printed under your photo. Add both, crop the photo and meet the KB range in one step.",
    steps: ["Add your photo, then type your name and the date it was taken.", "Choose a size, or type the pixels and KB from your form.", "Download the JPG and upload it to your form."],
    faq: [
      privacy,
      { q: "Which date should I use?", a: "The day the photo was taken, unless your exam notice says otherwise. It is printed as day-month-year. Leave it empty to print only the name." },
      { q: "Which size does my exam need?", a: "It differs by exam and by year. Copy the pixels and KB from the current notice; the sizes offered here are only common starting points." },
      { q: "Can I write my name in Hindi or Tamil?", a: "Yes, if your device can show that script. Many forms ask for the name in English capitals, exactly as on your certificate." },
    ],
    app: "wonderworks",
    related: ["exam-photo-signature-size", "photo-resizer", "signature-resizer", "passport-photo-sheet"],
    preset: "named",
  },
  {
    slug: "increase-image-size-in-kb",
    tool: "grow",
    name: "Increase image size in KB",
    blurb: "For forms that reject a photo as too small.",
    title: "Increase image size in KB without changing the photo, free",
    description: "Raise a JPG or PNG to 20 KB, 50 KB, 100 KB or any size a form asks for. The picture and its pixels stay the same. Nothing is uploaded.",
    h1: "Increase image size in KB",
    intro: "Form says your photo is too small? Type the smallest size it accepts. The picture itself stays exactly as it is.",
    steps: ["Add your image.", "Type the minimum size in KB.", "Select Increase size to save the larger file."],
    faq: [
      privacy,
      { q: "Does this make my photo sharper?", a: "No. It adds blank data that no viewer shows, so the file is bigger but the picture looks the same. For a sharper photo, take or scan it again." },
      { q: "What if the form has a maximum too?", a: "Type a number a little above the minimum. For a 20 to 50 KB range, 25 is a safe choice." },
      { q: "Will every website accept the file?", a: "Most check only the size, and the file is a normal JPG or PNG. A few sites save the picture again before checking, which removes the extra data." },
    ],
    app: "wonderworks",
    related: ["photo-resizer", "compress-image-to-50kb", "photo-with-name-and-date"],
  },
  {
    slug: "whatsapp-chat-to-pdf",
    tool: "chat",
    name: "WhatsApp chat to PDF",
    blurb: "Save a whole exported chat, photos included, as one PDF.",
    title: "WhatsApp chat to PDF with photos, free and private",
    description: "Turn an exported WhatsApp chat into a clean PDF with its photos. Every message, no watermark, no payment. Your chat is never uploaded.",
    h1: "WhatsApp chat to PDF",
    intro: "Export a chat from WhatsApp and turn all of it into a PDF you can keep, print or send, with the photos in place.",
    steps: [
      "In WhatsApp, open the chat, find Export chat in its menu and choose to attach media if you want the photos.",
      "Save the file it makes, then add it here.",
      "Pick which person is you, so your messages sit on the right, and select Create PDF.",
    ],
    faq: [
      {
        q: "Can anyone else see my chat?",
        a: "Not through this page. The chat is read inside your browser and never sent to us or anyone else. You can turn off your internet once the page has loaded and it still works.",
      },
      { q: "Is there a limit or a charge?", a: "No. Every message goes in and there is no watermark. A very long chat with thousands of photos needs a computer with enough memory." },
      {
        q: "What happens to videos and voice messages?",
        a: "A PDF can’t play them, so the PDF shows their file name at the right place in the chat. The files themselves stay in the ZIP you exported.",
      },
      {
        q: "Why are some older messages missing?",
        a: "WhatsApp decides how many messages it puts in an export, and gives fewer when media is attached. If older messages matter more than photos, export again without media.",
      },
      { q: "Does it work with Hindi, other languages and emoji?", a: "Yes. They appear as your own device draws them. Text in scripts other than Latin can’t be searched or copied in the PDF." },
      { q: "Is this made by WhatsApp?", a: "No. We are not connected with WhatsApp. This works with the file its own Export chat option makes." },
    ],
    app: "wonderhome",
    related: ["jpg-to-pdf", "email-to-pdf", "merge-pdf"],
  },
  {
    slug: "meesho-flipkart-label-crop",
    tool: "labels",
    name: "Meesho and Flipkart label crop",
    blurb: "Cut the invoice off your shipping labels and sort them by SKU.",
    title: "Meesho and Flipkart label crop, sorted by SKU, free",
    description: "Crop Meesho and Flipkart shipping labels for a 4 x 6 thermal printer or four on A4. Sort by SKU or courier. Free, no limit, nothing uploaded.",
    h1: "Meesho and Flipkart label crop",
    intro: "Add the label PDFs from your seller panel. Each label is cut from its invoice, sorted the way you pack and placed on the paper you print on.",
    steps: [
      "Download the labels from your seller panel and add the PDF files here.",
      "Check the first label. If the cut is too high or too low, move the bottom edge.",
      "Choose the paper and the order, then select Create PDF. Print one and scan its barcode first.",
    ],
    faq: [
      {
        q: "Are my customers’ addresses safe?",
        a: "Yes. The labels are read and cut inside your browser. Names, addresses and orders are never sent to us or anyone else.",
      },
      { q: "Is there a daily limit?", a: "No. There is no limit on labels, no account and no charge." },
      { q: "Which paper sizes can I choose?", a: "A 4 x 6 inch label for a thermal printer, four labels on an A4 sheet, or a page as big as the label itself. A wide label is turned so that it prints as large as it can." },
      {
        q: "What does the packing list show?",
        a: "How many of each SKU the labels ask for, read from the product table on each label. If a label can’t be read, the page tells you how many, so check the list against your orders.",
      },
      {
        q: "What about the invoice?",
        a: "It is left out of this PDF. If the marketplace wants the invoice in the parcel, print it from the file you downloaded. The new PDF is made for printing: the part that was cut off is hidden, not erased.",
      },
      {
        q: "The cut is in the wrong place. What can I do?",
        a: "Marketplaces change their layouts from time to time. Move the bottom edge until the first label looks right; the same change is made to all of them. Labels with different layouts are better done as separate files.",
      },
      { q: "Is this made by Meesho or Flipkart?", a: "No. We are not connected with either of them." },
    ],
    app: "wonderark",
    related: ["split-pdf", "merge-pdf", "email-to-pdf"],
  },
  {
    slug: "bank-statement-to-excel",
    tool: "bank",
    name: "Bank statement to Excel and Tally",
    blurb: "Turn a PDF statement into Excel, CSV or a Tally file, with every balance checked.",
    title: "Bank statement PDF to Excel, CSV and Tally, free",
    description: "Convert a bank statement PDF to Excel, CSV or Tally XML. Every running balance is checked, and a file that doesn’t add up is refused. Not uploaded.",
    h1: "Bank statement to Excel and Tally",
    intro: "Add a statement PDF from your bank and get its transactions as a clean table. Every balance is checked first, so a missing or misread row can’t slip through unseen.",
    steps: [
      "Download the statement as a PDF from your bank’s website or app, and add it here. Type its password if it has one.",
      "Compare the opening balance, closing balance, money in and money out with your statement.",
      "Choose Excel, CSV or Tally, then select Save file.",
    ],
    faq: [
      {
        q: "Is my statement uploaded?",
        a: "No. It is opened and read inside your browser. Your transactions, account number and password are never sent to us or anyone else. You can turn off your internet once the page has loaded and it still works.",
      },
      {
        q: "Which banks does it work with?",
        a: "Any bank whose PDF has real text and shows the balance after each transaction. Layouts differ, so the check decides: if the balances don’t add up from the first row to the last, you get a message and no file.",
      },
      { q: "Can it read a scan or a photo?", a: "No. Reading numbers from a picture makes mistakes, and one wrong figure spoils the accounts. Download the PDF from your bank instead." },
      {
        q: "How do I bring the file into Tally?",
        a: "Type your bank ledger’s name and a second ledger, such as Suspense, exactly as they are in Tally. In Tally, import the XML file as vouchers. Payments and receipts are booked against the second ledger, ready for you to move. Try it on a copy of your company first.",
      },
      { q: "What should I still check?", a: "The four totals, and the descriptions. Amounts and balances are proved by the check, but a long description may pick up a word from the line next to it." },
      { q: "Is there a page limit?", a: "No. There is no limit on pages, no account and no charge." },
    ],
    app: "waysofwise",
    related: ["remove-pdf-password", "meesho-flipkart-label-crop", "merge-pdf"],
  },
  {
    slug: "resume-checker",
    tool: "resume",
    name: "Resume checker",
    blurb: "See which words of a job advert your resume is missing.",
    title: "Free resume checker against a job description",
    description: "Compare your resume with a job description. See the missing keywords and what hiring software can’t read. Free, no sign-up, never uploaded.",
    h1: "Resume checker for a job description",
    intro: "Add your resume, paste the job advert, and see which of its words you left out and what software may not be able to read.",
    steps: ["Choose your resume as PDF, DOCX or TXT.", "Paste the job advert.", "Select Check my resume, then add the missing words that are true for you."],
    faq: [
      {
        q: "Is my resume uploaded or kept?",
        a: "No. Your resume and the advert are compared inside your browser. Nothing is sent to us, to an employer or to anyone else.",
      },
      {
        q: "Will my resume pass an employer’s system?",
        a: "Nobody outside that employer can promise this. Each one sets its own rules, and most applications are read by people. This page shows two things you can act on: words you left out, and text that software can’t read.",
      },
      { q: "Should I add every missing word?", a: "No. Add only what is true, and put it where you show how you used it. A list of copied words helps nobody in the interview." },
      { q: "Why is there no score out of 100?", a: "Because it would be made up. You see how many of the advert’s words were found, and which ones, so you can judge for yourself." },
      { q: "Does it work in other languages?", a: "The comparison is made for English. The checks of your email, phone and length work for any language that uses the Latin alphabet." },
    ],
    app: "wonderworks",
    related: ["photo-resizer", "merge-pdf", "sign-pdf"],
  },
  {
    slug: "remove-background",
    tool: "cutout",
    name: "Remove background",
    blurb: "Cut out a person, pet or product, on clear, white or any colour.",
    title: "Remove background from image: free, full size, no upload",
    description: "Remove the background from a photo and save a transparent PNG, or a white or coloured one. Full size, no watermark, no sign-up, not uploaded.",
    h1: "Remove background from an image",
    intro: "Add a photo and get the person, pet or product on its own, at full size and without a watermark.",
    steps: ["Choose a photo. The background goes by itself.", "Pick see-through, white or a colour, and fix any spot with the brush.", "Select Download."],
    faq: [
      privacy,
      { q: "Is it really free at full size?", a: "Yes. No watermark, no sign-up and no small preview. Photos above 12 megapixels are made smaller to fit that." },
      { q: "Which photos work best?", a: "One clear subject that stands out from what is behind it: a person, a pet, shoes, a cup. Loose hair, glass, thin straps and crowded scenes come out less clean." },
      { q: "It cut off a part, or left something. What now?", a: "Under Brush, choose Bring back or Erase and paint over the spot. Undo takes back one stroke at a time." },
      { q: "Can I use it for product photos?", a: "Yes. Choose White as the background and download a JPG. Marketplaces have their own rules for size and margins, so check those too." },
      { q: "Can I use it for a passport or visa photo?", a: "Check first. Many authorities refuse photos that were changed on a computer. A new photo against a plain wall is safer." },
      { q: "Why is the first picture slower?", a: "Your browser first loads the part that finds the subject, about 9 MB. After that it works on your own device." },
    ],
    app: "waysofwise",
    related: ["photo-resizer", "compress-image", "picture-to-svg"],
  },
  {
    slug: "qr-code-generator",
    tool: "qr",
    name: "QR code generator",
    blurb: "A code for a link, WiFi, UPI or WhatsApp that never expires.",
    title: "QR code generator: free, no expiry, no sign-up, with logo",
    description: "Make a QR code that never expires for a link, WiFi, UPI payment, WhatsApp or contact. Add a logo and colours, save PNG or SVG. No sign-up.",
    h1: "QR code generator with no expiry",
    intro: "Make a code for a link, your WiFi, a UPI payment or a contact. It works for as long as what it points to, with no account and no trial.",
    steps: ["Choose what the code should open and type it in.", "Pick colours and add your logo if you like.", "Try it with your phone, then download PNG or SVG."],
    faq: [
      privacy,
      { q: "Does the code ever expire?", a: "No. The link or words are inside the code itself and don’t pass through us, so there is nothing we could switch off. It stops only if the page it opens goes away." },
      { q: "Why do some other QR codes stop working?", a: "They hold a short link that belongs to the maker’s website, which can switch it off when a trial or subscription ends. Ours holds your own link." },
      { q: "Can I change the link later or count scans?", a: "No. That needs a service in the middle, and that is what can expire. For a link you may want to change, use a page on your own website." },
      { q: "How do I make a UPI code for my shop?", a: "Choose UPI payment and type your UPI ID. Add an amount only if every customer pays the same. Pay yourself a small amount to check the name before you print it." },
      { q: "Which file should I print?", a: "SVG stays sharp at any size, so it suits signs and packaging. PNG is easiest for documents and chats. Print the code at least 2 cm wide and keep the empty edge around it." },
      { q: "Will it scan with a logo in the middle?", a: "It should. With a logo, the code carries extra repair data to make up for the covered part. Test it with two phones before a large print." },
    ],
    app: "waysofwise",
    related: ["meesho-flipkart-label-crop", "picture-to-svg", "jpg-to-pdf"],
  },
  {
    slug: "fill-pdf-form",
    tool: "fill",
    name: "Fill in a PDF form",
    blurb: "Type on any PDF, tick boxes and add the date, then save it.",
    title: "Fill PDF form online: type, tick and date, free, no sign-up",
    description: "Fill in any PDF form in your browser. Type in its boxes or anywhere on the page, add ticks and dates, and save. Free, no sign-up, not uploaded.",
    h1: "Fill in a PDF form",
    intro: "Type in the form’s own boxes, or tap anywhere on the page to add words, a tick or today’s date. Scanned forms work too.",
    steps: ["Choose the PDF form.", "Type in its boxes, or pick Text, Date, Tick or Cross and tap the page.", "Select Save filled PDF."],
    faq: [
      privacy,
      { q: "Do I need an account or a trial?", a: "No. You fill it in, save it and you are done. There is no watermark and no page limit." },
      { q: "The PDF is a scan with no boxes. Can I still fill it in?", a: "Yes. Tap where you want to write and type. Drag the round handle to move the words, and choose the text size above the page." },
      { q: "Can I write in Hindi or another language?", a: "Yes, anything your keyboard can type. Languages other than English and most European ones go in as a sharp picture of the words." },
      { q: "How do I sign it?", a: "Save the filled form, then open it in our Sign PDF tool to draw, type or photograph your signature." },
      { q: "Can others change my answers?", a: "Leave Lock the answers ticked and the boxes become part of the page. Untick it if someone else still has to fill in the rest." },
      { q: "The form only says “Please wait”. Why?", a: "It is an older kind of form that only Adobe’s own program can open. Open it there, print it to PDF, then add the new file here." },
    ],
    app: "wonderworks",
    related: ["sign-pdf", "merge-pdf", "signature-resizer"],
  },
  {
    slug: "picture-to-svg",
    tool: "svg",
    name: "Picture to SVG",
    blurb: "Turn a logo or drawing into shapes that stay sharp at any size.",
    title: "Picture to SVG converter: PNG or JPG to vector, free",
    description: "Turn a PNG or JPG logo, drawing or sticker into a real SVG with clean shapes. Choose the colours, remove the background. Free, not uploaded.",
    h1: "Picture to SVG",
    intro: "Turn a logo, drawing or sticker into real shapes that stay sharp at any size, for print, the web or a cutting machine.",
    steps: ["Choose a PNG, JPG or WebP picture.", "Pick how many colours to keep, and see the result at once.", "Select Download SVG."],
    faq: [
      privacy,
      { q: "Is it a real vector?", a: "Yes. The file holds shapes and curves, not your picture wrapped in an SVG. Each colour is one shape, so you can change or remove it in a drawing program." },
      { q: "What kind of picture works best?", a: "Logos, icons, drawings, signatures and lettering with clear edges and few colours. Photos turn into a poster-like picture and a large file." },
      { q: "Can I use it with a cutting machine?", a: "Yes. Choose Black only for one cut layer, or few colours for one layer each. Cutting programs such as Cricut Design Space open SVG files." },
      { q: "How do I get rid of the white background?", a: "Tick Remove the background. It clears the colour around the drawing and keeps the same colour inside it." },
      { q: "Why do the edges look rough?", a: "The picture is probably small or a heavily compressed JPG. Start from the largest copy you have, and set Small details to Clean up." },
    ],
    app: "wondercreator",
    related: ["remove-background", "photo-resizer", "compress-image"],
  },
  {
    slug: "email-to-pdf",
    tool: "email",
    name: "Email to PDF",
    blurb: "Turn many EML or MSG files into one PDF, with their attachments.",
    title: "EML and MSG to PDF: many emails into one PDF, free",
    description: "Convert saved emails (EML or Outlook MSG) to PDF in bulk. Join them by date and add attached PDFs and pictures. Free, nothing is uploaded.",
    h1: "Email to PDF",
    intro: "Add saved emails and get one tidy PDF, sorted by date, with their attached PDFs and pictures right behind each one.",
    steps: ["Save your emails as .eml or .msg files and add them here.", "Choose one PDF or one for each email, and the order.", "Select Create PDF."],
    faq: [
      privacy,
      {
        q: "How do I save an email as a file?",
        a: "In Gmail on a computer, open the email, then the three-dot menu, and choose Download message. In Outlook for Windows, drag the email to a folder. In Apple Mail, choose Save As and Raw Message Source.",
      },
      { q: "How many emails can I add at once?", a: "We set no limit. Very large sets depend on the memory of your phone or computer." },
      {
        q: "Will the PDF look exactly like the email?",
        a: "It keeps the words, the sender, the people it went to, the date and the attachments, in a plain layout that prints well. Colours, logos and page designs are left out, and tracking pictures are never opened.",
      },
      { q: "What about Word and Excel attachments?", a: "Their names are listed with the email, but they are not turned into pages. Only attached PDFs and pictures are added." },
    ],
    app: "waysofwise",
    related: ["merge-pdf", "sign-pdf", "whatsapp-chat-to-pdf"],
  },
];

/** True for the "Compress image to 50 KB" kind: pages for people who search for that size. Lists leave them out, because "Compress image to a set size" does the same and links to them. */
export const isFixedSize = (t: ToolPage) => t.tool === "compress" && t.slug !== "compress-image";

/** The page that lists every exam, and stands for the exam pages wherever tools are listed. */
export const EXAM_HUB = "exam-photo-signature-size";

/** Pages for one exact search (a KB size, an exam). Lists show the tool they belong to instead, which links to them. */
export const parentOf = (t: ToolPage) => (isFixedSize(t) ? "compress-image" : examFor(t.slug) ? EXAM_HUB : null);

export const toolPath = (slug: string) => `/tools/${slug}`;

export const bySlug = (slug: string) => {
  const page = tools.find((t) => t.slug === slug);
  if (!page) throw new Error(`Unknown tool page: ${slug}`);
  return page;
};
