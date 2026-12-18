import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { count, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export interface DbUserRecord {
  id: number;
  uid: string;
  email: string;
  name: string;
  role: string;
  phone: string | null;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUserRecord;
}

export async function syncFirebaseUser(decoded: DecodedIdToken): Promise<DbUserRecord> {
  const email = decoded.email ?? '';
  const displayName = decoded.name || (email ? email.split('@')[0] : 'Teknisi');

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.uid, decoded.uid))
    .limit(1);

  if (existing.length > 0) {
    const updated = await db
      .update(users)
      .set({
        email: email || existing[0].email,
        name: existing[0].name || displayName,
      })
      .where(eq(users.uid, decoded.uid))
      .returning();
    return updated[0];
  }

  // First user or designated workspace owner automatically receives Admin role
  const totalRes = await db.select({ total: count() }).from(users);
  const totalUsers = Number(totalRes[0]?.total ?? 0);
  const defaultRole =
    totalUsers === 0 || email.toLowerCase() === 'csjkt7fastprint@gmail.com'
      ? 'Admin'
      : 'Teknisi';

  const inserted = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email,
      name: displayName,
      role: defaultRole,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email },
    })
    .returning();

  return inserted[0];
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autentikasi diperlukan. Silakan login terlebih dahulu.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token autentikasi kosong.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const dbUser = await syncFirebaseUser(decoded);
    if (!dbUser.isActive) {
      res.status(403).json({ error: 'Akun Anda dinonaktifkan oleh Administrator.' });
      return;
    }
    req.user = decoded;
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Sesi login tidak valid atau kedaluwarsa.' });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.dbUser || req.dbUser.role !== 'Admin') {
    res.status(403).json({ error: 'Akses ditolak. Diperlukan hak akses Admin.' });
    return;
  }
  next();
};
