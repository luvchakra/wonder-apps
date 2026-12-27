import { UserError } from "./ui";

export type QrKind = "link" | "text" | "wifi" | "upi" | "whatsapp" | "contact" | "email";
type Values = Record<string, string>;

const need = (value: string | undefined, message: string) => {
  const text = (value ?? "").trim();
  if (!text) throw new UserError(message);
  return text;
};
const query = (pairs: [string, string | undefined][]) =>
  pairs
    .filter(([, v]) => v?.trim())
    .map(([k, v]) => `${k}=${encodeURIComponent(v!.trim())}`)
    .join("&");
/** Marks that end a field in WiFi and contact codes. */
const escaped = (text: string) => text.replace(/([\\;,:"])/g, "\\$1");
const card = (text: string) => text.replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, "\\n");

function phone(value: string | undefined) {
  const digits = need(value, "Type the phone number with its country code, such as +91 98765 43210.").replace(/[^\d+]/g, "").replace(/^00/, "+").replace(/^\+/, "");
  // An Indian mobile number on its own: WhatsApp would take its first digits for a country code.
  if (/^[6-9]\d{9}$/.test(digits) && !/^\s*(\+|00)/.test(value ?? "")) throw new UserError("Start the number with + and the country code, such as +91 98765 43210.");
  if (!/^\d{8,15}$/.test(digits)) throw new UserError("Type the full phone number with its country code, such as +91 98765 43210.");
  return digits;
}

/** What a phone reads from the code. Everything is in the code itself, so nothing can stop it later. */
export function qrText(kind: QrKind, v: Values): string {
  switch (kind) {
    case "link": {
      const typed = need(v.link, "Type or paste a web address.");
      const link = /^[a-z][a-z\d+.-]*:/i.test(typed) && !/^[^/]+:\d+(\/|$)/.test(typed) ? typed : `https://${typed}`;
      if (/^(javascript|data|vbscript|file|blob):/i.test(link)) throw new UserError("Phones won’t open that kind of link from a code. Use a web address, such as wonderapps.biz");
      if (/\s/.test(link) || (/^https?:/i.test(link) && !/^https?:\/\/[^/]+\.[^/.]{2,}/i.test(link))) throw new UserError("That doesn’t look like a web address. An example: wonderapps.biz");
      return link;
    }
    case "text":
      return need(v.text, "Type the words you want in the code.");
    case "wifi": {
      const name = escaped(need(v.network, "Type the WiFi name exactly as phones show it."));
      const password = v.password ?? "";
      return password ? `WIFI:T:WPA;S:${name};P:${escaped(password)};;` : `WIFI:T:nopass;S:${name};;`;
    }
    case "upi": {
      const id = need(v.upi, "Type your UPI ID, such as name@bank.");
      if (!/^[\w.-]{2,}@[a-z][a-z\d.-]+$/i.test(id)) throw new UserError("A UPI ID looks like name@bank. Copy it from your payment app.");
      const amount = (v.amount ?? "").trim().replace(/,/g, "");
      if (amount && !(/^\d+(\.\d{1,2})?$/.test(amount) && Number(amount) > 0)) throw new UserError("Type the amount as a number, such as 250, or leave it empty.");
      // The @ stays as it is: some payment apps don't read it encoded.
      return `upi://pay?pa=${id}&${query([["pn", v.payee?.trim() || id.split("@")[0]], ["am", amount], ["cu", "INR"], ["tn", v.note]])}`;
    }
    case "whatsapp": {
      const words = query([["text", v.message]]);
      return `https://wa.me/${phone(v.number)}${words ? `?${words}` : ""}`;
    }
    case "contact": {
      const name = need(v.name, "Type the name for the contact.");
      const line = (key: string, value: string | undefined) => (value?.trim() ? `${key}:${card(value.trim())}\n` : "");
      return `BEGIN:VCARD\nVERSION:3.0\nN:;${card(name)};;;\nFN:${card(name)}\n${line("ORG", v.company)}${line("TEL;TYPE=CELL", v.mobile)}${line("EMAIL", v.mail)}${line("URL", v.site)}END:VCARD`;
    }
    case "email": {
      const to = need(v.to, "Type the email address.");
      if (!/^\S+@\S+\.\S+$/.test(to)) throw new UserError("That doesn’t look like an email address.");
      const rest = query([["subject", v.subject]]);
      return `mailto:${to}${rest ? `?${rest}` : ""}`;
    }
  }
}

/** Contrast between two colours, 1 to 21, as defined for the web. */
export function contrast(a: string, b: string) {
  const light = (hex: string) => {
    const [r, g, blue] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
  };
  const [x, y] = [light(a), light(b)];
  return { ratio: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05), darkOnLight: x < y };
}
