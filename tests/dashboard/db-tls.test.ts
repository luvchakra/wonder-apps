import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TLSSocket } from "node:tls";
import { test } from "node:test";
import { dbTls, HOST_CA } from "../../src/lib/dashboard/db-tls";

test("the trusted certificate is the databases' host's own root, and is good for a while yet", () => {
  const c = new X509Certificate(HOST_CA);
  assert.match(c.subject, /Supabase Root 2021 CA/);
  assert.ok(c.verify(c.publicKey));
  assert.ok(Date.parse(c.validTo) > Date.now() + 90 * 86_400_000, "replace HOST_CA: it ends within 90 days");
});

test("nothing in a connection string can turn the check off", () => {
  for (const q of ["", "?sslmode=no-verify", "?sslmode=disable&application_name=x", "?ssl=0", "?uselibpqcompat=true&sslmode=require"]) {
    const t = dbTls(`postgres://u.ref:p%40w@db.example.com:6543/postgres${q}`);
    assert.deepEqual(t.ssl, { ca: HOST_CA, rejectUnauthorized: true });
    assert.doesNotMatch(t.url, /ssl|libpq/);
    assert.match(t.url, /^postgres:\/\/u\.ref:p%40w@db\.example\.com:6543\/postgres/);
  }
  assert.ok(dbTls("postgres://u:127.0.0.1@db.example.com/x").ssl);
  assert.equal(dbTls("postgres://postgres@127.0.0.1:5432/postgres").ssl, undefined);
});

test("a server that can't prove who it is gets no sign-in and no query", { timeout: 30_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "db-tls-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=127.0.0.2", "-addext", "subjectAltName=IP:127.0.0.2", "-keyout", join(dir, "k"), "-out", join(dir, "c")], { stdio: "ignore" });
  const [key, cert] = ["k", "c"].map((f) => readFileSync(join(dir, f), "utf8"));
  let said = 0;
  const sockets: Socket[] = [];
  const server = createServer((s) => {
    sockets.push(s);
    s.on("error", () => {});
    // The client asks for encryption first; what it says after that is what must not be said.
    s.once("data", () => {
      s.write("S");
      const t = new TLSSocket(s, { isServer: true, key, cert });
      t.on("error", () => {});
      t.on("data", () => { said++; t.destroy(); });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.2", r));
  const url = `postgres://u:p@127.0.0.2:${(server.address() as AddressInfo).port}/x`;
  const { readTotals } = await import("../../src/lib/dashboard/db");
  process.env.STRANGER_DATABASE_URL = `${url}?sslmode=no-verify`;
  assert.match(String(await readTotals({ slug: "stranger", envVar: "STRANGER_DATABASE_URL" }, "SELECT 1")), /self-signed certificate/);
  assert.equal(said, 0);
  // The same server is spoken to once its certificate is the trusted one.
  process.env.KNOWN_DATABASE_URL = url;
  process.env.KNOWN_DATABASE_CA = cert;
  await readTotals({ slug: "known", envVar: "KNOWN_DATABASE_URL" }, "SELECT 1");
  assert.ok(said > 0);
  for (const s of sockets) s.destroy();
  server.close();
});
