/** Files chosen on the home page, kept in memory until the tool page the visitor picks opens. */
let held: File[] = [];

export const hold = (files: File[]) => void (held = files);

export function takeHeld() {
  const files = held;
  held = [];
  return files;
}
