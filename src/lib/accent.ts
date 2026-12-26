/** A product's accent as a text colour: unchanged on light bands, lifted towards white on dark ones (`--accent-keep`). */
export const accentInk = (accent: string) => `color-mix(in oklab, ${accent} var(--accent-keep), white)`;
