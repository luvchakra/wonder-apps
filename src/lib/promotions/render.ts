import type { Brand, Wording } from "./schema";

/**
 * Turns the wording and an app's brand into the email itself. Pure, so the page's preview and the
 * email that leaves are the same thing.
 *
 * The body is plain text: a blank line starts a paragraph, lines starting with "- " are bullets,
 * **words** are bold, {org} is the reader's organisation.
 */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const host = (url: string) => url.replace(/^https:\/\//, "").replace(/\/.*$/, "");

/** Links to our own sites say which email brought the reader, never who they are. `new_members_by_source` reads these. */
function tagged(url: string, campaign: string): string {
  if (!campaign || !/^https:\/\/([a-z0-9-]+\.)*(wonderapps\.biz|waysofwise\.com)([/?#]|$)/i.test(url)) return url;
  const u = new URL(url);
  for (const [k, v] of [["utm_source", "email"], ["utm_medium", "email"], ["utm_campaign", campaign]]) u.searchParams.set(k, v);
  return u.href;
}

/** Black or white, whichever reads better on the colour. */
export function inkOn(hex: string): "#ffffff" | "#111111" {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (l + 0.05) >= (l + 0.05) / (0.0056 + 0.05) ? "#ffffff" : "#111111";
}

export const usesOrg = (w: Pick<Wording, "subject" | "body">) => /\{org\}/.test(w.subject + w.body);

type Block = { list: boolean; lines: string[] };
function blocks(body: string): Block[] {
  const out: Block[] = [];
  let open = false;
  for (const raw of body.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) {
      open = false;
      continue;
    }
    const list = /^[-•]\s+/.test(l);
    const last = out.at(-1);
    if (open && last && last.list === list) last.lines.push(list ? l.replace(/^[-•]\s+/, "") : l);
    else out.push({ list, lines: [list ? l.replace(/^[-•]\s+/, "") : l] });
    open = true;
  }
  return out;
}

/** `campaign` is the wording's id; without one (a draft) links carry no tags. */
export function render(w: Wording, b: Brand, org: string, logoSrc: string, campaign = ""): { subject: string; html: string; text: string } {
  const fill = (s: string) => s.replace(/\{org\}/g, () => org);
  const rich = (s: string) => esc(fill(s)).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  const plain = (s: string) => fill(s).replace(/\*\*(.+?)\*\*/g, "$1");
  const p = (x: string, margin = "0 0 16px") => `<p style="margin:${margin}">${x}</p>`;
  const parts = blocks(w.body);
  const link = w.link && tagged(w.link, campaign);
  const subject = plain(w.subject);
  const team = `${/^the /i.test(b.name) ? "" : "The "}${b.name} team`;
  const about = [b.about, w.why].filter(Boolean).join(" ");
  const out = "If you’d rather not hear from us, just reply “no thanks” and we won’t write again.";

  const head = logoSrc
    ? `<img src="${esc(logoSrc)}" alt="${esc(b.name)}" width="170" style="display:block;margin:0 0 24px;width:170px;height:auto;border:0">`
    : `<p style="margin:0 0 24px;font-size:22px;font-weight:bold;color:${b.color}">${esc(b.name)}</p>`;
  const body = parts
    .map((x) => (x.list ? `<ul style="margin:0 0 16px;padding:0 0 0 20px">${x.lines.map((l) => `<li style="margin:0 0 10px">${rich(l)}</li>`).join("")}</ul>` : p(x.lines.map(rich).join("<br>"))))
    .join("");
  const button = w.button && link
    ? `<p style="margin:8px 0 24px"><a href="${esc(link)}" style="display:inline-block;background:${b.color};color:${inkOn(b.color)};text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px">${esc(w.button)}</a></p>`
    : "";
  const html =
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head><body style="margin:0;background:#ffffff">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="left" style="padding:16px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td style="font:16px/1.5 Arial,Helvetica,sans-serif;color:#1b2140">` +
    head + body + button + p(`Thank you,<br>${esc(team)}`, "0 0 24px") +
    `<p style="margin:0;padding-top:16px;border-top:1px solid #dfe3f0;font-size:13px;line-height:1.5;color:#5a6180">This is an email from ${esc(b.name)} (<a href="${esc(tagged(b.site, campaign))}" style="color:#1b2140">${esc(host(b.site))}</a>). ${esc(about)} ${out}</p>` +
    `</td></tr></table></td></tr></table></body></html>`;

  const text = [
    ...parts.map((x) => x.lines.map((l) => (x.list ? `- ${plain(l)}` : plain(l))).join("\n")),
    ...(w.button && link ? [`${w.button}: ${link}`] : []),
    `Thank you,\n${team}`,
    `--\nThis is an email from ${b.name} (${b.site}). ${about} ${out}`,
  ].join("\n\n");
  return { subject, html, text };
}
