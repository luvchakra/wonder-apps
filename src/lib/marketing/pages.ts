/** The Upload page's Timetable, one page at a time. It only decides what is shown. */
export const SIZES = [5, 10, 15, 20, 50];
export const USUAL_SIZE = 10;

/** The number per page this browser remembered; anything else than one of the choices gives the usual one. */
export const sizeFrom = (stored: string | null) => SIZES.find((n) => String(n) === stored) ?? USUAL_SIZE;

/**
 * The page that holds the video at position `at` (from 0). The position is kept, not the page number, so another number
 * per page still shows that video. Past the end gives the last page, from its first video.
 * `start` and `end` cut the page out of the list; `page` and `pages` are for reading, from 1.
 */
export function pageAt(total: number, size: number, at: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.floor(Math.max(0, at) / size) + 1);
  const start = (page - 1) * size;
  return { page, pages, start, end: Math.min(total, start + size), at: at >= 0 && at < total ? at : start };
}
