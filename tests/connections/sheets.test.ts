import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { test } from "node:test";
import { labelKind, looksSecret, OUTLINE_VERSION, outlineOf } from "../../src/lib/connections/outline";
import { parseCsv, readSheets, SheetError } from "../../src/lib/connections/sheet";
import { refreshOutlines, storeSheet } from "../../src/lib/connections/store";
import { seal, unseal } from "../../src/lib/connections/vault";
import { captureLogs, json, scriptedFetch } from "../careers/helpers";

process.env.CONNECTIONS_KEY_SECRET = "c".repeat(48);
process.env.PROGRESS_WRITE_KEY = "write-key";

/** A minimal zip, enough for the reader: sizes in the central directory, deflated entries. */
function zip(files: Record<string, string>): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const body = deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    parts.push(local, Buffer.from(name), body);
    central.push(entry, Buffer.from(name));
    at += 30 + name.length + body.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, dir, end]));
}

const book = (sheetXml: string) =>
  zip({
    "xl/workbook.xml": `<workbook><sheets><sheet name="Logins &amp; keys" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/sharedStrings.xml": `<sst><si><t>Application</t></si><si><r><t>Plat</t></r><r><t xml:space="preserve">form</t></r><rPh sb="0" eb="1"><t>x</t></rPh></si><si><t/></si></sst>`,
    "xl/worksheets/sheet1.xml": sheetXml,
  });

test("an Excel file is read: shared, rich, inline and numeric cells, gaps and entities", async () => {
  const bytes = book(`<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="inlineStr"><is><t>Password</t></is></c></row><row r="2"><c r="A2" t="str"><v>App &lt;1&gt;</v></c><c r="B2" s="3"/><c r="D2"><v>42</v></c></row></sheetData><hyperlinks><hyperlink ref="A2"/></hyperlinks></worksheet>`);
  assert.deepEqual(await readSheets(bytes, "x.xlsx"), [{ name: "Logins & keys", hyperlinks: 1, rows: [["Application", "Platform", "", "Password"], ["App <1>", "", "", "42"]] }]);
});

test("files that can't be read say why", async () => {
  await assert.rejects(readSheets(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), "x.xlsx"), /password-protected/);
  await assert.rejects(readSheets(new TextEncoder().encode("hello"), "x.pdf"), /Choose an Excel/);
  await assert.rejects(readSheets(new Uint8Array([0x50, 0x4b, 1, 2]), "x.xlsx"), SheetError);
  await assert.rejects(readSheets(new Uint8Array(2_000_001), "x.csv"), /2 MB/);
  const bomb = book("<worksheet>" + " ".repeat(41_000_000));
  assert.ok(bomb.length < 2_000_000);
  await assert.rejects(readSheets(bomb, "x.xlsx"), /too large once unpacked/);
});

test("CSV quotes, commas and line breaks", () => {
  assert.deepEqual(parseCsv('\uFEFFa,"b, ""c""\nd"\r\n1,2'), [["a", 'b, "c"\nd'], ["1", "2"]]);
});

const CSV = `Application,Platform,Link,User name,Password,Notes
App One,Host,https://host.example/team?token=abc123,me@example.invalid,Sup3rSecret!x,the pin is 4411
App Two,Mail,https://mail.example/login,me@example.invalid,hunter2,`;
const SECRETS = ["Sup3rSecret", "hunter2", "4411", "abc123"];

const mask = (rows: string[][], name = "Sheet 1") => outlineOf([{ name, rows, hyperlinks: 0 }]).sheets[0].rows;

test("a plain table: links, logins and notes stay, passwords show only their end", async () => {
  const rows = outlineOf(await readSheets(new TextEncoder().encode(CSV), "x.csv")).sheets[0].rows;
  assert.deepEqual(rows, [
    ["Application", "Platform", "Link", "User name", "Password", "Notes"],
    ["App One", "Host", "https://host.example/team?…", "me@example.invalid", "[hidden 1 …t!x]", "the pin is [hidden 2]"],
    ["App Two", "Mail", "https://mail.example/login", "me@example.invalid", "[hidden 3 …2]"],
  ]);
  for (const s of SECRETS) assert.ok(!JSON.stringify(rows).includes(s), s);
});

test("labels down the side, env names, and several values in one cell", () => {
  assert.deepEqual(
    mask([
      ["WonderHome"],
      ["Supabase", "Login URL", "https://supabase.com/dashboard/project/abcdefghijklmnopqrst"],
      ["", "Username", "someone"],
      ["", "Password", "google"],
      ["SUPABASE_SERVICE_ROLE_KEY", "plainword"],
      ["Email: me@example.invalid\nPassword: hunter two\nURL: https://a.example"],
    ]),
    [
      ["WonderHome"],
      ["Supabase", "Login URL", "https://supabase.com/dashboard/project/abcdefghijklmnopqrst"],
      ["", "Username", "someone"],
      ["", "Password", "[hidden 1 …e]"],
      ["SUPABASE_SERVICE_ROLE_KEY", "[hidden 2 …ord]"],
      ["Email: me@example.invalid\nPassword: [hidden 3 …two]\nURL: https://a.example"],
    ],
  );
});

test("a second table lower down uses its own headings", () => {
  const rows = mask([["Platform", "Password"], ["Google", "google"], [], ["Password", "Platform"], ["vercel", "Vercel"]]);
  assert.deepEqual(rows[1], ["Google", "[hidden 1 …e]"]);
  assert.deepEqual(rows[4], ["[hidden 2 …l]", "Vercel"]);
});

test("a label tells an ID from a credential", () => {
  for (const id of ["Client ID", "R2_ACCOUNT_ID", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_ID: x1", "Phone Number ID", "Supabase account", "User name", "GoDaddy customer number", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "VAPID_PUBLIC_KEY", "Region", "Login"])
    assert.equal(labelKind(id), "id", id);
  for (const secret of ["Password", "PWD", "DB password", "API_KEY", "apiSecret", "Client Secret", "Access token", "Vercel token for Claude", "VAPID_PRIVATE_KEY", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_X_SECRET", "DB URL", "Direct connection string", "Session pooler string", "Recovery codes", "Login password", "Value"])
    assert.equal(labelKind(secret), "secret", secret);
  for (const neither of ["Notes", "Platform", "Google sign-in"]) assert.equal(labelKind(neither), null, neither);
});

test("IDs, usernames and sentences are readable; anything shaped like a key isn't", () => {
  const id = "0123456789abcdef0123456789abcdef";
  const at = (label: string, v: string) => mask([["Key", "Value", "Notes"], [label, v]])[1][1];
  assert.equal(at("R2_ACCOUNT_ID", id), id);
  assert.equal(at("Client ID", "954078-os2d4j91k6kj.apps.googleusercontent.com"), "954078-os2d4j91k6kj.apps.googleusercontent.com");
  assert.equal(at("Something else", id), "[hidden 1 …def]", "no label to vouch for it");
  assert.equal(at("Account ID", "whsec_" + "a1b2c3d4e5f6a7b8"), "[hidden 1 …7b8]", "a key in the wrong place");
  assert.equal(at("CRON_SECRET", "not set"), "not set");
  assert.equal(at("CRON_SECRET", "Add it in the hosting settings and redeploy the site"), "Add it in the hosting settings and redeploy the site");
  assert.equal(at("CRON_SECRET", "correct horse battery staple again"), "[hidden 1 …ain]");
});

test("a password written near a login is hidden, not vouched for by it", () => {
  assert.deepEqual(mask([["Jobs", "Login", "someone/#987", "Zq7Kd0PnWc3Ab5Rt"], ["", "Login", "me@example.invalid/#987"], ["#987"]]), [
    ["Jobs", "Login", "someone/[hidden 1]", "[hidden 2 …5Rt]"],
    ["", "Login", "me@example.invalid/[hidden 1]"],
    ["[hidden 1]"],
  ]);
  assert.deepEqual(mask([["App", "Host", "Host token for MCP"], ["One", "someone/#987", "plainword"]])[1], ["One", "someone/[hidden 1]", "[hidden 2 …ord]"]);
  assert.equal(mask([["Topic", "Notes"], ["x", "PRs #30 to #35, and/or docs/setup"]])[1][1], "PRs #30 to #35, and/or docs/setup");
});

test("a row with a gap or a remark isn't mistaken for new headings", () => {
  const rows = mask([["Key", "Value", "Notes"], ["DB password", "", "Not in your notes"], ["Email account", "", "Notes"], ["Leaked-password protection", "Turn it on"]]);
  assert.equal(rows[3][0], "Leaked-password protection");
});

test("what can't be told apart is hidden", () => {
  assert.deepEqual(mask([["Google", "me@example.invalid", "google"]]), [["Google", "me@example.invalid", "[hidden 1 …e]"]], "no headings: the cell after a login");
  assert.deepEqual(mask([["Platform", "User name", "", "Notes"], ["Google", "someone", "bluehorse", "thing"]])[1], ["Google", "someone", "[hidden 1 …rse]", "thing"], "a column without a heading");
  assert.equal(mask([["Platform", "Notes"], ["Google", "the pin for the team is google. Ask first."]])[1][1], "the pin for the team is [hidden 1 …e] Ask first.");
  assert.equal(mask([["Platform", "Link"], ["Google", "https://u:pw@hooks.example/services/T0AB12/zzz?x=1"]])[1][1], "[hidden 1 …x=1]");
  assert.equal(mask([["Platform", "Link"], ["Google", "https://hooks.example/services/a1B2c3D4e5F6a7B8c9D0"]])[1][1], "https://hooks.example/services/…");
  assert.equal(mask([["Platform", "Login details"], ["Google", "me@example.invalid\ngoogle"]])[1][1], "me@example.invalid\n[hidden 1 …e]", "the line after a login");
  assert.equal(mask([["abcd efgh ijkl mnop"]])[0][0], "[hidden 1 …nop]", "an app password");
  for (const v of ["eyJhbGciOiJIUzI1NiJ9.e30.x", "postgres://u:p@h/db", "-----BEGIN X", "Welcome2024", "abc@123"]) assert.ok(looksSecret(v), v);
  for (const v of ["WonderHome", "registration-documents", "ap-south-1", "2026-12-24", "OAuth2", "me2024@example.invalid", "SUPABASE_URL"]) assert.ok(!looksSecret(v), v);
});

test("in a Key and Value table each name says whether its value is a credential, and a hidden value is hidden everywhere", () => {
  assert.deepEqual(
    mask([
      ["Key", "Value", "Notes"],
      ["NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co"],
      ["WHATSAPP_WEBHOOK_VERIFY_TOKEN", "vercel", "From WhatsApp, the token is vercel", "", "vercel"],
      ["Supabase account", "me@example.invalid"],
      ["ABCD_EFGH_IJKL"],
      ["tigerlion"],
      ["XYZ_KEY=hunter"],
    ]).slice(1),
    [
      ["NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co"],
      ["WHATSAPP_WEBHOOK_VERIFY_TOKEN", "[hidden 1 …l]", "From WhatsApp, the token is [hidden 1 …l]", "", "[hidden 1 …l]"],
      ["Supabase account", "me@example.invalid"],
      ["ABCD_EFGH_IJKL"],
      ["[hidden 2 …ion]"],
      ["XYZ_KEY: [hidden 3 …r]"],
    ],
  );
});

test("a sheet masked by older rules is masked again from its sealed file", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const row = { id, name: "x.csv", outline: { sheets: [] }, uploaded_at: "2026-12-24", uploaded_by: "a" };
  const { f, calls } = scriptedFetch([json(200, [row]), json(200, seal(`sheet:${id}`, Buffer.from(CSV))), json(200, null)]);
  const real = globalThis.fetch;
  globalThis.fetch = f;
  try {
    assert.deepEqual(await refreshOutlines(), { updated: 1, failed: 0 });
    const sent = calls[2].body!;
    assert.equal(JSON.parse(sent).p_outline.v, OUTLINE_VERSION);
    for (const s of SECRETS) assert.ok(!sent.includes(s), s);
  } finally {
    globalThis.fetch = real;
  }
});

test("a sealed value opens only for its own record and key", () => {
  const box = seal("sheet:1", Buffer.from("secret words"));
  assert.ok(!box.includes("secret"));
  assert.equal(unseal("sheet:1", box)?.toString(), "secret words");
  assert.equal(unseal("sheet:2", box), null);
  process.env.CONNECTIONS_KEY_SECRET = "d".repeat(48);
  assert.equal(unseal("sheet:1", box), null);
  process.env.CONNECTIONS_KEY_SECRET = "c".repeat(48);
});

test("storing sends the database only the sealed file and the outline, and logs nothing from it", async () => {
  const { f, calls } = scriptedFetch([json(200, null)]);
  const real = globalThis.fetch;
  globalThis.fetch = f;
  try {
    const { result, logs } = await captureLogs(() => storeSheet("x.csv", new TextEncoder().encode(CSV), "admin@example.invalid"));
    assert.deepEqual(result, { ok: true });
    const body = JSON.parse(calls[0].body!);
    for (const s of SECRETS) assert.ok(!calls[0].body!.includes(s) && !logs.includes(s), s);
    assert.equal(unseal(`sheet:${body.p_id}`, body.p_sealed)?.toString(), CSV);
    assert.equal(body.p_actor, "admin@example.invalid");
  } finally {
    globalThis.fetch = real;
  }
});

test("without its own key nothing is stored, even when the session secret exists", async () => {
  const key = process.env.CONNECTIONS_KEY_SECRET;
  delete process.env.CONNECTIONS_KEY_SECRET;
  process.env.DASHBOARD_SESSION_SECRET = "s".repeat(48);
  const r = await storeSheet("x.csv", new TextEncoder().encode(CSV), "a");
  assert.equal(r.ok === false && r.status, 503);
  process.env.CONNECTIONS_KEY_SECRET = key;
});
