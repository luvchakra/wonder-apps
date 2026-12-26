/**
 * Photo and signature sizes that real forms ask for, shown on the tool pages they help with. Each line was
 * read in the publisher's own document at `source` on 27 December 2026. Add one only after opening the
 * document; leave out sizes that only coaching sites quote, because they disagree with each other.
 */
type Asked = { form: string; what: "Photo" | "Signature"; size: string; source: string; tools: string[] };

const IBPS = "https://ibpsreg.ibps.in/bpclapr26/uploads/loadpdf.php?file=k7m5p+fQ15eqys7fwtnXnJ+V2sm0cN7Yk6ed13A%3D&t=1LHArOLA2di0yczXwNDa083LmNWypw%3D%3D";
const UPSC = "https://upsconline.nic.in/caf/assets/PDF/instruction-photo-signature-upload-upsc.pdf";
const IBPS_FORM = "Recruitment form on the IBPS site, April 2026";
const UPSC_FORM = "UPSC online application";

export const askedSizes: Asked[] = [
  { form: IBPS_FORM, what: "Photo", size: "200 × 230 pixels, 20 to 50 KB", source: IBPS, tools: ["compress-image-to-50kb", "photo-resizer", "increase-image-size-in-kb"] },
  { form: IBPS_FORM, what: "Signature", size: "140 × 60 pixels, 10 to 20 KB", source: IBPS, tools: ["compress-image-to-20kb", "signature-resizer"] },
  { form: UPSC_FORM, what: "Photo", size: "JPG, 20 to 200 KB", source: UPSC, tools: ["photo-resizer", "increase-image-size-in-kb"] },
  { form: UPSC_FORM, what: "Signature", size: "JPG, 350 to 500 pixels, 20 to 100 KB", source: UPSC, tools: ["compress-image-to-100kb", "signature-resizer"] },
];
