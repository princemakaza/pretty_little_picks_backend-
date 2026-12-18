import { createHash } from "node:crypto";

/**
 * Encodes like PHP's urlencode, which PayFast uses: spaces become "+", and
 * !'()*~ are encoded too (encodeURIComponent leaves them, e.g. in "O'Brien").
 */
export function pfEncode(value: string): string {
  return encodeURIComponent(value.trim())
    .replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, "+");
}

/** For the payment form: fields in PayFast's documented order, blank ones left out */
export function paymentSignature(fields: Record<string, string>, passphrase: string): string {
  const pairs = Object.entries(fields).filter(([, value]) => value.trim() !== "");
  return md5(withPassphrase(paramString(pairs), passphrase));
}

/**
 * For a payment notification: every field in the order PayFast sent it, blank
 * ones included, up to the signature. This is also the body for PayFast's check.
 */
export function notificationParamString(pairs: [string, string][]): string {
  const end = pairs.findIndex(([key]) => key === "signature");
  return paramString(end === -1 ? pairs : pairs.slice(0, end));
}

export function notificationSignature(params: string, passphrase: string): string {
  return md5(withPassphrase(params, passphrase));
}

function paramString(pairs: [string, string][]): string {
  return pairs.map(([key, value]) => `${key}=${pfEncode(value)}`).join("&");
}

function withPassphrase(params: string, passphrase: string): string {
  return passphrase ? `${params}&passphrase=${pfEncode(passphrase)}` : params;
}

function md5(text: string): string {
  return createHash("md5").update(text).digest("hex");
}
