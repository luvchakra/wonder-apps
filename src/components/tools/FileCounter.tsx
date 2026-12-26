"use client";

import { useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { bySlug, toolPath } from "@/content/tools";
import { hold } from "@/lib/tools/handoff";

const FOR_IMAGES = [
  ["compress-image", "Make it smaller"],
  ["photo-resizer", "Fit it to a form or passport size"],
  ["signature-resizer", "Clean up a signature"],
  ["passport-photo-sheet", "Print passport photos of it"],
  ["jpg-to-pdf", "Turn it into a PDF"],
] as const;
const FOR_PDFS = [
  ["sign-pdf", "Sign it"],
  ["merge-pdf", "Join it with other PDFs"],
  ["split-pdf", "Take out some pages"],
  ["remove-pdf-password", "Take off its password"],
] as const;

const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
const isImage = (f: File) => f.type.startsWith("image/") || /\.hei[cf]$/i.test(f.name);

/** Drop a file, see what can be done with it, and take it along to that tool. Nothing leaves the browser. */
export function FileCounter() {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState("");

  const take = (list: FileList | null) => {
    const all = [...(list ?? [])];
    if (!all.length) return;
    const kind = isPdf(all[0]) ? isPdf : isImage;
    const usable = all.filter(kind);
    setFiles(usable);
    setProblem(usable.length ? "" : "That file isn’t a photo or a PDF. Try a JPG, PNG, WebP or PDF.");
  };
  const drop = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      take(e.dataTransfer.files);
    },
  };

  if (files.length)
    return (
      <div className="tool counter counter-choices" {...drop}>
        <p className="counter-file" role="status">
          <b>{files.length === 1 ? files[0].name : `${files.length} files`}</b> What does {files.length === 1 ? "it" : "each"} need?
        </p>
        <ul>
          {(isPdf(files[0]) ? FOR_PDFS : FOR_IMAGES).map(([slug, label]) => (
            <li key={slug}>
              <button
                type="button"
                onClick={() => {
                  hold(files);
                  router.push(toolPath(slug));
                }}
              >
                <span>
                  {label}
                  <small>{bySlug(slug).name}</small>
                </span>
                <ArrowRight className="size-5 shrink-0" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="link" onClick={() => setFiles([])}>
          Choose a different file
        </button>
      </div>
    );

  return (
    <div className="tool counter">
      <label className={`drop ${over ? "over" : ""}`} {...drop}>
        <input
          type="file"
          accept="image/*,.heic,.heif,application/pdf,.pdf"
          multiple
          onChange={(e) => {
            take(e.target.files);
            e.target.value = "";
          }}
        />
        <span className="drop-button">Choose a photo or PDF</span>
        <span>Not sure which tool? Start with your file.</span>
        {problem ? (
          <span role="alert" className="font-semibold">
            {problem}
          </span>
        ) : null}
      </label>
    </div>
  );
}
