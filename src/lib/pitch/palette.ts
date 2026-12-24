import type { Color } from "./layout";
import type { Pack } from "./schema";

export const palette = (t: Pack["theme"]): Record<Color, string> => ({ ...t, white: "FFFFFF", line: "D9DEE5", pale: "CBD5E1", gap: "D97706" });
