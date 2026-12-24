import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * The one place Connections secrets are locked and unlocked. Callers hold an opaque string and
 * never learn how it is kept, so an outside vault can replace this later without touching them.
 *
 * Today: AES-256-GCM with a key derived from CONNECTIONS_KEY_SECRET, which lives only in the
 * hosting settings, never in the database. There is deliberately no fallback to another secret:
 * rotating the dashboard's session secret must not make every stored password unreadable.
 * `ref` names what the value belongs to and is part of the seal, so a stored value moved to
 * another record doesn't open.
 */
function vaultKey(): Buffer | null {
  const secret = process.env.CONNECTIONS_KEY_SECRET ?? "";
  if (secret.length < 32) return null;
  return Buffer.from(hkdfSync("sha256", secret, "wonderapps", "connections:v1", 32));
}

export const vaultReady = () => vaultKey() !== null;

export function seal(ref: string, plain: Uint8Array): string {
  const key = vaultKey();
  if (!key) throw new Error("CONNECTIONS_KEY_SECRET is missing or shorter than 32 characters.");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(ref));
  const body = Buffer.concat([c.update(plain), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

/** Null when it can't be opened: wrong key, wrong record, or changed since it was sealed. */
export function unseal(ref: string, sealed: string): Buffer | null {
  const key = vaultKey();
  const [v, iv, tag, body] = sealed.split(".");
  if (!key || v !== "v1" || !iv || !tag || body === undefined) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"), { authTagLength: 16 });
    d.setAAD(Buffer.from(ref));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]);
  } catch {
    return null;
  }
}
