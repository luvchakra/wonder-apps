/**
 * Upload sizes of Indian exams, one page each (/tools/<exam>), all together on /tools/exam-photo-signature-size.
 * Every "asks" line was read in the organiser's own document at `source` on CHECKED. Never copy one from a
 * coaching site: they disagree with each other. Where a notice gives no pixels, `note` on the page says that
 * the width and height are ours.
 */
export const CHECKED = "27 December 2026";

export type ExamFile = {
  what: string;
  /** What the notice asks for. */
  asks: string;
  /** What the tool sets: pixels, then the KB range. */
  width: number;
  height: number;
  min: number;
  max: number;
  /** Written on paper: whiten the paper and start with the whole picture in view. */
  ink?: true;
};
export type Exam = {
  /** Its page. */
  slug: string;
  name: string;
  /** Which notice was read. */
  sources: { title: string; url: string }[];
  files: ExamFile[];
  /** Other things the notice says, in our words. */
  rules: string[];
  /** Where our width and height come from. */
  note: string;
  /** Words that bring this page up in the home page's search box. */
  words: string;
};

const ibps = (site: string, file: string) => `https://ibpsreg.ibps.in/${site}/uploads/loadpdf.php?file=${file}&t=1LHArOLA2di0yczXwNDa083LmNWypw%3D%3D`;
const bulletin = (path: string) => `https://cdnbbsr.s3waas.gov.in/${path}`;
const passport = { width: 413, height: 531 };

export const exams: Exam[] = [
  {
    slug: "ssc-signature-resizer",
    name: "SSC",
    sources: [{ title: "SSC CGL 2026 notice, paragraphs 9.4 to 9.6", url: "https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/Notice_of_adv_cgl_2026.pdf" }],
    files: [{ what: "Signature", asks: "JPEG or JPG, 10 to 20 KB, about 6.0 cm wide and 2.0 cm high", width: 709, height: 236, min: 10, max: 20, ink: true }],
    rules: [
      "There is no photo to upload. The application takes your photo live with the camera.",
      "Never point the camera at an old photo: applications with a picture of a picture are rejected.",
      "No cap, mask or glasses in the live photo. Use good light and a plain background, with the camera at eye level.",
      "Blurred or very small signatures are rejected.",
      "Applications made with Aadhaar-based authentication are not rejected for the photo or signature.",
    ],
    note: "709 × 236 pixels is 6 × 2 cm at 300 dots per inch.",
    words: "ssc cgl chsl mts gd cpo stenographer staff selection commission",
  },
  {
    slug: "upsc-photo-signature-resizer",
    name: "UPSC",
    sources: [{ title: "UPSC instructions for uploading photo and signature", url: "https://upsconline.nic.in/caf/assets/PDF/instruction-photo-signature-upload-upsc.pdf" }],
    files: [
      { what: "Photo", asks: "JPG, 20 to 200 KB, face covering three quarters of the picture", ...passport, min: 20, max: 200 },
      { what: "Triple signature", asks: "JPG, 20 to 100 KB, 350 to 500 pixels, three signatures in one image", width: 400, height: 500, min: 20, max: 100, ink: true },
    ],
    rules: [
      "Sign three times on plain white paper in black ink, one below the other, with a clear gap between them. Photograph all three together.",
      "The image must hold exactly three signatures, the right way up, on paper without lines.",
      "In the photo, your face must fill at least 75% of the picture. Look straight at the camera, with both ear lobes visible.",
      "A live photo is taken as well, inside the application.",
      "Signature files that don’t meet the specification are rejected.",
    ],
    note: "UPSC gives no pixels for the photo, so we use the usual 3.5 × 4.5 cm shape. The signature is set to 400 × 500, inside its 350 to 500 range.",
    words: "upsc ias ips civil services nda cds capf triple signature three signatures",
  },
  {
    slug: "neet-photo-signature-resizer",
    name: "NEET UG",
    sources: [{ title: "NEET (UG) 2026 information bulletin", url: bulletin("s37bc1ec1d9c3426357e69acd5bf320061/uploads/2026/02/202602231394640855.pdf") }],
    files: [
      { what: "Photo", asks: "JPG or JPEG, 10 to 200 KB, 80% face with ears visible, white background", ...passport, min: 10, max: 200 },
      { what: "Signature", asks: "JPG or JPEG, 10 to 100 KB", width: 413, height: 177, min: 10, max: 100, ink: true },
      { what: "Finger and thumb impressions", asks: "JPG or JPEG, left and right hands. The bulletin says 10 to 200 KB in one place and 50 to 300 KB in another", width: 800, height: 600, min: 50, max: 200 },
    ],
    rules: [
      "The photo may be in colour or black and white, without a mask.",
      "The bulletin says there is no chance to correct the photo, signature or impressions afterwards, so check them before you submit.",
      "Photos that look made or altered by computer are rejected, so only crop yours.",
      "Finger impressions of 50 to 200 KB fit both limits the bulletin gives, so that is what we set.",
      "A live photo is taken as well while you fill in the form.",
      "Certificates go up as PDF files of 50 to 300 KB, not as pictures.",
    ],
    note: "The bulletin gives only KB, no pixels. The widths and heights here are ours, chosen to stay sharp within the limits.",
    words: "neet ug nta medical entrance thumb finger impression",
  },
  {
    slug: "jee-main-cuet-photo-signature-resizer",
    name: "JEE Main and CUET",
    sources: [
      { title: "JEE (Main) 2027 information bulletin", url: bulletin("s3f8e59f4b2fe7c5705bf878bbd494ccdf/uploads/2026/10/202610241890224107.pdf") },
      { title: "CUET (UG) 2026 information bulletin", url: bulletin("s3d1a21da7bca4abff8b0b61b87597de73/uploads/2026/01/202601031633478370.pdf") },
    ],
    files: [
      { what: "Photo, both exams", asks: "JPG or JPEG in colour, 10 to 200 KB, 80% face with ears visible, white background", ...passport, min: 10, max: 200 },
      { what: "JEE Main signature", asks: "JPG or JPEG, 10 to 100 KB", width: 413, height: 177, min: 10, max: 100, ink: true },
      { what: "CUET signature", asks: "JPG or JPEG, 10 to 50 KB", width: 413, height: 177, min: 10, max: 50, ink: true },
    ],
    rules: [
      "The signature limit is the difference: 100 KB for JEE Main, 50 KB for CUET. A file under 50 KB fits both.",
      "Both exams also take a live photo while you fill in the form.",
      "For JEE Main, the Class 10 certificate or marksheet goes up as a PDF of 50 to 300 KB.",
      "The photo must be recent, without a mask.",
    ],
    note: "The bulletins give only KB, no pixels. The widths and heights here are ours, chosen to stay sharp within the limits.",
    words: "jee main mains cuet nta engineering entrance",
  },
  {
    slug: "gate-photo-signature-resizer",
    name: "GATE",
    sources: [{ title: "GATE 2027 photograph and signature page, IIT Madras", url: "https://gate2027.iitm.ac.in/photograph_and_signature" }],
    files: [
      { what: "Photo", asks: "JPEG or JPG, 5 to 600 KB, from 200 × 260 to 530 × 690 pixels", ...passport, min: 5, max: 600 },
      { what: "Signature", asks: "JPEG or JPG, 3 to 300 KB, from 250 × 80 to 580 × 180 pixels", width: 560, height: 170, min: 3, max: 300, ink: true },
    ],
    rules: [
      "The shape counts too. The photo’s width divided by its height must be between 0.66 and 0.89, and the signature must be 2.75 to 3.75 times as wide as it is high.",
      "Your face should cover 60 to 70% of the photo, on a white background.",
      "Glasses are allowed if there is no glare on them. Take them off if you can’t avoid it.",
      "Sign in black or dark blue ink, filling 70 to 80% of the picture. Signatures all in capitals, initials and digital signatures are not accepted.",
      "The same photo is printed on the admit card and the score card.",
    ],
    note: "Both settings here fall inside the allowed pixels and shape.",
    words: "gate iit engineering psu mtech",
  },
  {
    slug: "ctet-photo-signature-resizer",
    name: "CTET",
    sources: [{ title: "CTET September 2026 information bulletin", url: bulletin("s3443dec3062d0286986e21dc0631734c9/uploads/2026/05/202605111250310617.pdf") }],
    files: [
      { what: "Photo", asks: "JPG or JPEG, 10 to 100 KB, 3.5 cm wide and 4.5 cm high", ...passport, min: 10, max: 100 },
      { what: "Signature", asks: "JPG or JPEG, 3 to 30 KB, 3.5 cm long and 1.5 cm high", width: 413, height: 177, min: 3, max: 30, ink: true },
    ],
    rules: [
      "Both the photo and the signature are mandatory.",
      "Use your latest photo: it is matched with the person who comes to the exam centre.",
      "The signature limit is only 30 KB, while NEET and JEE Main allow 100 KB, so a file made for another form can be too large.",
    ],
    note: "The pixels are the bulletin’s centimetres at 300 dots per inch.",
    words: "ctet cbse teacher eligibility tet",
  },
  {
    slug: "bank-exam-photo-signature-resizer",
    name: "IBPS, SBI and RBI",
    sources: [
      { title: "IBPS common recruitment, 2026: scanning guidelines", url: ibps("crpspxvimy26", "k7m5p+fQ15erzNvm0eHb09bfnJt9sc%2FKYaao1bWrpok%3D") },
      { title: "SBI PO, June 2026: scanning guidelines", url: ibps("sbipojun26", "k7m5p+fQ15e7vNTj0NPa2JucmdWyp5rXppSo3aRx") },
      { title: "RBI, January 2026: scanning guidelines", url: ibps("rbijan26", "k7m5p+fQ15e6vNTdwteXoJjWzst9tN%2FFppyXow%3D%3D") },
    ],
    files: [
      { what: "Photo", asks: "200 × 230 pixels preferred, 20 to 50 KB", width: 200, height: 230, min: 20, max: 50 },
      { what: "Signature", asks: "140 × 60 pixels preferred, 10 to 20 KB", width: 140, height: 60, min: 10, max: 20, ink: true },
      { what: "Left thumb impression", asks: "240 × 240 pixels preferred, 20 to 50 KB", width: 240, height: 240, min: 20, max: 50 },
      { what: "Handwritten declaration", asks: "800 × 400 pixels preferred, 50 to 100 KB", width: 800, height: 400, min: 50, max: 100, ink: true },
    ],
    rules: [
      "Sign with a black pen on white paper, not in capital letters.",
      "Write the declaration yourself, in English, in black ink and not in capitals. Its exact words are in your notice.",
      "Put the left thumb impression on white paper in black or blue ink.",
      "Caps, hats and dark glasses are not accepted. Religious headwear is, if it doesn’t cover the face.",
      "A live photo is taken as well, by webcam or phone.",
    ],
    note: "All three ask for the same KB ranges. RBI’s guidelines give pixels only for the photo and the signature.",
    words: "ibps sbi rbi bank po clerk so thumb impression handwritten declaration",
  },
];

export const examFor = (slug: string) => exams.find((e) => e.slug === slug);
