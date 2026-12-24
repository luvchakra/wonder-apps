import { fillAll, valuesOf } from "./fill";
import { drawSlide, type Drawn } from "./layout";
import type { Company, Pack } from "./schema";

/** Printed on every slide until the founder marks the deck ready. */
export const stampOf = (p: Pick<Pack, "hold" | "ready">) => (p.hold ? "Draft, not for sharing" : p.ready ? "Confidential" : "Draft");

export function drawDeck(p: Pack, c: Company): Drawn[] {
  const values = valuesOf(p, c);
  const ctx = { name: p.name, logo: p.logo, logoDark: p.logoDark, stamp: stampOf(p), model: p.model, values };
  return fillAll(p.slides, values).map((s) => drawSlide(s, ctx));
}

export const imagesOf = (deck: Drawn[]) => [...new Set(deck.flatMap((s) => s.els.flatMap((e) => (e.k === "image" ? [e.id] : []))))];
