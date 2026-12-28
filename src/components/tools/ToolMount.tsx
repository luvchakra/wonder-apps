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
    // A file can be picked before the script is here, on a slow line. The tool takes it once it starts (`onFiles`);
    // until then the bar shows that the pick was noticed.
    const input = root.querySelector<HTMLInputElement>("[data-drop] input[type=file]");
    const busy = root.querySelector<HTMLElement>("[data-busy]");
    const wait = (on: boolean) => {
      if (!busy) return;
      root.toggleAttribute("data-working", on);
      busy.querySelector("[role=progressbar]")?.toggleAttribute("data-unknown", on);
      busy.hidden = !on;
    };
    const picked = () => {
      if (!root.dataset.ready && !root.dataset.failed && input?.files?.length) wait(true);
    };
    input?.addEventListener("change", picked);
    picked();
    const load = mounts[tool];
    load()
      .catch(() => new Promise((done) => setTimeout(done, 1500)).then(load))
      .then((mount) => {
        // Effects run twice in development; listeners must be added once.
        if (root.dataset.ready || !root.isConnected) return;
        wait(false);
        mount(root);
        root.dataset.ready = "true";
      })
      .catch((error) => {
        console.error(error);
        if (root.dataset.ready || !root.isConnected) return;
        wait(false);
        root.dataset.failed = "true";
        const status = root.querySelector<HTMLElement>("[data-status]");
        if (!status) return;
        status.textContent = "This tool could not load. Check your connection, then refresh the page.";
        status.dataset.kind = "error";
      });
    return () => input?.removeEventListener("change", picked);
  }, [tool]);
  return (
    <div ref={ref} className="tool" data-kind={kind}>
      {children}
    </div>
  );
}
