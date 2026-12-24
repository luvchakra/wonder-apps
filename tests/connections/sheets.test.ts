import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { test } from "node:test";
import { looksSecret, outlineOf } from "../../src/lib/connections/outline";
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
const SECRETS = ["Sup3rSecret", "hunter2", "4411", "abc123", "me@example.invalid"];

const mask = (rows: string[][], name = "Sheet 1") => outlineOf([{ name, rows, hyperlinks: 0 }]).sheets[0].rows;

test("a plain table: structure stays, logins and passwords become markers", async () => {
  const rows = outlineOf(await readSheets(new TextEncoder().encode(CSV), "x.csv")).sheets[0].rows;
  assert.deepEqual(rows, [
    ["Application", "Platform", "Link", "User name", "Password", "Notes"],
    ["App One", "Host", "https://host.example/team?…", "[email 1]", "[hidden 1]", "[hidden 2]"],
    ["App Two", "Mail", "https://mail.example/login", "[email 1]", "[hidden 3]"],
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
      ["", "Username", "[hidden 1]"],
      ["", "Password", "[hidden 2]"],
      ["SUPABASE_SERVICE_ROLE_KEY", "[hidden 3]"],
      ["Email: [email 1]\nPassword: [hidden 4]\nURL: https://a.example"],
    ],
  );
});

test("a second table lower down uses its own headings", () => {
  const rows = mask([["Platform", "Password"], ["Google", "google"], [], ["Password", "Platform"], ["vercel", "Vercel"]]);
  assert.deepEqual(rows[1], ["Google", "[hidden 1]"]);
  assert.deepEqual(rows[4], ["[hidden 2]", "Vercel"]);
});

test("what can't be told apart is hidden", () => {
  assert.deepEqual(mask([["Google", "me@example.invalid", "google"]]), [["Google", "[email 1]", "[hidden 1]"]], "no headings: the cell after a login");
  assert.deepEqual(mask([["Platform", "User name", "", "Notes"], ["Google", "someone", "vercel", "thing"]])[1], ["Google", "[hidden 1]", "[hidden 2]", "[hidden 3]"], "a column without a heading");
  assert.deepEqual(mask([["Platform", "Notes"], ["Google", "open the console and use bluehorse for the team"]])[1][1], "open the console and use … for the team");
  assert.deepEqual(mask([["Platform", "Notes"], ["Google", "the pin for the team is google"]])[1][1], "the pin for the team is …");
  assert.deepEqual(mask([["Platform", "Link"], ["Google", "https://u:pw@hooks.example/services/T0AB12/zzz?x=1"]])[1][1], "[hidden 1]");
  assert.deepEqual(mask([["Platform", "Link"], ["Google", "https://hooks.example/services/T0AB12"]])[1][1], "https://hooks.example/services/…");
  assert.deepEqual(mask([["Platform", "Login details"], ["Google", "me@example.invalid\ngoogle"]])[1][1], "[email 1]\n[hidden 1]", "the line after a login");
  for (const heading of ["Password", "Pass", "PWD", "API_KEY", "Client Secret", "Access Token", "Recovery codes", "Login password", "Value"])
    assert.equal(mask([["Platform", heading], ["Google", "https://google.com"]])[1][1], "[hidden 1]", heading);
  for (const v of ["eyJhbGciOiJIUzI1NiJ9.e30.x", "postgres://u:p@h/db", "-----BEGIN X", "Welcome2024", "abc@123", "4411"]) assert.ok(looksSecret(v), v);
});

test("in a Key and Value table the key column names things and says which values are credentials", () => {
  assert.deepEqual(
    mask([
      ["Key", "Value", "Notes"],
      ["NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co"],
      ["WHATSAPP_WEBHOOK_VERIFY_TOKEN", "vercel", "From WhatsApp, the token is vercel", "", "vercel"],
      ["Supabase account", "me@example.invalid"],
      ["ABCD_EFGH_IJKL"],
      ["tigerlion"],
      ["XYZ_KEY=hunter"],
      ["Something else", "google"],
    ]).slice(1),
    [
      ["NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co"],
      ["WHATSAPP_WEBHOOK_VERIFY_TOKEN", "[hidden 1]", "From WhatsApp, the token is …", "", "[hidden 1]"],
      ["Supabase account", "[email 1]"],
      ["[hidden 2]"],
      ["[hidden 3]"],
      ["[hidden 4]"],
      ["[hidden 5]", "[hidden 6]"],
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
    assert.equal(JSON.parse(sent).p_outline.v, 2);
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
