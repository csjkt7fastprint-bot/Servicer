import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'crypto';

export function hashWorkshopPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyWorkshopPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = scryptSync(password, salt, 64);
    if (expectedBuf.length !== actualBuf.length) return false;
    return timingSafeEqual(expectedBuf, actualBuf);
  } catch {
    return false;
  }
}

export function hasConfiguredAdminPasscode(): boolean {
  return Boolean(process.env['ADMIN_ACCESS_PASSCODE']?.trim());
}

export function verifyConfiguredAdminPasscode(candidate: string): boolean {
  const configured = process.env['ADMIN_ACCESS_PASSCODE']?.trim();
  if (!configured || !candidate) return false;
  const expectedDigest = createHash('sha256').update(configured).digest();
  const actualDigest = createHash('sha256').update(candidate).digest();
  return timingSafeEqual(expectedDigest, actualDigest);
}

export function generateWorkshopSessionToken(): string {
  return `ws_${randomBytes(32).toString('hex')}`;
}

export function hashWorkshopSessionToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}
