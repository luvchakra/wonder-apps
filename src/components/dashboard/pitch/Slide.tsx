/* eslint-disable @next/next/no-img-element -- pictures come from a signed-in route and are drawn at slide scale */
import type { CSSProperties } from "react";
import type { Run } from "@/lib/pitch/fill";
import { H, W, type Color, type Drawn, type El, type Para } from "@/lib/pitch/layout";

/**
 * One slide, drawn from the same elements as the PowerPoint file. Sizes are in container units,
 * so a slide is sharp at any width: a thumbnail, the page, or a full screen.
 */
export type Hexes = Record<Color, string>;
const u = (inches: number) => `${(inches * 100) / W}cqw`;
const pt = (n: number) => u(n / 72);

/** `flat` draws a picture of the slide: no links and no headings, for thumbnails. */
export function Slide({ slide, hex, number, flat = false }: { slide: Drawn; hex: Hexes; number: number; flat?: boolean }) {
  const c = (k: Color) => `#${hex[k]}`;
  return (
    <div style={{ containerType: "inline-size", width: "100%", aspectRatio: `${W} / ${H}` }}>
      <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", background: c(slide.bg), fontFamily: 'Arial, "Liberation Sans", Arimo, Helvetica, sans-serif', lineHeight: 1.15, letterSpacing: "normal" }}>
        {slide.els.map((e, i) => (
          <Element key={i} e={e} c={c} flat={flat} />
        ))}
        {number > 1 ? <span style={{ position: "absolute", right: u(0.6), top: u(7.03), height: u(0.24), fontSize: pt(10), color: c(slide.dark ? "pale" : "muted") }}>{number}</span> : null}
      </div>
    </div>
  );
}

const at = (e: { x: number; y: number; w: number; h: number }): CSSProperties => ({ position: "absolute", left: u(e.x), top: u(e.y), width: u(e.w), height: u(e.h) });

function Runs({ list, c }: { list: Run[]; c: (k: Color) => string }) {
  return list.map((r, i) => (
    <span key={i} style={{ ...(r.bold || r.gap ? { fontWeight: 700 } : {}), ...(r.gap ? { color: c("gap") } : {}) }}>
      {r.text}
    </span>
  ));
}

function Element({ e, c, flat }: { e: El; c: (k: Color) => string; flat: boolean }) {
  if (e.k === "rect") return <div style={{ ...at(e), background: c(e.fill), borderRadius: e.r ? u(e.r) : 0 }} />;
  if (e.k === "oval") return <div style={{ ...at(e), background: c(e.fill), borderRadius: "50%" }} />;
  if (e.k === "image") return <img src={`/api/dashboard/pitch/image/${e.id}`} alt={e.alt} style={{ ...at(e), objectFit: e.fit === "cover" ? "cover" : "contain", objectPosition: e.fit === "cover" ? "left top" : "left center" }} />;
  if (e.k === "bars") return <Bars e={e} c={c} />;
  if (e.k === "table") {
    return (
      <table style={{ position: "absolute", left: u(e.x), top: u(e.y), width: u(e.w), borderCollapse: "collapse", tableLayout: "fixed", fontSize: pt(e.size) }}>
        <colgroup>
          {e.cols.map((w, i) => (
            <col key={i} style={{ width: u(w) }} />
          ))}
        </colgroup>
        <tbody>
          {e.cells.map((r, y) => (
            <tr key={y} style={{ height: u(e.rowH[y]) }}>
              {r.map((cell, x) => {
                const ours = e.highlight && x === 1;
                const Tag = y === 0 ? "th" : "td";
                return (
                  <Tag key={x} style={{ padding: `${u(0.06)} ${u(0.12)}`, textAlign: "left", verticalAlign: "middle", borderBottom: `${u(0.01)} solid ${c("line")}`, background: y === 0 ? c("dark") : ours ? c("soft") : "transparent", color: y === 0 ? c("white") : x === 0 || ours ? c("ink") : c("muted"), fontWeight: y === 0 || x === 0 ? 700 : 400 }}>
                    <Runs list={cell} c={c} />
                  </Tag>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  const Tag = e.title && !flat ? "h2" : "div";
  return (
    <Tag style={{ ...at(e), margin: 0, display: "flex", flexDirection: "column", justifyContent: e.valign === "middle" ? "center" : e.valign === "bottom" ? "flex-end" : "flex-start", textAlign: e.align ?? "left", fontSize: pt(e.size), fontWeight: e.bold ? 700 : 400, color: c(e.color), overflowWrap: "break-word" }}>
      {e.paras.map((q, i) => (
        <Paragraph key={i} q={q} bullet={!!e.bullet} after={i < e.paras.length - 1 ? (e.after ?? 0) : 0} c={c} flat={flat} />
      ))}
    </Tag>
  );
}

function Paragraph({ q, bullet, after, c, flat }: { q: Para; bullet: boolean; after: number; c: (k: Color) => string; flat: boolean }) {
  const style: CSSProperties = { display: "block", marginBottom: pt(after), ...(q.size ? { fontSize: pt(q.size) } : {}), ...(q.color ? { color: c(q.color) } : {}), ...(q.bold ? { fontWeight: 700 } : {}), ...(bullet ? { position: "relative", paddingLeft: pt(14) } : {}) };
  const inner = <Runs list={q.runs} c={c} />;
  return (
    <span style={style}>
      {bullet ? <span aria-hidden style={{ position: "absolute", left: 0 }}>•</span> : null}
      {q.href && !flat ? (
        <a href={q.href} target="_blank" rel="noopener noreferrer" style={{ color: c("accent"), textDecoration: "underline" }}>
          {inner}
        </a>
      ) : (
        inner
      )}
    </span>
  );
}

/** The page's copy of the file's native chart. */
function Bars({ e, c }: { e: Extract<El, { k: "bars" }>; c: (k: Color) => string }) {
  const max = Math.max(...e.series.flatMap((s) => s.values), 1);
  return (
    <figure style={{ ...at(e), margin: 0, display: "flex", flexDirection: "column", fontSize: pt(13), color: c("muted") }}>
      <figcaption style={{ textAlign: "center" }}>Revenue and costs, {e.unit}</figcaption>
      <div style={{ flex: 1, display: "flex", gap: u(0.5), padding: `${u(0.15)} ${u(0.3)} 0`, borderBottom: `${u(0.01)} solid ${c("line")}` }}>
        {e.labels.map((l, i) => (
          <div key={l} style={{ flex: 1, display: "flex", alignItems: "flex-end", gap: u(0.06) }}>
            {e.series.map((s) => (
              <div key={s.name} style={{ flex: 1, height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center" }}>
                <span style={{ color: c("ink") }}>{s.values[i].toLocaleString("en-IN")}</span>
                <div style={{ width: "100%", height: `${(s.values[i] / max) * 86}%`, background: c(s.color) }} />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: u(0.5), padding: `${u(0.08)} ${u(0.3)}` }}>
        {e.labels.map((l) => (
          <span key={l} style={{ flex: 1, textAlign: "center" }}>{l}</span>
        ))}
      </div>
      <div style={{ display: "flex", gap: u(0.4), justifyContent: "center" }}>
        {e.series.map((s) => (
          <span key={s.name} style={{ display: "flex", alignItems: "center", gap: u(0.08) }}>
            <i style={{ width: u(0.14), height: u(0.14), background: c(s.color) }} />
            {s.name}
          </span>
        ))}
      </div>
    </figure>
  );
}
