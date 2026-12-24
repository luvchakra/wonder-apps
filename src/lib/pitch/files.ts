import "server-only";
import JSZip from "jszip";
import { drawDeck, imagesOf, stampOf } from "./deck";
import { buildDocx } from "./docx";
import { fill, valuesOf } from "./fill";
import { buildPptx } from "./pptx";
import { DOCS, isDoc, type Company, type Pack } from "./schema";
import { readPictures } from "./store";
import { buildXlsx } from "./xlsx";

const TYPE = {
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  zip: "application/zip",
} as const;

export type File = { name: string; type: string; bytes: Buffer };

/** Builds one download from what is stored now: deck.pptx, model.xlsx, <document>.docx or all.zip. Null when there is no such file. */
export async function makeFile(p: Pack, c: Company, key: string): Promise<File | null> {
  const app = p.name.replace(/[^A-Za-z0-9]+/g, "-");
  if (key === "deck.pptx") {
    const slides = drawDeck(p, c);
    return { name: `${app}-Investor-Deck.pptx`, type: TYPE.pptx, bytes: await buildPptx(p, slides, await readPictures(imagesOf(slides))) };
  }
  if (key === "model.xlsx") return { name: `${app}-Financial-Model.xlsx`, type: TYPE.xlsx, bytes: await buildXlsx(p) };
  if (key === "all.zip") {
    const keys = ["deck.pptx", ...Object.keys(DOCS).filter((d) => d !== "emails" && d !== "qa").map((d) => `${d}.docx`), "model.xlsx"];
    const zip = new JSZip();
    for (const f of await Promise.all(keys.map((k) => makeFile(p, c, k)))) if (f) zip.file(f.name, f.bytes);
    return { name: `${app}-Investor-Pack.zip`, type: TYPE.zip, bytes: await zip.generateAsync({ type: "nodebuffer" }) };
  }
  const doc = key.replace(/\.docx$/, "");
  if (key.endsWith(".docx") && isDoc(doc)) {
    const title = doc === "onepager" ? p.name : `${p.name}: ${DOCS[doc].name.toLowerCase()}`;
    return { name: `${app}-${DOCS[doc].file}.docx`, type: TYPE.docx, bytes: await buildDocx(p, title, fill(p.docs[doc], valuesOf(p, c)), stampOf(p), doc === "onepager") };
  }
  return null;
}
