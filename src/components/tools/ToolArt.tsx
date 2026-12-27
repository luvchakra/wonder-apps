import type { ReactNode } from "react";
import { EXAM_HUB } from "@/content/tools";

/* One small picture per tool, drawn in one style: white paper, dark outline, yellow for what the tool makes. */

const Photo = ({ x, y, w, h, on }: { x: number; y: number; w: number; h: number; on?: boolean }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx="3" className={on ? "art-on" : "art-paper"} />
    <circle cx={x + w * 0.3} cy={y + h * 0.32} r={h * 0.1} className="art-ink" />
    <path d={`M${x + w * 0.12} ${y + h * 0.82}l${w * 0.26}-${h * 0.36} ${w * 0.17} ${h * 0.2} ${w * 0.13}-${h * 0.14} ${w * 0.2} ${h * 0.3}z`} className="art-ink" />
  </g>
);
const Page = ({ x, y, w = 24, h = 32, on, lines = 3 }: { x: number; y: number; w?: number; h?: number; on?: boolean; lines?: number }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx="3" className={on ? "art-on" : "art-paper"} />
    {Array.from({ length: lines }, (_, i) => (
      <path key={i} d={`M${x + 5} ${y + 8 + i * 6}h${i === lines - 1 ? w - 15 : w - 10}`} className="art-line" />
    ))}
  </g>
);
const Arrow = ({ x, y = 32 }: { x: number; y?: number }) => <path d={`M${x} ${y}h10m-4-4 4 4-4 4`} className="art-line" />;
const SCRIBBLE = "c4-14 9-14 7-3-1 8-5 8-2 1 4-9 7-8 7-2 0 5 4 4 7-1 2-4 5-3 5 0 0 3 4 3 8 0";

const shrink = (kb?: number) => (
  <>
    <Photo x={8} y={10} w={40} h={kb ? 40 : 44} />
    <Arrow x={54} y={30} />
    <Photo x={70} y={20} w={20} h={20} on />
    {kb ? (
      <text x="80" y="54" textAnchor="middle" className="art-text">
        {kb} KB
      </text>
    ) : null}
  </>
);

const art: Record<string, ReactNode> = {
  "compress-image": shrink(),
  "compress-image-to-20kb": shrink(20),
  "compress-image-to-50kb": shrink(50),
  "compress-image-to-100kb": shrink(100),
  "photo-resizer": (
    <>
      <rect x="30" y="10" width="36" height="44" rx="3" className="art-on" />
      <circle cx="48" cy="27" r="7.5" className="art-ink" />
      <path d="M35 53c0-10 5-15 13-15s13 5 13 15z" className="art-ink" />
      <path d="M22 14V4h10M64 4h10v10M74 50v10H64M32 60H22V50" className="art-line" />
    </>
  ),
  "signature-resizer": (
    <>
      <rect x="4" y="16" width="38" height="32" rx="3" className="art-shade" />
      <path d={`M7 36${SCRIBBLE}`} className="art-line" />
      <Arrow x={46} />
      <rect x="60" y="20" width="34" height="24" rx="3" className="art-on" />
      <path d={`M61 35${SCRIBBLE}`} className="art-line" transform="translate(9.5 4.6) scale(.86)" />
    </>
  ),
  "exam-photo-signature-size": (
    <>
      <rect x="20" y="3" width="56" height="58" rx="3" className="art-paper" />
      <path d="M27 13h22M27 21h16M27 29h20" className="art-line" />
      <rect x="54" y="9" width="16" height="21" rx="2" className="art-on" />
      <circle cx="62" cy="16.5" r="3.2" className="art-ink" />
      <path d="M56.5 28c0-5 2-7 5.5-7s5.5 2 5.5 7z" className="art-ink" />
      <rect x="27" y="38" width="43" height="16" rx="2" className="art-on" />
      <path d={`M31 49${SCRIBBLE}`} className="art-line" transform="translate(5 7) scale(.86)" />
    </>
  ),
  "sign-pdf": (
    <>
      <rect x="22" y="5" width="44" height="54" rx="3" className="art-paper" />
      <path d="M30 14h28M30 21h28M30 28h16" className="art-line" />
      <rect x="27" y="35" width="34" height="18" rx="2" className="art-on" />
      <path d={`M28 47${SCRIBBLE}`} className="art-line" transform="translate(4 6.6) scale(.86)" />
      <path d="M62 42 79 21l6 5-17 21-8 3z" className="art-paper" />
    </>
  ),
  "merge-pdf": (
    <>
      <Page x={6} y={6} w={22} h={28} />
      <Page x={16} y={28} w={22} h={28} />
      <Arrow x={45} />
      <Page x={62} y={12} w={28} h={40} on lines={5} />
    </>
  ),
  "split-pdf": (
    <>
      <Page x={8} y={16} w={22} />
      <Page x={37} y={6} w={22} on />
      <Page x={66} y={16} w={22} />
      <path d="M33.5 12v46M62.5 12v46" className="art-line" strokeDasharray="1 5" />
    </>
  ),
  "jpg-to-pdf": (
    <>
      <Photo x={4} y={8} w={32} h={24} />
      <Photo x={10} y={32} w={32} h={24} />
      <Arrow x={47} />
      <rect x="62" y="10" width="30" height="44" rx="3" className="art-on" />
      <text x="77" y="36" textAnchor="middle" className="art-text">
        PDF
      </text>
    </>
  ),
  "remove-pdf-password": (
    <>
      <Page x={6} y={12} w={30} h={40} lines={2} />
      <path d="M15 37v-3a6 6 0 0 1 12 0v3" className="art-line" />
      <rect x="12" y="36" width="18" height="12" rx="2" className="art-ink" />
      <Arrow x={43} />
      <Page x={60} y={12} w={30} h={40} on lines={5} />
    </>
  ),
  "passport-photo-sheet": (
    <>
      <rect x="8" y="8" width="80" height="48" rx="3" className="art-paper" />
      {[14, 32, 50, 68].flatMap((x) =>
        [13, 34].map((y) => (
          <g key={`${x}-${y}`}>
            <rect x={x} y={y} width="14" height="17" rx="1" className="art-on" />
            <circle cx={x + 7} cy={y + 6.5} r="3" className="art-ink" />
            <path d={`M${x + 2} ${y + 16.5}c0-4 2-5.5 5-5.5s5 1.5 5 5.5z`} className="art-ink" />
          </g>
        )),
      )}
    </>
  ),
  "photo-with-name-and-date": (
    <>
      <rect x="28" y="4" width="40" height="56" rx="3" className="art-paper" />
      <circle cx="48" cy="17" r="7" className="art-ink" />
      <path d="M35 41c0-10 5-15 13-15s13 5 13 15z" className="art-ink" />
      <rect x="28" y="41" width="40" height="19" rx="3" className="art-on" />
      <path d="M34 47.5h28M39 54h18" className="art-line" />
    </>
  ),
  "increase-image-size-in-kb": (
    <>
      <Photo x={6} y={22} w={22} h={20} />
      <Arrow x={34} />
      <Photo x={50} y={6} w={40} h={38} on />
      <text x="70" y="59" textAnchor="middle" className="art-text">
        + KB
      </text>
    </>
  ),
  "whatsapp-chat-to-pdf": (
    <>
      <path d="M6 12h30a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H15l-6 6v-6H6a3 3 0 0 1-3-3V15a3 3 0 0 1 3-3z" className="art-paper" />
      <path d="M10 20h22" className="art-line" />
      <path d="M16 35h23a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-3v5l-6-5H16a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3z" className="art-shade" />
      <path d="M19 42.5h16" className="art-line" />
      <Arrow x={48} />
      <Page x={65} y={12} w={27} h={40} on lines={5} />
    </>
  ),
  "meesho-flipkart-label-crop": (
    <>
      <rect x="6" y="6" width="34" height="52" rx="3" className="art-paper" />
      <path d="M12 14h22M12 20h14" className="art-line" />
      <path d="M12 26v7m4-7v7m5-7v7m3-7v7m5-7v7m4-7v7" className="art-line" />
      <path d="M3 39h42" className="art-line" strokeDasharray="4 3" />
      <path d="M12 46h22M12 51h14" className="art-line" opacity=".35" />
      <Arrow x={48} />
      <rect x="64" y="15" width="29" height="34" rx="3" className="art-on" />
      <path d="M70 23h17M70 29h11" className="art-line" />
      <path d="M70 35v8m4-8v8m4-8v8m3-8v8m5-8v8" className="art-line" />
    </>
  ),
  "bank-statement-to-excel": (
    <>
      <Page x={5} y={9} w={33} h={46} lines={6} />
      <Arrow x={43} />
      <rect x="59" y="14" width="34" height="36" rx="3" className="art-paper" />
      <path d="M59 17a3 3 0 0 1 3-3h28a3 3 0 0 1 3 3v6H59z" className="art-on" />
      <path d="M59 32h34M59 41h34M70 23v27M82 23v27" className="art-line" />
    </>
  ),
  "resume-checker": (
    <>
      <rect x="22" y="6" width="40" height="52" rx="3" className="art-paper" />
      <circle cx="32" cy="17" r="5" className="art-ink" />
      <path d="M42 14h14M42 20h9M29 30h26M29 37h18M29 44h14" className="art-line" />
      <circle cx="65" cy="44" r="12" className="art-on" />
      <path d="m59.5 44 4 4 7-8" className="art-line" />
    </>
  ),
  "remove-background": (
    <>
      <rect x="4" y="12" width="36" height="40" rx="3" className="art-shade" />
      <circle cx="22" cy="28" r="6.5" className="art-ink" />
      <path d="M11 51c0-9 4-14 11-14s11 5 11 14z" className="art-ink" />
      <Arrow x={45} />
      <rect x="60" y="12" width="32" height="40" rx="3" className="art-line" strokeDasharray="4 4" />
      <circle cx="76" cy="28" r="6.5" className="art-on" />
      <path d="M65 51c0-9 4-14 11-14s11 5 11 14z" className="art-on" />
    </>
  ),
  "qr-code-generator": (
    <>
      <rect x="25" y="9" width="46" height="46" rx="4" className="art-paper" />
      {[[30, 14], [54, 14], [30, 38]].map(([x, y]) => (
        <g key={`${x} ${y}`}>
          <rect x={x} y={y} width="12" height="12" rx="2" className="art-on" />
          <rect x={x + 4} y={y + 4} width="4" height="4" className="art-ink" />
        </g>
      ))}
      <path d="M46 14h4v4h-4zM46 22h4v4h-4zM30 30h4v4h-4zM38 30h4v4h-4zM46 30h4v4h-4zM54 30h4v4h-4zM62 30h4v4h-4zM46 38h4v4h-4zM54 38h4v4h-4zM50 46h4v4h-4zM62 42h4v4h-4zM58 46h4v4h-4z" className="art-ink" />
    </>
  ),
  "fill-pdf-form": (
    <>
      <rect x="20" y="5" width="56" height="54" rx="3" className="art-paper" />
      <path d="M27 14h16M27 28h12M37 46h22" className="art-line" />
      <rect x="27" y="18" width="42" height="7" rx="1.5" className="art-on" />
      <rect x="27" y="32" width="42" height="7" rx="1.5" className="art-on" />
      <rect x="27" y="43" width="7" height="7" rx="1.5" className="art-on" />
      <path d="m28.5 46.5 2 2 4-5M31 21.5h12" className="art-line" />
    </>
  ),
  "sharpen-blurry-photo": (
    <>
      <rect x="4" y="12" width="36" height="40" rx="3" className="art-shade" />
      <circle cx="22" cy="28" r="7" className="art-ink" opacity=".25" />
      <circle cx="22" cy="28" r="5" className="art-ink" opacity=".3" />
      <path d="M9 52c0-11 5-16 13-16s13 5 13 16z" className="art-ink" opacity=".25" />
      <path d="M12 52c0-8 4-13 10-13s10 5 10 13z" className="art-ink" opacity=".3" />
      <Arrow x={45} />
      <rect x="60" y="12" width="32" height="40" rx="3" className="art-paper" />
      <circle cx="76" cy="28" r="6.5" className="art-on" />
      <path d="M65 51c0-9 4-14 11-14s11 5 11 14z" className="art-on" />
      <path d="M88 4v8M84 8h8" className="art-line" />
    </>
  ),
  "audio-to-text": (
    <>
      <rect x="16" y="9" width="14" height="27" rx="7" className="art-on" />
      <path d="M10 28c0 8 5 14 13 14s13-6 13-14M23 42v10M15 52h16" className="art-line" />
      <Arrow x={43} />
      <rect x="60" y="8" width="32" height="48" rx="3" className="art-paper" />
      <path d="M66 18h20M66 26h20M66 34h14M66 42h20" className="art-line" />
    </>
  ),
  "image-to-word-excel": (
    <>
      <Photo x={4} y={14} w={34} h={34} />
      <Arrow x={43} />
      <rect x="60" y="6" width="32" height="24" rx="3" className="art-paper" />
      <path d="M65 13h22M65 18h22M65 23h13" className="art-line" />
      <rect x="60" y="35" width="32" height="24" rx="3" className="art-paper" />
      <rect x="60" y="35" width="32" height="7" rx="2" className="art-on" />
      <path d="M60 50.5h32M71 42v17M82 42v17" className="art-line" />
    </>
  ),
  "picture-to-svg": (
    <>
      <Photo x={4} y={16} w={34} h={30} />
      <Arrow x={43} />
      <path d="M64 46C64 22 90 42 90 16" className="art-line" />
      <rect x="60.5" y="42.5" width="7" height="7" className="art-on" />
      <rect x="86.5" y="12.5" width="7" height="7" className="art-on" />
      <path d="M64 46V24M90 16v22" className="art-line" opacity=".4" />
      <circle cx="64" cy="23" r="3" className="art-paper" />
      <circle cx="90" cy="39" r="3" className="art-paper" />
    </>
  ),
  "email-to-pdf": (
    <>
      <rect x="4" y="9" width="34" height="22" rx="3" className="art-paper" />
      <path d="m6 12 15 10 15-10" className="art-line" />
      <rect x="10" y="33" width="34" height="22" rx="3" className="art-paper" />
      <path d="m12 36 15 10 15-10" className="art-line" />
      <Arrow x={49} />
      <Page x={65} y={12} w={27} h={40} on lines={5} />
    </>
  ),
};

export function ToolArt({ slug, className = "" }: { slug: string; className?: string }) {
  return (
    <svg viewBox="0 0 96 64" className={`tool-art ${className}`} aria-hidden focusable="false">
      {art[slug] ?? art[EXAM_HUB]}
    </svg>
  );
}
