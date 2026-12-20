/**
 * Bearer-token check for the moderation HTTP routes. Both sides are hashed with
 * SHA-256 and compared without short-circuiting, so a wrong token of any length
 * takes the same path and does not reveal the expected token's length.
 */
export type AdminAuthResult = 'ok' | 'unconfigured' | 'unauthorized';

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return new Uint8Array(digest);
}

export async function constantTimeTokenEqual(a: string, b: string): Promise<boolean> {
  const [left, right] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left[i] ^ right[i];
  return diff === 0;
}

export async function verifyAdminAuthorization(
  authorizationHeader: string | null | undefined,
  expectedToken: string | undefined,
): Promise<AdminAuthResult> {
  const expected = (expectedToken ?? '').trim();
  if (!expected) return 'unconfigured';
  if (typeof authorizationHeader !== 'string') return 'unauthorized';
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  if (!match) return 'unauthorized';
  const provided = match[1].trim();
  if (!provided) return 'unauthorized';
  return (await constantTimeTokenEqual(provided, expected)) ? 'ok' : 'unauthorized';
}
