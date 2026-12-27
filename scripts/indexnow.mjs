// Tells Bing, Yandex and the other IndexNow search engines about our public pages. Google doesn't take part:
// it reads the sitemap. Run once after new pages are live: npm run indexnow [-- /tools/some-page ...]
import { readdirSync, readFileSync } from "node:fs";

const site = "https://wonderapps.biz";
const file = readdirSync("public").find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
const key = readFileSync(`public/${file}`, "utf8").trim();
const paths = process.argv.slice(2);
const xml = paths.length ? "" : await (await fetch(`${site}/sitemap.xml`)).text();
const urlList = paths.length ? paths.map((p) => site + p) : [...xml.matchAll(/<loc>([^<]+)/g)].map((m) => m[1]);
if (!urlList.length) throw new Error("The sitemap lists no pages");
const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: new URL(site).host, key, keyLocation: `${site}/${file}`, urlList }),
});
console.log(`${urlList.length} pages: ${res.status} ${await res.text()}`);
if (!res.ok) process.exit(1);
