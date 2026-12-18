import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, count, eq, gt, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { hashWorkshopSessionToken } from '../lib/workshop-auth.ts';
import { db } from '../db/index.ts';
import { users, userSessions } from '../db/schema.ts';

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

function toSafeUserRecord(row: typeof users.$inferSelect): DbUserRecord {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    name: row.name,
    role: row.role,
    phone: row.phone,
    isActive: row.isActive,
  };
}

export async function syncFirebaseUser(decoded: DecodedIdToken): Promise<DbUserRecord> {
  const email = (decoded.email ?? '').trim();
  const displayName = decoded.name || (email ? email.split('@')[0] : 'Teknisi');

  const existingByUid = await db
    .select()
    .from(users)
    .where(eq(users.uid, decoded.uid))
    .limit(1);

  if (existingByUid.length > 0) {
    const updated = await db
      .update(users)
      .set({
        email: email || existingByUid[0].email,
        name: existingByUid[0].name || displayName,
      })
      .where(eq(users.uid, decoded.uid))
      .returning();
    return toSafeUserRecord(updated[0]);
  }

  if (email) {
    const existingByEmail = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = lower(${email})`)
      .limit(1);

    if (existingByEmail.length > 0) {
      const linked = await db
        .update(users)
        .set({
          uid: decoded.uid,
          email,
          name: existingByEmail[0].name || displayName,
        })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      return toSafeUserRecord(linked[0]);
    }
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

  return toSafeUserRecord(inserted[0]);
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

  if (token.startsWith('ws_')) {
    try {
      const tokenHash = hashWorkshopSessionToken(token);
      const rows = await db
        .select({
          user: users,
        })
        .from(userSessions)
        .innerJoin(users, eq(userSessions.userId, users.id))
        .where(and(eq(userSessions.tokenHash, tokenHash), gt(userSessions.expiresAt, new Date())))
        .limit(1);

      if (rows.length === 0) {
        res.status(401).json({ error: 'Sesi login workshop tidak valid atau kedaluwarsa.' });
        return;
      }

      const dbUser = toSafeUserRecord(rows[0].user);
      if (!dbUser.isActive) {
        res.status(403).json({ error: 'Akun Anda dinonaktifkan oleh Administrator.' });
        return;
      }

      req.dbUser = dbUser;
      next();
      return;
    } catch (error) {
      console.error('Error verifying workshop session token:', error);
      res.status(401).json({ error: 'Gagal memverifikasi sesi workshop.' });
      return;
    }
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
