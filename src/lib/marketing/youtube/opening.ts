/**
 * What opening the upload page does: it shows what is saved, and when that is old it has the folder read again, once. A page
 * that was opened in the background waits until somebody looks at it.
 */
export async function onOpening({ load, read, front, change, gone }: {
  load: () => Promise<{ stale: boolean } | null>;
  read: () => Promise<void>;
  /** Whether the page is in front, and when that may have changed. */
  front: () => boolean; change: () => Promise<void>;
  /** The page was left. */
  gone: () => boolean;
}): Promise<void> {
  for (;;) {
    const s = await load();
    if (!s || gone()) return;
    if (front()) return s.stale ? read() : undefined;
    while (!front()) { await change(); if (gone()) return; }
  }
}
