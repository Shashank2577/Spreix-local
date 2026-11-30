/** PKCE (RFC 7636) and `state` helpers. Uses only WebCrypto, available in every shell we ship. */

const b64url = (bytes: Uint8Array): string => {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export const randomBase64Url = (byteLength: number, random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string =>
  b64url(random(byteLength));

/** code_challenge = BASE64URL(SHA-256(code_verifier)) */
export async function s256Challenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(digest));
}

/** 48 random bytes -> a 64-character verifier (RFC 7636 allows 43-128). */
export const newCodeVerifier = () => randomBase64Url(48);
export const newState = () => randomBase64Url(16);

/** Compares two strings in time that does not depend on where they first differ. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
