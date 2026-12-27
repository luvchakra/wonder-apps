"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { ToolPage } from "@/content/tools";

const mounts: Record<ToolPage["tool"], () => Promise<(root: HTMLElement) => void>> = {
  "images-to-pdf": async () => (await import("@/lib/tools/images-to-pdf")).mountImagesToPdf,
  compress: async () => (await import("@/lib/tools/compress")).mountCompress,
  resize: async () => (await import("@/lib/tools/resize")).mountResize,
  merge: async () => (await import("@/lib/tools/merge")).mountMerge,
  split: async () => (await import("@/lib/tools/split")).mountSplit,
  sign: async () => (await import("@/lib/tools/sign")).mountSign,
  unlock: async () => (await import("@/lib/tools/unlock")).mountUnlock,
  chat: async () => (await import("@/lib/tools/chat")).mountChat,
  email: async () => (await import("@/lib/tools/email")).mountEmail,
  labels: async () => (await import("@/lib/tools/labels")).mountLabels,
  bank: async () => (await import("@/lib/tools/bank")).mountBank,
  resume: async () => (await import("@/lib/tools/resume")).mountResume,
  cutout: async () => (await import("@/lib/tools/cutout")).mountCutout,
  qr: async () => (await import("@/lib/tools/qr")).mountQr,
  fill: async () => (await import("@/lib/tools/fill")).mountFill,
  sharpen: async () => (await import("@/lib/tools/sharpen")).mountSharpen,
  listen: async () => (await import("@/lib/tools/listen")).mountListen,
  scan: async () => (await import("@/lib/tools/scan")).mountScan,
  svg: async () => (await import("@/lib/tools/svg")).mountSvg,
  grow: async () => (await import("@/lib/tools/grow")).mountGrow,
};

/** Loads one tool's script and hands it the server-rendered controls inside. */
export function ToolMount({ tool, kind, children }: { tool: ToolPage["tool"]; kind?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    void mounts[tool]().then((mount) => {
      // Effects run twice in development; listeners must be added once.
      if (root.dataset.ready || !root.isConnected) return;
      mount(root);
      root.dataset.ready = "true";
    });
  }, [tool]);
  return (
    <div ref={ref} className="tool" data-kind={kind}>
      {children}
    </div>
  );
}
