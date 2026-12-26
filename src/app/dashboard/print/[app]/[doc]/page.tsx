import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { PrintButton } from "@/components/dashboard/pitch/PrintButton";
import { Slide } from "@/components/dashboard/pitch/Slide";
import { requireSession } from "@/lib/dashboard/session";
import { drawDeck, stampOf } from "@/lib/pitch/deck";
import { fill, valuesOf } from "@/lib/pitch/fill";
import { palette } from "@/lib/pitch/palette";
import { DOCS, isDoc } from "@/lib/pitch/schema";
import { readPitch } from "@/lib/pitch/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Investor material", robots: { index: false, follow: false } };

/** A page laid out for paper: the deck one slide to a page, or a document on A4. */
export default async function PrintPage({ params }: { params: Promise<{ app: string; doc: string }> }) {
  await requireSession();
  const { app, doc } = await params;
  const { packs, company } = await readPitch();
  const p = packs.find((x) => x.id === app);
  if (!p || (doc !== "deck" && !isDoc(doc))) notFound();
  const hex = palette(p.theme);
  const bar = (
    <div className="no-print" style={{ position: "sticky", top: 0, zIndex: 1, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16, padding: 16, background: "#fff", borderBottom: "1px solid #e5e7eb" }}>
      <PrintButton />
      <span style={{ fontSize: 14, color: "#4b5563" }}>In the window that opens, choose &quot;Save as PDF&quot; as the printer.</span>
    </div>
  );
  if (doc === "deck") {
    return (
      <div className="pitch-print">
        <style>{`@page{size:13.333in 7.5in;margin:0}html,body{margin:0;background:#fff}.pitch-print{color:#111827;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}.pitch-print .page{max-width:1100px;margin:16px auto;border:1px solid #e5e7eb}@media print{.no-print{display:none!important}.pitch-print .page{max-width:none;width:13.333in;height:7.5in;margin:0;border:0;overflow:hidden;break-after:page}.pitch-print .page:last-child{break-after:auto}}`}</style>
        {bar}
        {drawDeck(p, company).map((s, i) => (
          <div key={i} className="page"><Slide slide={s} hex={hex} number={i + 1} /></div>
        ))}
      </div>
    );
  }
  if (!isDoc(doc)) notFound();
  const one = doc === "onepager";
  return (
    <div className="pitch-doc">
      <style>{`@page{size:A4;margin:${one ? "12mm 16mm" : "18mm"}}html,body{margin:0;background:#fff}.pitch-doc{min-height:100dvh;background:#fff;color:#333a45;font:${one ? "13px/1.42" : "15px/1.55"} Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}.pitch-doc article{max-width:760px;margin:0 auto;padding:24px 16px}.pitch-doc h1{font-size:${one ? 26 : 30}px;font-weight:700;color:#${hex.ink};margin:0 0 10px}.pitch-doc h2{font-size:${one ? 15 : 20}px;font-weight:700;color:#${hex.accent};margin:${one ? "12px 0 3px" : "26px 0 8px"};break-after:avoid}.pitch-doc h3{font-size:16px;font-weight:700;color:#${hex.ink};margin:18px 0 6px;break-after:avoid}.pitch-doc p{margin:0 0 ${one ? 6 : 10}px}.pitch-doc ul,.pitch-doc ol{margin:0 0 ${one ? 6 : 10}px;padding-left:20px}.pitch-doc ul{list-style:disc}.pitch-doc ol{list-style:decimal}.pitch-doc li{margin-bottom:${one ? 2 : 4}px}.pitch-doc strong{color:#${hex.ink}}.pitch-doc a{color:#${hex.accent};text-decoration:underline}.pitch-doc table{width:100%;border-collapse:collapse;margin:0 0 12px;font-size:${one ? 12 : 13}px}.pitch-doc th{background:#${hex.dark};color:#fff;text-align:left;padding:7px 9px}.pitch-doc td{border-bottom:1px solid #d9dee5;padding:7px 9px;vertical-align:top}.pitch-doc tr{break-inside:avoid}.pitch-doc .stamp{font-size:11px;color:#${hex.muted};margin-top:14px}@media screen{.pitch-doc table{display:block;overflow-x:auto}}@media print{.no-print{display:none!important}.pitch-doc article{max-width:none;padding:0}}`}</style>
      {bar}
      <article>
        <h1>{one ? p.name : `${p.name}: ${DOCS[doc].name.toLowerCase()}`}</h1>
        <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{ table: ({ children }) => <table tabIndex={0}>{children}</table>, th: ({ children }) => (children ? <th>{children}</th> : <td />) }}>{fill(p.docs[doc], valuesOf(p, company))}</ReactMarkdown>
        <p className="stamp">{stampOf(p)}</p>
      </article>
    </div>
  );
}
