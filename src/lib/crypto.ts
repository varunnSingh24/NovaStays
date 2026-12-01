import "server-only";
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "./env";

/**
 * AES-256-GCM for the few fields that must be readable later but never stored
 * in the clear (passport and visa numbers for Form C). Output: "v1.<iv>.<tag>.<ciphertext>", base64url.
 */
export function encryptPII(plain: string, key = Buffer.from(env("pii").PII_ENCRYPTION_KEY, "base64")): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function decryptPII(sealed: string, key = Buffer.from(env("pii").PII_ENCRYPTION_KEY, "base64")): string {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || data === undefined) throw new Error("Not an encrypted value");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}

/** "value.signature" with HMAC-SHA256. */
export function sign(value: string, secret: string) {
  return `${value}.${createHmac("sha256", secret).update(value).digest("base64url")}`;
}

/** The signed value, or null if the signature doesn't match. */
export function unsign(signed: string | undefined, secret: string): string | null {
  if (!signed) return null;
  const i = signed.lastIndexOf(".");
  if (i <= 0) return null;
  const value = signed.slice(0, i);
  const expected = Buffer.from(sign(value, secret).slice(i + 1));
  const given = Buffer.from(signed.slice(i + 1));
  return expected.length === given.length && timingSafeEqual(expected, given) ? value : null;
}
