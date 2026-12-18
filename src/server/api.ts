import { randomBytes, randomUUID } from 'crypto';
import { Router } from 'express';
import { and, count, desc, eq, gte, ilike, inArray, isNotNull, lte, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  customers,
  devices,
  serviceActions,
  serviceDiagnostics,
  serviceOrders,
  servicePhotos,
  serviceSpareparts,
  serviceStatusHistory,
  spareparts,
  sparepartStockAudits,
  users,
  userSessions,
} from '../db/schema.ts';
import { requireAdmin, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  analyzeServicePhoto,
  assistTechnicalDiagnosis,
  translateWithGeminiHttp,
} from '../lib/gemini-server.ts';
import { resolvedFirebaseProjectId } from '../lib/firebase-admin.ts';
import {
  generateWorkshopSessionToken,
  hasConfiguredAdminPasscode,
  hashWorkshopPassword,
  hashWorkshopSessionToken,
  verifyConfiguredAdminPasscode,
  verifyWorkshopPassword,
} from '../lib/workshop-auth.ts';
import {
  CUSTOMER_FEEDBACK_OPTIONS,
  DEVICE_TYPES,
  PHOTO_STAGES,
  SERVICE_STATUSES,
  SPAREPART_CONDITIONS,
} from '../lib/types.ts';

export const apiRouter = Router();
export const publicFeedbackRouter = Router();
export const publicAuthRouter = Router();

// Apply Firebase Auth to all API routes
apiRouter.use(requireAuth);

const MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function isValidStatus(value: string): boolean {
  return (SERVICE_STATUSES as readonly string[]).includes(value);
}

// ============================================================
// USER & AUTH PROFILE ROUTES
// ============================================================
apiRouter.get('/me', async (req: AuthRequest, res) => {
  res.json({ user: req.dbUser });
});

apiRouter.get('/users', async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        name: users.name,
        role: users.role,
        phone: users.phone,
        isActive: users.isActive,
        hasPassword: sql<boolean>`${users.passwordHash} IS NOT NULL`,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));
    res.json({ users: rows });
  } catch (error) {
    console.error('Failed to list users:', error);
    res.status(500).json({ error: 'Gagal memuat daftar pengguna.' });
  }
});

apiRouter.post('/users', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { email, name, role, phone, password } = req.body as {
      email?: string;
      name?: string;
      role?: string;
      phone?: string;
      password?: string;
    };

    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanRole = role === 'Admin' ? 'Admin' : 'Teknisi';
    const cleanPassword = typeof password === 'string' ? password : '';

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Format email pengguna tidak valid.' });
      return;
    }
    if (!cleanName) {
      res.status(400).json({ error: 'Nama pengguna wajib diisi.' });
      return;
    }
    if (cleanPassword.length < 8) {
      res.status(400).json({ error: 'Password minimal 8 karakter.' });
      return;
    }

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = lower(${cleanEmail})`)
      .limit(1);

    if (existing.length > 0) {
      res.status(409).json({ error: 'Email tersebut sudah terdaftar di workshop.' });
      return;
    }

    const inserted = await db
      .insert(users)
      .values({
        uid: `workshop:${randomUUID()}`,
        email: cleanEmail,
        name: cleanName,
        role: cleanRole,
        phone: typeof phone === 'string' ? phone.trim() || null : null,
        passwordHash: hashWorkshopPassword(cleanPassword),
        isActive: true,
      })
      .returning({
        id: users.id,
        uid: users.uid,
        email: users.email,
        name: users.name,
        role: users.role,
        phone: users.phone,
        isActive: users.isActive,
        createdAt: users.createdAt,
      });

    res.status(201).json({
      user: { ...inserted[0], hasPassword: true },
    });
  } catch (error) {
    console.error('Failed to create staff user:', error);
    res.status(500).json({ error: 'Gagal menambahkan akun workshop.' });
  }
});

apiRouter.patch('/users/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }

    const { role, name, phone, isActive, password } = req.body as {
      role?: string;
      name?: string;
      phone?: string;
      isActive?: boolean;
      password?: string;
    };

    if (role !== undefined && role !== 'Admin' && role !== 'Teknisi') {
      res.status(400).json({ error: 'Role harus Admin atau Teknisi.' });
      return;
    }

    if (typeof password === 'string' && password.length > 0 && password.length < 8) {
      res.status(400).json({ error: 'Password baru minimal 8 karakter.' });
      return;
    }

    if (req.dbUser?.id === userId && isActive === false) {
      res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
      return;
    }

    const updates: Partial<typeof users.$inferInsert> = {};
    if (role !== undefined) updates.role = role;
    if (typeof name === 'string' && name.trim()) updates.name = name.trim();
    if (typeof phone === 'string') updates.phone = phone.trim() || null;
    if (typeof isActive === 'boolean') updates.isActive = isActive;
    if (typeof password === 'string' && password.length >= 8) {
      updates.passwordHash = hashWorkshopPassword(password);
    }

    const updated = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        uid: users.uid,
        email: users.email,
        name: users.name,
        role: users.role,
        phone: users.phone,
        isActive: users.isActive,
        createdAt: users.createdAt,
      });

    if (updated.length === 0) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    res.json({ user: updated[0] });
  } catch (error) {
    console.error('Failed to update user:', error);
    res.status(500).json({ error: 'Gagal memperbarui data pengguna.' });
  }
});

// ============================================================
// DASHBOARD ANALYTICS (REAL POSTGRESQL DATA ONLY)
// ============================================================
apiRouter.get('/dashboard', async (req: AuthRequest, res) => {
  try {
    const yearParam = typeof req.query.year === 'string' ? req.query.year.trim() : '';
    const monthParam = typeof req.query.month === 'string' ? req.query.month.trim() : '';

    const allOrders = await db
      .select({
        id: serviceOrders.id,
        serviceNumber: serviceOrders.serviceNumber,
        receivedDate: serviceOrders.receivedDate,
        completedDate: serviceOrders.completedDate,
        status: serviceOrders.status,
        priority: serviceOrders.priority,
        complaint: serviceOrders.complaint,
        followupSentAt: serviceOrders.followupSentAt,
        followupBy: serviceOrders.followupBy,
        feedbackToken: serviceOrders.feedbackToken,
        customerFeedback: serviceOrders.customerFeedback,
        customerFeedbackNotes: serviceOrders.customerFeedbackNotes,
        customerFeedbackAt: serviceOrders.customerFeedbackAt,
        customerId: customers.id,
        customerName: customers.name,
        customerPhone: customers.phone,
        deviceId: devices.id,
        deviceType: devices.deviceType,
        brand: devices.brand,
        model: devices.model,
        serialNumber: devices.serialNumber,
        assignedTechnicianName: users.name,
      })
      .from(serviceOrders)
      .innerJoin(customers, eq(serviceOrders.customerId, customers.id))
      .innerJoin(devices, eq(serviceOrders.deviceId, devices.id))
      .leftJoin(users, eq(serviceOrders.assignedTechnicianId, users.id))
      .orderBy(desc(serviceOrders.receivedDate), desc(serviceOrders.id));

    const availableYears = Array.from(
      new Set(
        allOrders
          .map((o) => o.receivedDate.slice(0, 4))
          .filter((y) => /^\d{4}$/.test(y)),
      ),
    ).sort((a, b) => b.localeCompare(a));

    const currentYear = String(new Date().getFullYear());
    if (!availableYears.includes(currentYear)) {
      availableYears.unshift(currentYear);
    }

    const filtered = allOrders.filter((o) => {
      if (yearParam && yearParam !== 'all' && !o.receivedDate.startsWith(yearParam)) {
        return false;
      }
      if (monthParam && monthParam !== 'all') {
        const padded = monthParam.padStart(2, '0');
        if (o.receivedDate.slice(5, 7) !== padded) return false;
      }
      return true;
    });

    const stats = {
      totalMasuk: filtered.length,
      baru: filtered.filter(
        (o) => o.status === 'Baru Masuk' || o.status === 'Menunggu Pemeriksaan',
      ).length,
      sedangDikerjakan: filtered.filter(
        (o) =>
          o.status === 'Proses Diagnosis' ||
          o.status === 'Menunggu Persetujuan' ||
          o.status === 'Proses Perbaikan' ||
          o.status === 'Quality Control',
      ).length,
      menungguSparepart: filtered.filter((o) => o.status === 'Menunggu Sparepart').length,
      selesai: filtered.filter((o) => o.status === 'Selesai').length,
      sudahDiambil: filtered.filter((o) => o.status === 'Sudah Diambil').length,
    };

    const feedbackStats = {
      puas: filtered.filter((o) => o.customerFeedback === 'Puas').length,
      biasa: filtered.filter((o) => o.customerFeedback === 'Biasa').length,
      buruk: filtered.filter((o) => o.customerFeedback === 'Buruk').length,
      sudahFollowup: filtered.filter((o) => o.followupSentAt !== null).length,
      belumDirespon: filtered.filter(
        (o) =>
          (o.status === 'Selesai' || o.status === 'Sudah Diambil') &&
          !o.customerFeedback,
      ).length,
    };

    // Monthly chart for selected year (or current year if 'all')
    const chartYear = yearParam && yearParam !== 'all' ? yearParam : currentYear;
    const monthlyCounts = Array.from({ length: 12 }, (_, idx) => ({
      month: MONTHS_ID[idx],
      monthNum: String(idx + 1).padStart(2, '0'),
      jumlah: 0,
      selesai: 0,
    }));

    for (const o of allOrders) {
      if (o.receivedDate.startsWith(chartYear)) {
        const mIdx = Number(o.receivedDate.slice(5, 7)) - 1;
        if (mIdx >= 0 && mIdx < 12) {
          monthlyCounts[mIdx].jumlah += 1;
          if (o.status === 'Selesai' || o.status === 'Sudah Diambil') {
            monthlyCounts[mIdx].selesai += 1;
          }
        }
      }
    }

    // Yearly chart
    const yearMap: Record<string, number> = {};
    for (const o of allOrders) {
      const y = o.receivedDate.slice(0, 4);
      yearMap[y] = (yearMap[y] || 0) + 1;
    }
    const yearlyChart = Object.entries(yearMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([year, jumlah]) => ({ year, jumlah }));

    // Brand chart (filtered)
    const brandMap: Record<string, number> = {};
    for (const o of filtered) {
      const b = o.brand.trim() || 'Lainnya';
      brandMap[b] = (brandMap[b] || 0) + 1;
    }
    const brandChart = Object.entries(brandMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([brand, jumlah]) => ({ brand, jumlah }));

    // Device type chart (filtered)
    const typeMap: Record<string, number> = { Printer: 0, 'Mesin Stempel': 0 };
    for (const o of filtered) {
      typeMap[o.deviceType] = (typeMap[o.deviceType] || 0) + 1;
    }
    const deviceTypeChart = Object.entries(typeMap).map(([name, value]) => ({
      name,
      value,
    }));

    const recentServices = filtered.slice(0, 8);
    const unfinishedJobs = filtered
      .filter(
        (o) =>
          o.status !== 'Selesai' &&
          o.status !== 'Sudah Diambil' &&
          o.status !== 'Tidak Dapat Diperbaiki',
      )
      .slice(0, 10);

    const followupQueue = filtered
      .filter(
        (o) =>
          o.status === 'Selesai' ||
          o.status === 'Sudah Diambil' ||
          o.followupSentAt !== null ||
          o.customerFeedback !== null,
      )
      .slice(0, 8);

    // Customer map pins
    const mappedCustomers = await db
      .select({
        id: customers.id,
        customerCode: customers.customerCode,
        name: customers.name,
        phone: customers.phone,
        address: customers.address,
        lat: customers.lat,
        lng: customers.lng,
      })
      .from(customers);

    const customerPins = mappedCustomers
      .filter((c) => c.lat !== null && c.lng !== null)
      .map((c) => ({
        ...c,
        activeServices: allOrders.filter(
          (o) =>
            o.customerId === c.id &&
            o.status !== 'Selesai' &&
            o.status !== 'Sudah Diambil' &&
            o.status !== 'Tidak Dapat Diperbaiki',
        ).length,
      }));

    res.json({
      stats,
      feedbackStats,
      availableYears,
      chartYear,
      monthlyChart: monthlyCounts,
      yearlyChart,
      brandChart,
      deviceTypeChart,
      recentServices,
      unfinishedJobs,
      followupQueue,
      exportRows: filtered,
      customerPins,
    });
  } catch (error) {
    console.error('Dashboard fetch error:', error);
    res.status(500).json({ error: 'Gagal memuat statistik dashboard.' });
  }
});

// ============================================================
// CUSTOMERS CRUD & DETAILS
// ============================================================
apiRouter.get('/customers', async (req: AuthRequest, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const rows = await db
      .select()
      .from(customers)
      .where(
        q
          ? or(
              ilike(customers.name, `%${q}%`),
              ilike(customers.phone, `%${q}%`),
              ilike(customers.customerCode, `%${q}%`),
              ilike(customers.email, `%${q}%`),
              ilike(customers.address, `%${q}%`),
            )
          : undefined,
      )
      .orderBy(desc(customers.id));

    const deviceCounts = await db
      .select({ customerId: devices.customerId, total: count() })
      .from(devices)
      .groupBy(devices.customerId);

    const serviceCounts = await db
      .select({ customerId: serviceOrders.customerId, total: count() })
      .from(serviceOrders)
      .groupBy(serviceOrders.customerId);

    const devMap: Record<number, number> = {};
    for (const d of deviceCounts) devMap[d.customerId] = Number(d.total);
    const srvMap: Record<number, number> = {};
    for (const s of serviceCounts) srvMap[s.customerId] = Number(s.total);

    const enriched = rows.map((c) => ({
      ...c,
      deviceCount: devMap[c.id] || 0,
      serviceCount: srvMap[c.id] || 0,
    }));

    res.json({ customers: enriched });
  } catch (error) {
    console.error('Failed to list customers:', error);
    res.status(500).json({ error: 'Gagal memuat data customer.' });
  }
});

apiRouter.get('/customers/:id', async (req: AuthRequest, res) => {
  try {
    const customerId = Number(req.params.id);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      res.status(400).json({ error: 'ID customer tidak valid.' });
      return;
    }

    const found = await db
      .select()
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);
    if (found.length === 0) {
      res.status(404).json({ error: 'Customer tidak ditemukan.' });
      return;
    }

    const customerDevices = await db
      .select()
      .from(devices)
      .where(eq(devices.customerId, customerId))
      .orderBy(desc(devices.id));

    const history = await db
      .select({
        id: serviceOrders.id,
        serviceNumber: serviceOrders.serviceNumber,
        receivedDate: serviceOrders.receivedDate,
        completedDate: serviceOrders.completedDate,
        status: serviceOrders.status,
        complaint: serviceOrders.complaint,
        deviceType: devices.deviceType,
        brand: devices.brand,
        model: devices.model,
        serialNumber: devices.serialNumber,
      })
      .from(serviceOrders)
      .innerJoin(devices, eq(serviceOrders.deviceId, devices.id))
      .where(eq(serviceOrders.customerId, customerId))
      .orderBy(desc(serviceOrders.receivedDate), desc(serviceOrders.id));

    res.json({
      customer: found[0],
      devices: customerDevices,
      serviceHistory: history,
    });
  } catch (error) {
    console.error('Failed to load customer detail:', error);
    res.status(500).json({ error: 'Gagal memuat detail customer.' });
  }
});

apiRouter.post('/customers', async (req: AuthRequest, res) => {
  try {
    const { name, phone, email, address, lat, lng, notes } = req.body as {
      name?: string;
      phone?: string;
      email?: string;
      address?: string;
      lat?: number | null;
      lng?: number | null;
      notes?: string;
    };

    if (!name || !name.trim() || !phone || !phone.trim()) {
      res.status(400).json({ error: 'Nama customer dan nomor telepon wajib diisi.' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const latest = await tx
        .select({ id: customers.id })
        .from(customers)
        .orderBy(desc(customers.id))
        .limit(1);
      const nextNum = (latest[0]?.id || 0) + 1;
      const customerCode = `CUST-${String(nextNum).padStart(4, '0')}`;

      const rows = await tx
        .insert(customers)
        .values({
          customerCode,
          name: name.trim(),
          phone: phone.trim(),
          email: email?.trim() || null,
          address: address?.trim() || null,
          lat: typeof lat === 'number' ? lat : null,
          lng: typeof lng === 'number' ? lng : null,
          notes: notes?.trim() || null,
        })
        .returning();
      return rows[0];
    });

    res.status(201).json({ customer: created });
  } catch (error) {
    console.error('Create customer failed:', error);
    res.status(500).json({ error: 'Gagal menambahkan customer baru.' });
  }
});

apiRouter.put('/customers/:id', async (req: AuthRequest, res) => {
  try {
    const customerId = Number(req.params.id);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      res.status(400).json({ error: 'ID customer tidak valid.' });
      return;
    }

    const { name, phone, email, address, lat, lng, notes } = req.body as {
      name?: string;
      phone?: string;
      email?: string;
      address?: string;
      lat?: number | null;
      lng?: number | null;
      notes?: string;
    };

    if (!name || !name.trim() || !phone || !phone.trim()) {
      res.status(400).json({ error: 'Nama customer dan nomor telepon wajib diisi.' });
      return;
    }

    const updated = await db
      .update(customers)
      .set({
        name: name.trim(),
        phone: phone.trim(),
        email: email?.trim() || null,
        address: address?.trim() || null,
        lat: typeof lat === 'number' ? lat : undefined,
        lng: typeof lng === 'number' ? lng : undefined,
        notes: notes?.trim() || null,
        updatedAt: new Date(),
      })
      .where(eq(customers.id, customerId))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Customer tidak ditemukan.' });
      return;
    }

    res.json({ customer: updated[0] });
  } catch (error) {
    console.error('Update customer failed:', error);
    res.status(500).json({ error: 'Gagal memperbarui data customer.' });
  }
});

apiRouter.delete('/customers/:id', async (req: AuthRequest, res) => {
  try {
    const customerId = Number(req.params.id);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      res.status(400).json({ error: 'ID customer tidak valid.' });
      return;
    }

    const linkedServices = await db
      .select({ total: count() })
      .from(serviceOrders)
      .where(eq(serviceOrders.customerId, customerId));
    const linkedDevices = await db
      .select({ total: count() })
      .from(devices)
      .where(eq(devices.customerId, customerId));

    if (Number(linkedServices[0]?.total || 0) > 0 || Number(linkedDevices[0]?.total || 0) > 0) {
      res.status(409).json({
        error:
          'Customer tidak dapat dihapus karena masih memiliki data unit atau riwayat service.',
      });
      return;
    }

    const deleted = await db
      .delete(customers)
      .where(eq(customers.id, customerId))
      .returning();

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Customer tidak ditemukan.' });
      return;
    }

    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete customer failed:', error);
    res.status(500).json({ error: 'Gagal menghapus customer.' });
  }
});

// ============================================================
// DEVICES & SERIAL NUMBER LOOKUP
// ============================================================
apiRouter.get('/devices/lookup', async (req: AuthRequest, res) => {
  try {
    const serial = typeof req.query.serial === 'string' ? req.query.serial.trim() : '';
    if (!serial) {
      res.json({ found: false });
      return;
    }

    const matchedDevices = await db
      .select()
      .from(devices)
      .where(sql`LOWER(TRIM(${devices.serialNumber})) = LOWER(${serial})`)
      .limit(1);

    if (matchedDevices.length === 0) {
      res.json({ found: false });
      return;
    }

    const device = matchedDevices[0];
    const ownerRes = await db
      .select()
      .from(customers)
      .where(eq(customers.id, device.customerId))
      .limit(1);

    const history = await db
      .select({
        id: serviceOrders.id,
        serviceNumber: serviceOrders.serviceNumber,
        receivedDate: serviceOrders.receivedDate,
        completedDate: serviceOrders.completedDate,
        status: serviceOrders.status,
        complaint: serviceOrders.complaint,
        diagnosisResult: serviceDiagnostics.diagnosisResult,
        rootCause: serviceDiagnostics.rootCause,
        repairAction: serviceDiagnostics.repairAction,
      })
      .from(serviceOrders)
      .leftJoin(serviceDiagnostics, eq(serviceOrders.id, serviceDiagnostics.serviceOrderId))
      .where(eq(serviceOrders.deviceId, device.id))
      .orderBy(desc(serviceOrders.receivedDate), desc(serviceOrders.id));

    const orderIds = history.map((h) => h.id);
    let replacedSpareparts: Array<{
      serviceNumber: string;
      sparepartName: string;
      partCode: string;
      quantity: number;
      condition: string;
      createdAt: Date;
    }> = [];

    if (orderIds.length > 0) {
      const spRows = await db
        .select({
          serviceOrderId: serviceSpareparts.serviceOrderId,
          sparepartName: spareparts.name,
          partCode: spareparts.partCode,
          quantity: serviceSpareparts.quantity,
          condition: serviceSpareparts.condition,
          createdAt: serviceSpareparts.createdAt,
        })
        .from(serviceSpareparts)
        .innerJoin(spareparts, eq(serviceSpareparts.sparepartId, spareparts.id))
        .where(
          and(
            inArray(serviceSpareparts.serviceOrderId, orderIds),
            eq(serviceSpareparts.isReversed, false),
          ),
        )
        .orderBy(desc(serviceSpareparts.createdAt));

      const orderNumById: Record<number, string> = {};
      for (const h of history) orderNumById[h.id] = h.serviceNumber;

      replacedSpareparts = spRows.map((sp) => ({
        serviceNumber: orderNumById[sp.serviceOrderId] || '-',
        sparepartName: sp.sparepartName,
        partCode: sp.partCode,
        quantity: sp.quantity,
        condition: sp.condition,
        createdAt: sp.createdAt,
      }));
    }

    res.json({
      found: true,
      device,
      customer: ownerRes[0] || null,
      serviceHistory: history,
      replacedSpareparts,
    });
  } catch (error) {
    console.error('Device lookup failed:', error);
    res.status(500).json({ error: 'Gagal mencari serial number unit.' });
  }
});

apiRouter.get('/devices', async (req: AuthRequest, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const deviceType =
      typeof req.query.deviceType === 'string' ? req.query.deviceType.trim() : '';

    const rows = await db
      .select({
        id: devices.id,
        deviceCode: devices.deviceCode,
        customerId: devices.customerId,
        deviceType: devices.deviceType,
        brand: devices.brand,
        model: devices.model,
        serialNumber: devices.serialNumber,
        firstEntryDate: devices.firstEntryDate,
        notes: devices.notes,
        createdAt: devices.createdAt,
        customerName: customers.name,
        customerPhone: customers.phone,
      })
      .from(devices)
      .innerJoin(customers, eq(devices.customerId, customers.id))
      .where(
        and(
          q
            ? or(
                ilike(devices.serialNumber, `%${q}%`),
                ilike(devices.brand, `%${q}%`),
                ilike(devices.model, `%${q}%`),
                ilike(devices.deviceCode, `%${q}%`),
                ilike(customers.name, `%${q}%`),
              )
            : undefined,
          deviceType && deviceType !== 'all' ? eq(devices.deviceType, deviceType) : undefined,
        ),
      )
      .orderBy(desc(devices.id));

    const svcCounts = await db
      .select({ deviceId: serviceOrders.deviceId, total: count() })
      .from(serviceOrders)
      .groupBy(serviceOrders.deviceId);
    const countMap: Record<number, number> = {};
    for (const sc of svcCounts) countMap[sc.deviceId] = Number(sc.total);

    res.json({
      devices: rows.map((d) => ({ ...d, serviceCount: countMap[d.id] || 0 })),
    });
  } catch (error) {
    console.error('List devices failed:', error);
    res.status(500).json({ error: 'Gagal memuat database unit.' });
  }
});

apiRouter.post('/devices', async (req: AuthRequest, res) => {
  try {
    const { customerId, deviceType, brand, model, serialNumber, firstEntryDate, notes } =
      req.body as {
        customerId?: number;
        deviceType?: string;
        brand?: string;
        model?: string;
        serialNumber?: string | null;
        firstEntryDate?: string;
        notes?: string;
      };

    if (!customerId || !deviceType || !brand?.trim() || !model?.trim()) {
      res.status(400).json({ error: 'Customer, jenis perangkat, merek, dan model wajib diisi.' });
      return;
    }

    if (!(DEVICE_TYPES as readonly string[]).includes(deviceType)) {
      res.status(400).json({ error: 'Jenis perangkat harus Printer atau Mesin Stempel.' });
      return;
    }

    const cleanSerial = serialNumber?.trim() || null;

    if (cleanSerial) {
      const dup = await db
        .select({ id: devices.id })
        .from(devices)
        .where(sql`LOWER(TRIM(${devices.serialNumber})) = LOWER(${cleanSerial})`)
        .limit(1);
      if (dup.length > 0) {
        res.status(409).json({
          error: `Serial number "${cleanSerial}" sudah terdaftar pada unit lain.`,
        });
        return;
      }
    }

    const created = await db.transaction(async (tx) => {
      const latest = await tx
        .select({ id: devices.id })
        .from(devices)
        .orderBy(desc(devices.id))
        .limit(1);
      const deviceCode = `UNIT-${String((latest[0]?.id || 0) + 1).padStart(4, '0')}`;

      const rows = await tx
        .insert(devices)
        .values({
          deviceCode,
          customerId: Number(customerId),
          deviceType,
          brand: brand.trim(),
          model: model.trim(),
          serialNumber: cleanSerial,
          firstEntryDate: firstEntryDate || new Date().toISOString().slice(0, 10),
          notes: notes?.trim() || null,
        })
        .returning();
      return rows[0];
    });

    res.status(201).json({ device: created });
  } catch (error) {
    console.error('Create device failed:', error);
    res.status(500).json({ error: 'Gagal menyimpan unit baru.' });
  }
});

// ============================================================
// SERVICE ORDERS, INTAKE, TRACKING, DIAGNOSIS, PHOTOS
// ============================================================
apiRouter.get('/services/next-number', async (req: AuthRequest, res) => {
  try {
    const year =
      typeof req.query.year === 'string' && /^\d{4}$/.test(req.query.year)
        ? req.query.year
        : String(new Date().getFullYear());
    const prefix = `SRV-${year}-`;
    const latest = await db
      .select({ serviceNumber: serviceOrders.serviceNumber })
      .from(serviceOrders)
      .where(ilike(serviceOrders.serviceNumber, `${prefix}%`))
      .orderBy(desc(serviceOrders.serviceNumber))
      .limit(1);

    let seq = 1;
    if (latest.length > 0) {
      const tail = latest[0].serviceNumber.split('-')[2];
      const parsed = Number(tail);
      if (!Number.isNaN(parsed)) seq = parsed + 1;
    }

    res.json({ nextServiceNumber: `${prefix}${String(seq).padStart(4, '0')}` });
  } catch (error) {
    console.error('Failed to preview next service number:', error);
    res.status(500).json({ error: 'Gagal membuat pratinjau nomor service.' });
  }
});

apiRouter.get('/services', async (req: AuthRequest, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const deviceType =
      typeof req.query.deviceType === 'string' ? req.query.deviceType.trim() : '';
    const brand = typeof req.query.brand === 'string' ? req.query.brand.trim() : '';
    const year = typeof req.query.year === 'string' ? req.query.year.trim() : '';
    const month = typeof req.query.month === 'string' ? req.query.month.trim() : '';
    const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
    const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(5, Number(req.query.limit) || 15));

    const conditions = [];
    if (q) {
      conditions.push(
        or(
          ilike(serviceOrders.serviceNumber, `%${q}%`),
          ilike(customers.name, `%${q}%`),
          ilike(customers.phone, `%${q}%`),
          ilike(devices.serialNumber, `%${q}%`),
          ilike(devices.brand, `%${q}%`),
          ilike(devices.model, `%${q}%`),
          ilike(serviceOrders.complaint, `%${q}%`),
        ),
      );
    }
    if (status && status !== 'all') {
      conditions.push(eq(serviceOrders.status, status));
    }
    if (deviceType && deviceType !== 'all') {
      conditions.push(eq(devices.deviceType, deviceType));
    }
    if (brand && brand !== 'all') {
      conditions.push(ilike(devices.brand, brand));
    }
    if (year && year !== 'all') {
      conditions.push(ilike(serviceOrders.receivedDate, `${year}-%`));
    }
    if (month && month !== 'all') {
      const m = month.padStart(2, '0');
      conditions.push(ilike(serviceOrders.receivedDate, `%-${m}-%`));
    }
    if (dateFrom) {
      conditions.push(gte(serviceOrders.receivedDate, dateFrom));
    }
    if (dateTo) {
      conditions.push(lte(serviceOrders.receivedDate, dateTo));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await db
      .select({
        id: serviceOrders.id,
        serviceNumber: serviceOrders.serviceNumber,
        receivedDate: serviceOrders.receivedDate,
        completedDate: serviceOrders.completedDate,
        customerId: customers.id,
        customerName: customers.name,
        customerPhone: customers.phone,
        customerEmail: customers.email,
        customerAddress: customers.address,
        customerLat: customers.lat,
        customerLng: customers.lng,
        deviceId: devices.id,
        deviceCode: devices.deviceCode,
        deviceType: devices.deviceType,
        brand: devices.brand,
        model: devices.model,
        serialNumber: devices.serialNumber,
        assignedTechnicianId: serviceOrders.assignedTechnicianId,
        assignedTechnicianName: users.name,
        accessories: serviceOrders.accessories,
        physicalCondition: serviceOrders.physicalCondition,
        complaint: serviceOrders.complaint,
        intakeNotes: serviceOrders.intakeNotes,
        status: serviceOrders.status,
        priority: serviceOrders.priority,
        followupSentAt: serviceOrders.followupSentAt,
        followupBy: serviceOrders.followupBy,
        feedbackToken: serviceOrders.feedbackToken,
        customerFeedback: serviceOrders.customerFeedback,
        customerFeedbackNotes: serviceOrders.customerFeedbackNotes,
        customerFeedbackAt: serviceOrders.customerFeedbackAt,
        createdAt: serviceOrders.createdAt,
        updatedAt: serviceOrders.updatedAt,
      })
      .from(serviceOrders)
      .innerJoin(customers, eq(serviceOrders.customerId, customers.id))
      .innerJoin(devices, eq(serviceOrders.deviceId, devices.id))
      .leftJoin(users, eq(serviceOrders.assignedTechnicianId, users.id))
      .where(whereClause)
      .orderBy(desc(serviceOrders.receivedDate), desc(serviceOrders.id));

    const total = rows.length;
    const offset = (page - 1) * limit;
    const paginated = rows.slice(offset, offset + limit);

    res.json({
      services: paginated,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    console.error('List services failed:', error);
    res.status(500).json({ error: 'Gagal memuat daftar riwayat service.' });
  }
});

apiRouter.post('/services', async (req: AuthRequest, res) => {
  try {
    const body = req.body as {
      receivedDate?: string;
      customerId?: number;
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string;
      customerAddress?: string;
      customerLat?: number | null;
      customerLng?: number | null;
      deviceId?: number;
      deviceType?: string;
      brand?: string;
      model?: string;
      serialNumber?: string | null;
      accessories?: string;
      physicalCondition?: string;
      complaint?: string;
      intakeNotes?: string;
      priority?: string;
      assignedTechnicianId?: number | null;
      intakePhoto?: {
        dataUrl: string;
        mimeType: string;
        caption?: string;
        aiAnalysis?: string;
      } | null;
    };

    const receivedDate = body.receivedDate?.trim() || new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedDate)) {
      res.status(400).json({ error: 'Format tanggal penerimaan tidak valid (YYYY-MM-DD).' });
      return;
    }

    const complaintText = body.complaint?.trim() || '';
    if (!complaintText) {
      res.status(400).json({ error: 'Keluhan customer wajib diisi.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      // 1. Resolve or create customer
      let resolvedCustomerId = body.customerId ? Number(body.customerId) : 0;
      if (!resolvedCustomerId) {
        if (!body.customerName?.trim() || !body.customerPhone?.trim()) {
          throw new Error('VALIDATION:Nama dan nomor telepon customer wajib diisi.');
        }
        const latestCust = await tx
          .select({ id: customers.id })
          .from(customers)
          .orderBy(desc(customers.id))
          .limit(1);
        const customerCode = `CUST-${String((latestCust[0]?.id || 0) + 1).padStart(4, '0')}`;
        const insertedCust = await tx
          .insert(customers)
          .values({
            customerCode,
            name: body.customerName.trim(),
            phone: body.customerPhone.trim(),
            email: body.customerEmail?.trim() || null,
            address: body.customerAddress?.trim() || null,
            lat: typeof body.customerLat === 'number' ? body.customerLat : null,
            lng: typeof body.customerLng === 'number' ? body.customerLng : null,
          })
          .returning();
        resolvedCustomerId = insertedCust[0].id;
      }

      // 2. Resolve or create device
      let resolvedDeviceId = body.deviceId ? Number(body.deviceId) : 0;
      if (!resolvedDeviceId) {
        if (
          !body.deviceType ||
          !(DEVICE_TYPES as readonly string[]).includes(body.deviceType) ||
          !body.brand?.trim() ||
          !body.model?.trim()
        ) {
          throw new Error('VALIDATION:Jenis perangkat, merek, dan model unit wajib diisi.');
        }

        const cleanSerial = body.serialNumber?.trim() || null;
        if (cleanSerial) {
          const existingSn = await tx
            .select({ id: devices.id })
            .from(devices)
            .where(sql`LOWER(TRIM(${devices.serialNumber})) = LOWER(${cleanSerial})`)
            .limit(1);
          if (existingSn.length > 0) {
            // Link to existing unit so past history is preserved
            resolvedDeviceId = existingSn[0].id;
          }
        }

        if (!resolvedDeviceId) {
          const latestDev = await tx
            .select({ id: devices.id })
            .from(devices)
            .orderBy(desc(devices.id))
            .limit(1);
          const deviceCode = `UNIT-${String((latestDev[0]?.id || 0) + 1).padStart(4, '0')}`;
          const insertedDev = await tx
            .insert(devices)
            .values({
              deviceCode,
              customerId: resolvedCustomerId,
              deviceType: body.deviceType,
              brand: body.brand.trim(),
              model: body.model.trim(),
              serialNumber: cleanSerial,
              firstEntryDate: receivedDate,
            })
            .returning();
          resolvedDeviceId = insertedDev[0].id;
        }
      }

      // 3. Generate unique SRV-YYYY-NNNN service number
      const year = receivedDate.slice(0, 4);
      const prefix = `SRV-${year}-`;
      const latestOrders = await tx
        .select({ serviceNumber: serviceOrders.serviceNumber })
        .from(serviceOrders)
        .where(ilike(serviceOrders.serviceNumber, `${prefix}%`))
        .orderBy(desc(serviceOrders.serviceNumber))
        .limit(1);

      let nextSeq = 1;
      if (latestOrders.length > 0) {
        const lastTail = latestOrders[0].serviceNumber.split('-')[2];
        const parsed = Number(lastTail);
        if (!Number.isNaN(parsed)) nextSeq = parsed + 1;
      }
      const serviceNumber = `${prefix}${String(nextSeq).padStart(4, '0')}`;

      // 4. Insert service order
      const insertedOrder = await tx
        .insert(serviceOrders)
        .values({
          serviceNumber,
          receivedDate,
          customerId: resolvedCustomerId,
          deviceId: resolvedDeviceId,
          assignedTechnicianId: body.assignedTechnicianId
            ? Number(body.assignedTechnicianId)
            : req.dbUser?.id || null,
          accessories: body.accessories?.trim() || null,
          physicalCondition: body.physicalCondition?.trim() || null,
          complaint: complaintText,
          intakeNotes: body.intakeNotes?.trim() || null,
          status: 'Baru Masuk',
          priority: body.priority || 'Normal',
          feedbackToken: randomBytes(12).toString('hex'),
          createdByUid: req.dbUser?.uid || null,
        })
        .returning();

      const order = insertedOrder[0];

      // 5. Initial diagnostics row
      await tx.insert(serviceDiagnostics).values({
        serviceOrderId: order.id,
        updatedByUid: req.dbUser?.uid || null,
      });

      // 6. Initial status history row
      await tx.insert(serviceStatusHistory).values({
        serviceOrderId: order.id,
        previousStatus: null,
        newStatus: 'Baru Masuk',
        technicianName: req.dbUser?.name || 'Admin Workshop',
        technicianUid: req.dbUser?.uid || null,
        activityNotes: 'Unit diterima di meja penerimaan service.',
      });

      // 7. Optional intake photo
      if (body.intakePhoto?.dataUrl && body.intakePhoto?.mimeType) {
        await tx.insert(servicePhotos).values({
          serviceOrderId: order.id,
          stage: 'Penerimaan',
          caption: body.intakePhoto.caption || 'Foto kondisi unit saat penerimaan',
          mimeType: body.intakePhoto.mimeType,
          dataUrl: body.intakePhoto.dataUrl,
          aiAnalysis: body.intakePhoto.aiAnalysis || null,
          uploadedBy: req.dbUser?.name || 'Teknisi',
        });
      }

      return order;
    });

    res.status(201).json({ serviceOrder: result });
  } catch (error) {
    console.error('Create service order failed:', error);
    if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
      res.status(400).json({ error: error.message.replace('VALIDATION:', '') });
      return;
    }
    res.status(500).json({ error: 'Gagal mencatat penerimaan service baru.' });
  }
});

apiRouter.get('/services/:id', async (req: AuthRequest, res) => {
  try {
    const idParam = req.params.id;
    const isNumeric = /^\d+$/.test(idParam);

    const orderRows = await db
      .select()
      .from(serviceOrders)
      .where(
        isNumeric
          ? eq(serviceOrders.id, Number(idParam))
          : eq(serviceOrders.serviceNumber, idParam),
      )
      .limit(1);

    if (orderRows.length === 0) {
      res.status(404).json({ error: 'Data service tidak ditemukan.' });
      return;
    }

    let order = orderRows[0];
    if (!order.feedbackToken) {
      const token = randomBytes(12).toString('hex');
      const patched = await db
        .update(serviceOrders)
        .set({ feedbackToken: token })
        .where(eq(serviceOrders.id, order.id))
        .returning();
      if (patched[0]) order = patched[0];
    }

    const [customerRows, deviceRows, diagRows, historyRows, actionRows, partRows, photoRows, techRows] =
      await Promise.all([
        db.select().from(customers).where(eq(customers.id, order.customerId)).limit(1),
        db.select().from(devices).where(eq(devices.id, order.deviceId)).limit(1),
        db
          .select()
          .from(serviceDiagnostics)
          .where(eq(serviceDiagnostics.serviceOrderId, order.id))
          .limit(1),
        db
          .select()
          .from(serviceStatusHistory)
          .where(eq(serviceStatusHistory.serviceOrderId, order.id))
          .orderBy(serviceStatusHistory.changedAt, serviceStatusHistory.id),
        db
          .select()
          .from(serviceActions)
          .where(eq(serviceActions.serviceOrderId, order.id))
          .orderBy(desc(serviceActions.performedAt)),
        db
          .select({
            id: serviceSpareparts.id,
            serviceOrderId: serviceSpareparts.serviceOrderId,
            sparepartId: serviceSpareparts.sparepartId,
            partCode: spareparts.partCode,
            sparepartName: spareparts.name,
            category: spareparts.category,
            price: spareparts.price,
            stockEnabled: spareparts.stockEnabled,
            quantity: serviceSpareparts.quantity,
            condition: serviceSpareparts.condition,
            stockDeducted: serviceSpareparts.stockDeducted,
            isReversed: serviceSpareparts.isReversed,
            notes: serviceSpareparts.notes,
            recordedBy: serviceSpareparts.recordedBy,
            createdAt: serviceSpareparts.createdAt,
          })
          .from(serviceSpareparts)
          .innerJoin(spareparts, eq(serviceSpareparts.sparepartId, spareparts.id))
          .where(eq(serviceSpareparts.serviceOrderId, order.id))
          .orderBy(desc(serviceSpareparts.createdAt)),
        db
          .select()
          .from(servicePhotos)
          .where(eq(servicePhotos.serviceOrderId, order.id))
          .orderBy(desc(servicePhotos.createdAt)),
        order.assignedTechnicianId
          ? db
              .select({ id: users.id, name: users.name, email: users.email })
              .from(users)
              .where(eq(users.id, order.assignedTechnicianId))
              .limit(1)
          : Promise.resolve([]),
      ]);

    res.json({
      order: {
        ...order,
        assignedTechnicianName: techRows[0]?.name || null,
      },
      customer: customerRows[0] || null,
      device: deviceRows[0] || null,
      diagnostics: diagRows[0] || null,
      statusHistory: historyRows,
      actions: actionRows,
      sparepartsUsed: partRows,
      photos: photoRows,
    });
  } catch (error) {
    console.error('Get service detail failed:', error);
    res.status(500).json({ error: 'Gagal memuat detail nomor service.' });
  }
});

apiRouter.patch('/services/:id/status', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      res.status(400).json({ error: 'ID service tidak valid.' });
      return;
    }

    const { newStatus, activityNotes, assignedTechnicianId } = req.body as {
      newStatus?: string;
      activityNotes?: string;
      assignedTechnicianId?: number | null;
    };

    if (!newStatus || !isValidStatus(newStatus)) {
      res.status(400).json({ error: 'Status service tidak valid.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(serviceOrders)
        .where(eq(serviceOrders.id, orderId))
        .limit(1);

      if (existing.length === 0) {
        return null;
      }

      const prevStatus = existing[0].status;
      const completedDate =
        newStatus === 'Selesai' || newStatus === 'Sudah Diambil'
          ? existing[0].completedDate || new Date().toISOString().slice(0, 10)
          : existing[0].completedDate;

      const updated = await tx
        .update(serviceOrders)
        .set({
          status: newStatus,
          completedDate,
          assignedTechnicianId:
            assignedTechnicianId !== undefined
              ? assignedTechnicianId
              : existing[0].assignedTechnicianId,
          updatedAt: new Date(),
        })
        .where(eq(serviceOrders.id, orderId))
        .returning();

      const historyEntry = await tx
        .insert(serviceStatusHistory)
        .values({
          serviceOrderId: orderId,
          previousStatus: prevStatus,
          newStatus,
          technicianName: req.dbUser?.name || 'Teknisi',
          technicianUid: req.dbUser?.uid || null,
          activityNotes:
            activityNotes?.trim() ||
            `Perubahan status dari ${prevStatus} menjadi ${newStatus}.`,
        })
        .returning();

      return { order: updated[0], historyEntry: historyEntry[0] };
    });

    if (!result) {
      res.status(404).json({ error: 'Service order tidak ditemukan.' });
      return;
    }

    res.json(result);
  } catch (error) {
    console.error('Update status failed:', error);
    res.status(500).json({ error: 'Gagal memperbarui status service.' });
  }
});

apiRouter.put('/services/:id/diagnostics', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      res.status(400).json({ error: 'ID service tidak valid.' });
      return;
    }

    const body = req.body as {
      complaint?: string;
      initialInspection?: string;
      diagnosisResult?: string;
      rootCause?: string;
      repairAction?: string;
      inspectedComponents?: string;
      replacedComponentsSummary?: string;
      technicianNotes?: string;
      testResult?: string;
      sectionLabel?: string;
    };

    const updated = await db.transaction(async (tx) => {
      const orderCheck = await tx
        .select({ id: serviceOrders.id })
        .from(serviceOrders)
        .where(eq(serviceOrders.id, orderId))
        .limit(1);
      if (orderCheck.length === 0) return null;

      if (typeof body.complaint === 'string' && body.complaint.trim()) {
        await tx
          .update(serviceOrders)
          .set({ complaint: body.complaint.trim(), updatedAt: new Date() })
          .where(eq(serviceOrders.id, orderId));
      }

      const diagValues = {
        serviceOrderId: orderId,
        initialInspection: body.initialInspection ?? null,
        diagnosisResult: body.diagnosisResult ?? null,
        rootCause: body.rootCause ?? null,
        repairAction: body.repairAction ?? null,
        inspectedComponents: body.inspectedComponents ?? null,
        replacedComponentsSummary: body.replacedComponentsSummary ?? null,
        technicianNotes: body.technicianNotes ?? null,
        testResult: body.testResult ?? null,
        updatedByUid: req.dbUser?.uid || null,
        updatedAt: new Date(),
      };

      const diagRows = await tx
        .insert(serviceDiagnostics)
        .values(diagValues)
        .onConflictDoUpdate({
          target: serviceDiagnostics.serviceOrderId,
          set: diagValues,
        })
        .returning();

      await tx.insert(serviceActions).values({
        serviceOrderId: orderId,
        actionType: body.sectionLabel || 'Pembaruan Diagnosis & Perbaikan',
        description: `Teknisi memperbarui catatan ${body.sectionLabel || 'diagnosis & perbaikan'}.`,
        technicianName: req.dbUser?.name || 'Teknisi',
      });

      return diagRows[0];
    });

    if (!updated) {
      res.status(404).json({ error: 'Service order tidak ditemukan.' });
      return;
    }

    res.json({ diagnostics: updated });
  } catch (error) {
    console.error('Save diagnostics failed:', error);
    res.status(500).json({ error: 'Gagal menyimpan data diagnosis dan perbaikan.' });
  }
});

apiRouter.post('/services/:id/photos', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      res.status(400).json({ error: 'ID service tidak valid.' });
      return;
    }

    const { stage, caption, mimeType, dataUrl, driveFileId, driveWebLink, aiAnalysis } =
      req.body as {
        stage?: string;
        caption?: string;
        mimeType?: string;
        dataUrl?: string;
        driveFileId?: string;
        driveWebLink?: string;
        aiAnalysis?: string;
      };

    if (!stage || !(PHOTO_STAGES as readonly string[]).includes(stage)) {
      res.status(400).json({ error: 'Tahap foto tidak valid.' });
      return;
    }
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'File foto harus berupa gambar yang valid.' });
      return;
    }
    if (dataUrl.length > 6_000_000) {
      res.status(400).json({ error: 'Ukuran foto maksimal ~4MB.' });
      return;
    }

    const inserted = await db
      .insert(servicePhotos)
      .values({
        serviceOrderId: orderId,
        stage,
        caption: caption?.trim() || null,
        mimeType: mimeType || 'image/jpeg',
        dataUrl,
        driveFileId: driveFileId || null,
        driveWebLink: driveWebLink || null,
        aiAnalysis: aiAnalysis || null,
        uploadedBy: req.dbUser?.name || 'Teknisi',
      })
      .returning();

    res.status(201).json({ photo: inserted[0] });
  } catch (error) {
    console.error('Upload service photo failed:', error);
    res.status(500).json({ error: 'Gagal menyimpan foto dokumentasi.' });
  }
});

apiRouter.patch('/services/:id/photos/:photoId/drive', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    const photoId = Number(req.params.photoId);
    const { driveFileId, driveWebLink } = req.body as {
      driveFileId?: string;
      driveWebLink?: string;
    };

    const updated = await db
      .update(servicePhotos)
      .set({
        driveFileId: driveFileId || null,
        driveWebLink: driveWebLink || null,
      })
      .where(
        and(eq(servicePhotos.id, photoId), eq(servicePhotos.serviceOrderId, orderId)),
      )
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Foto tidak ditemukan.' });
      return;
    }
    res.json({ photo: updated[0] });
  } catch (error) {
    console.error('Update photo drive link failed:', error);
    res.status(500).json({ error: 'Gagal menyimpan tautan Google Drive.' });
  }
});

apiRouter.delete('/services/:id/photos/:photoId', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    const photoId = Number(req.params.photoId);
    const deleted = await db
      .delete(servicePhotos)
      .where(
        and(eq(servicePhotos.id, photoId), eq(servicePhotos.serviceOrderId, orderId)),
      )
      .returning();

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Foto tidak ditemukan.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete photo failed:', error);
    res.status(500).json({ error: 'Gagal menghapus foto.' });
  }
});

// ============================================================
// SPAREPARTS & STOCK AUDIT
// ============================================================
apiRouter.get('/spareparts', async (req: AuthRequest, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const rows = await db
      .select()
      .from(spareparts)
      .where(
        q
          ? or(
              ilike(spareparts.name, `%${q}%`),
              ilike(spareparts.partCode, `%${q}%`),
              ilike(spareparts.category, `%${q}%`),
              ilike(spareparts.brand, `%${q}%`),
              ilike(spareparts.compatibility, `%${q}%`),
            )
          : undefined,
      )
      .orderBy(spareparts.name);

    res.json({ spareparts: rows });
  } catch (error) {
    console.error('List spareparts failed:', error);
    res.status(500).json({ error: 'Gagal memuat database sparepart.' });
  }
});

apiRouter.get('/spareparts/audits', async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: sparepartStockAudits.id,
        sparepartId: sparepartStockAudits.sparepartId,
        partCode: spareparts.partCode,
        sparepartName: spareparts.name,
        serviceOrderId: sparepartStockAudits.serviceOrderId,
        delta: sparepartStockAudits.delta,
        previousQty: sparepartStockAudits.previousQty,
        newQty: sparepartStockAudits.newQty,
        reason: sparepartStockAudits.reason,
        actorName: sparepartStockAudits.actorName,
        createdAt: sparepartStockAudits.createdAt,
      })
      .from(sparepartStockAudits)
      .innerJoin(spareparts, eq(sparepartStockAudits.sparepartId, spareparts.id))
      .orderBy(desc(sparepartStockAudits.createdAt))
      .limit(100);

    res.json({ audits: rows });
  } catch (error) {
    console.error('List stock audits failed:', error);
    res.status(500).json({ error: 'Gagal memuat riwayat audit stok.' });
  }
});

apiRouter.post('/spareparts', async (req: AuthRequest, res) => {
  try {
    const {
      partCode,
      name,
      category,
      brand,
      compatibility,
      stockEnabled,
      stockQty,
      price,
      notes,
    } = req.body as {
      partCode?: string;
      name?: string;
      category?: string;
      brand?: string;
      compatibility?: string;
      stockEnabled?: boolean;
      stockQty?: number;
      price?: number;
      notes?: string;
    };

    if (!name?.trim() || !category?.trim()) {
      res.status(400).json({ error: 'Nama sparepart dan kategori wajib diisi.' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      let resolvedCode = partCode?.trim() || '';
      if (!resolvedCode) {
        const latest = await tx
          .select({ id: spareparts.id })
          .from(spareparts)
          .orderBy(desc(spareparts.id))
          .limit(1);
        resolvedCode = `PRT-${String((latest[0]?.id || 0) + 1).padStart(4, '0')}`;
      }

      const qty = Math.max(0, Number(stockQty) || 0);
      const inserted = await tx
        .insert(spareparts)
        .values({
          partCode: resolvedCode,
          name: name.trim(),
          category: category.trim(),
          brand: brand?.trim() || null,
          compatibility: compatibility?.trim() || null,
          stockEnabled: stockEnabled !== false,
          stockQty: qty,
          price: Math.max(0, Number(price) || 0),
          notes: notes?.trim() || null,
        })
        .returning();

      if (inserted[0].stockEnabled && qty > 0) {
        await tx.insert(sparepartStockAudits).values({
          sparepartId: inserted[0].id,
          delta: qty,
          previousQty: 0,
          newQty: qty,
          reason: 'Stok awal pendaftaran sparepart',
          actorName: req.dbUser?.name || 'Teknisi',
        });
      }

      return inserted[0];
    });

    res.status(201).json({ sparepart: created });
  } catch (error) {
    console.error('Create sparepart failed:', error);
    res.status(500).json({ error: 'Gagal menambahkan sparepart baru.' });
  }
});

apiRouter.put('/spareparts/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID sparepart tidak valid.' });
      return;
    }

    const { name, category, brand, compatibility, stockEnabled, price, notes } =
      req.body as {
        name?: string;
        category?: string;
        brand?: string;
        compatibility?: string;
        stockEnabled?: boolean;
        price?: number;
        notes?: string;
      };

    if (!name?.trim() || !category?.trim()) {
      res.status(400).json({ error: 'Nama dan kategori sparepart wajib diisi.' });
      return;
    }

    const updated = await db
      .update(spareparts)
      .set({
        name: name.trim(),
        category: category.trim(),
        brand: brand?.trim() || null,
        compatibility: compatibility?.trim() || null,
        stockEnabled: typeof stockEnabled === 'boolean' ? stockEnabled : undefined,
        price: price !== undefined ? Math.max(0, Number(price) || 0) : undefined,
        notes: notes?.trim() || null,
      })
      .where(eq(spareparts.id, id))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Sparepart tidak ditemukan.' });
      return;
    }

    res.json({ sparepart: updated[0] });
  } catch (error) {
    console.error('Update sparepart failed:', error);
    res.status(500).json({ error: 'Gagal memperbarui data sparepart.' });
  }
});

apiRouter.patch('/spareparts/:id/adjust-stock', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { delta, reason } = req.body as { delta?: number; reason?: string };

    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(delta) || delta === 0) {
      res.status(400).json({ error: 'Jumlah koreksi stok harus bilangan bulat bukan nol.' });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const rows = await tx.select().from(spareparts).where(eq(spareparts.id, id)).limit(1);
      if (rows.length === 0) return null;

      const prevQty = rows[0].stockQty;
      const newQty = prevQty + (delta as number);
      if (newQty < 0) {
        throw new Error('VALIDATION:Stok tidak mencukupi untuk dikurangi.');
      }

      const upd = await tx
        .update(spareparts)
        .set({ stockQty: newQty })
        .where(eq(spareparts.id, id))
        .returning();

      await tx.insert(sparepartStockAudits).values({
        sparepartId: id,
        delta: delta as number,
        previousQty: prevQty,
        newQty,
        reason: reason?.trim() || 'Koreksi stok manual',
        actorName: req.dbUser?.name || 'Admin',
      });

      return upd[0];
    });

    if (!updated) {
      res.status(404).json({ error: 'Sparepart tidak ditemukan.' });
      return;
    }

    res.json({ sparepart: updated });
  } catch (error) {
    console.error('Adjust stock failed:', error);
    if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
      res.status(400).json({ error: error.message.replace('VALIDATION:', '') });
      return;
    }
    res.status(500).json({ error: 'Gagal melakukan koreksi stok.' });
  }
});

apiRouter.post('/services/:id/spareparts', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    const { sparepartId, quantity, condition, notes } = req.body as {
      sparepartId?: number;
      quantity?: number;
      condition?: string;
      notes?: string;
    };

    const qty = Number(quantity) || 1;
    if (!Number.isInteger(orderId) || !Number.isInteger(Number(sparepartId)) || qty <= 0) {
      res.status(400).json({ error: 'Sparepart dan jumlah pemakaian wajib valid.' });
      return;
    }
    if (!condition || !(SPAREPART_CONDITIONS as readonly string[]).includes(condition)) {
      res.status(400).json({ error: 'Kondisi harus Diganti, Diperiksa, atau Dibersihkan.' });
      return;
    }

    const inserted = await db.transaction(async (tx) => {
      const orderRows = await tx
        .select({ id: serviceOrders.id, serviceNumber: serviceOrders.serviceNumber })
        .from(serviceOrders)
        .where(eq(serviceOrders.id, orderId))
        .limit(1);
      if (orderRows.length === 0) {
        throw new Error('NOTFOUND:Service order tidak ditemukan.');
      }

      const partRows = await tx
        .select()
        .from(spareparts)
        .where(eq(spareparts.id, Number(sparepartId)))
        .limit(1);
      if (partRows.length === 0) {
        throw new Error('NOTFOUND:Sparepart tidak ditemukan.');
      }

      const part = partRows[0];
      let stockDeducted = false;

      if (condition === 'Diganti' && part.stockEnabled) {
        if (part.stockQty < qty) {
          throw new Error(
            `VALIDATION:Stok "${part.name}" tidak mencukupi (tersedia ${part.stockQty}).`,
          );
        }
        const newQty = part.stockQty - qty;
        await tx
          .update(spareparts)
          .set({ stockQty: newQty })
          .where(eq(spareparts.id, part.id));
        stockDeducted = true;

        await tx.insert(sparepartStockAudits).values({
          sparepartId: part.id,
          serviceOrderId: orderId,
          delta: -qty,
          previousQty: part.stockQty,
          newQty,
          reason: `Pemakaian (${condition}) pada ${orderRows[0].serviceNumber}`,
          actorName: req.dbUser?.name || 'Teknisi',
        });
      }

      const created = await tx
        .insert(serviceSpareparts)
        .values({
          serviceOrderId: orderId,
          sparepartId: part.id,
          quantity: qty,
          condition,
          stockDeducted,
          isReversed: false,
          notes: notes?.trim() || null,
          recordedBy: req.dbUser?.name || 'Teknisi',
        })
        .returning();

      return created[0];
    });

    res.status(201).json({ serviceSparepart: inserted });
  } catch (error) {
    console.error('Add service sparepart failed:', error);
    if (error instanceof Error) {
      if (error.message.startsWith('VALIDATION:')) {
        res.status(400).json({ error: error.message.replace('VALIDATION:', '') });
        return;
      }
      if (error.message.startsWith('NOTFOUND:')) {
        res.status(404).json({ error: error.message.replace('NOTFOUND:', '') });
        return;
      }
    }
    res.status(500).json({ error: 'Gagal mencatat pemakaian sparepart.' });
  }
});

apiRouter.post('/services/:id/spareparts/:itemId/reverse', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    const itemId = Number(req.params.itemId);
    const { reason } = req.body as { reason?: string };

    const reversed = await db.transaction(async (tx) => {
      const itemRows = await tx
        .select()
        .from(serviceSpareparts)
        .where(
          and(
            eq(serviceSpareparts.id, itemId),
            eq(serviceSpareparts.serviceOrderId, orderId),
          ),
        )
        .limit(1);

      if (itemRows.length === 0) {
        throw new Error('NOTFOUND:Catatan sparepart tidak ditemukan.');
      }

      const item = itemRows[0];
      if (item.isReversed) {
        throw new Error('VALIDATION:Transaksi sparepart ini sudah dibatalkan sebelumnya.');
      }

      if (item.stockDeducted) {
        const partRows = await tx
          .select()
          .from(spareparts)
          .where(eq(spareparts.id, item.sparepartId))
          .limit(1);
        if (partRows.length > 0) {
          const prevQty = partRows[0].stockQty;
          const newQty = prevQty + item.quantity;
          await tx
            .update(spareparts)
            .set({ stockQty: newQty })
            .where(eq(spareparts.id, partRows[0].id));

          await tx.insert(sparepartStockAudits).values({
            sparepartId: partRows[0].id,
            serviceOrderId: orderId,
            delta: item.quantity,
            previousQty: prevQty,
            newQty,
            reason: reason?.trim() || 'Pembatalan / koreksi pemakaian sparepart service',
            actorName: req.dbUser?.name || 'Teknisi',
          });
        }
      }

      const upd = await tx
        .update(serviceSpareparts)
        .set({ isReversed: true })
        .where(eq(serviceSpareparts.id, itemId))
        .returning();

      return upd[0];
    });

    res.json({ serviceSparepart: reversed });
  } catch (error) {
    console.error('Reverse sparepart usage failed:', error);
    if (error instanceof Error) {
      if (error.message.startsWith('VALIDATION:')) {
        res.status(400).json({ error: error.message.replace('VALIDATION:', '') });
        return;
      }
      if (error.message.startsWith('NOTFOUND:')) {
        res.status(404).json({ error: error.message.replace('NOTFOUND:', '') });
        return;
      }
    }
    res.status(500).json({ error: 'Gagal membatalkan pemakaian sparepart.' });
  }
});

// ============================================================
// REPORTS & ANALYTICS
// ============================================================
apiRouter.get('/reports', async (req: AuthRequest, res) => {
  try {
    const year = typeof req.query.year === 'string' ? req.query.year.trim() : '';
    const month = typeof req.query.month === 'string' ? req.query.month.trim() : '';
    const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
    const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';
    const deviceType =
      typeof req.query.deviceType === 'string' ? req.query.deviceType.trim() : '';
    const brand = typeof req.query.brand === 'string' ? req.query.brand.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const allOrders = await db
      .select({
        id: serviceOrders.id,
        serviceNumber: serviceOrders.serviceNumber,
        receivedDate: serviceOrders.receivedDate,
        completedDate: serviceOrders.completedDate,
        status: serviceOrders.status,
        complaint: serviceOrders.complaint,
        customerName: customers.name,
        customerPhone: customers.phone,
        deviceType: devices.deviceType,
        brand: devices.brand,
        model: devices.model,
        serialNumber: devices.serialNumber,
        rootCause: serviceDiagnostics.rootCause,
        diagnosisResult: serviceDiagnostics.diagnosisResult,
        repairAction: serviceDiagnostics.repairAction,
      })
      .from(serviceOrders)
      .innerJoin(customers, eq(serviceOrders.customerId, customers.id))
      .innerJoin(devices, eq(serviceOrders.deviceId, devices.id))
      .leftJoin(serviceDiagnostics, eq(serviceOrders.id, serviceDiagnostics.serviceOrderId))
      .orderBy(desc(serviceOrders.receivedDate), desc(serviceOrders.id));

    const filtered = allOrders.filter((o) => {
      if (year && year !== 'all' && !o.receivedDate.startsWith(year)) return false;
      if (month && month !== 'all' && o.receivedDate.slice(5, 7) !== month.padStart(2, '0'))
        return false;
      if (dateFrom && o.receivedDate < dateFrom) return false;
      if (dateTo && o.receivedDate > dateTo) return false;
      if (deviceType && deviceType !== 'all' && o.deviceType !== deviceType) return false;
      if (brand && brand !== 'all' && o.brand.toLowerCase() !== brand.toLowerCase())
        return false;
      if (status && status !== 'all' && o.status !== status) return false;
      return true;
    });

    const monthlyMap = MONTHS_ID.map((m, idx) => ({
      month: m,
      monthNum: String(idx + 1).padStart(2, '0'),
      jumlah: 0,
    }));
    const yearlyMap: Record<string, number> = {};
    const brandMap: Record<string, number> = {};
    const deviceTypeMap: Record<string, number> = { Printer: 0, 'Mesin Stempel': 0 };
    let selesaiCount = 0;
    let belumSelesaiCount = 0;
    const damageMap: Record<string, number> = {};

    for (const o of filtered) {
      const mIdx = Number(o.receivedDate.slice(5, 7)) - 1;
      if (mIdx >= 0 && mIdx < 12) monthlyMap[mIdx].jumlah += 1;

      const y = o.receivedDate.slice(0, 4);
      yearlyMap[y] = (yearlyMap[y] || 0) + 1;

      const b = o.brand.trim() || 'Lainnya';
      brandMap[b] = (brandMap[b] || 0) + 1;

      deviceTypeMap[o.deviceType] = (deviceTypeMap[o.deviceType] || 0) + 1;

      if (o.status === 'Selesai' || o.status === 'Sudah Diambil') {
        selesaiCount += 1;
      } else {
        belumSelesaiCount += 1;
      }

      const issueKey = (o.rootCause || o.diagnosisResult || o.complaint || '').trim();
      if (issueKey) {
        const normalized = issueKey.slice(0, 50);
        damageMap[normalized] = (damageMap[normalized] || 0) + 1;
      }
    }

    const filteredIds = filtered.map((o) => o.id);
    let topSpareparts: Array<{ name: string; totalQty: number }> = [];
    if (filteredIds.length > 0) {
      const usedParts = await db
        .select({
          name: spareparts.name,
          quantity: serviceSpareparts.quantity,
        })
        .from(serviceSpareparts)
        .innerJoin(spareparts, eq(serviceSpareparts.sparepartId, spareparts.id))
        .where(
          and(
            inArray(serviceSpareparts.serviceOrderId, filteredIds),
            eq(serviceSpareparts.isReversed, false),
          ),
        );

      const partCountMap: Record<string, number> = {};
      for (const up of usedParts) {
        partCountMap[up.name] = (partCountMap[up.name] || 0) + up.quantity;
      }
      topSpareparts = Object.entries(partCountMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([name, totalQty]) => ({ name, totalQty }));
    }

    const availableBrands = Array.from(
      new Set(allOrders.map((o) => o.brand.trim()).filter(Boolean)),
    ).sort();
    const availableYears = Array.from(
      new Set(allOrders.map((o) => o.receivedDate.slice(0, 4)).filter(Boolean)),
    ).sort((a, b) => b.localeCompare(a));

    res.json({
      orders: filtered,
      availableBrands,
      availableYears,
      monthlyChart: monthlyMap,
      yearlyChart: Object.entries(yearlyMap)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([yearLabel, jumlah]) => ({ year: yearLabel, jumlah })),
      brandChart: Object.entries(brandMap)
        .sort((a, b) => b[1] - a[1])
        .map(([brandName, jumlah]) => ({ brand: brandName, jumlah })),
      deviceTypeChart: Object.entries(deviceTypeMap).map(([name, value]) => ({
        name,
        value,
      })),
      completionChart: [
        { name: 'Selesai / Diambil', value: selesaiCount },
        { name: 'Belum Selesai', value: belumSelesaiCount },
      ],
      topDamages: Object.entries(damageMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([issue, jumlah]) => ({ issue, jumlah })),
      topSpareparts,
    });
  } catch (error) {
    console.error('Reports fetch error:', error);
    res.status(500).json({ error: 'Gagal memuat laporan analitik.' });
  }
});

// ============================================================
// GEMINI AI ANALYSIS & DIAGNOSTIC ASSISTANCE
// ============================================================
apiRouter.post('/ai/analyze-photo', async (req: AuthRequest, res) => {
  try {
    const { dataUrl, photoId, stage, deviceType, brand, model, complaint } =
      req.body as {
        dataUrl?: string;
        photoId?: number;
        stage?: string;
        deviceType?: string;
        brand?: string;
        model?: string;
        complaint?: string;
      };

    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'Foto tidak valid untuk dianalisis.' });
      return;
    }

    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Format data gambar base64 tidak valid.' });
      return;
    }

    const mimeType = match[1];
    const base64Data = match[2];

    const analysis = await analyzeServicePhoto(base64Data, mimeType, {
      deviceType,
      brand,
      model,
      complaint,
      stage,
    });

    if (photoId && Number.isInteger(Number(photoId))) {
      await db
        .update(servicePhotos)
        .set({ aiAnalysis: JSON.stringify(analysis) })
        .where(eq(servicePhotos.id, Number(photoId)));
    }

    res.json({ analysis });
  } catch (error) {
    console.error('AI photo analysis error:', error);
    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : 'Gagal menganalisis foto unit dengan Gemini AI.',
    });
  }
});

apiRouter.post('/ai/diagnose', async (req: AuthRequest, res) => {
  try {
    const { deviceType, brand, model, complaint, initialInspection, pastHistorySummary } =
      req.body as {
        deviceType?: string;
        brand?: string;
        model?: string;
        complaint?: string;
        initialInspection?: string;
        pastHistorySummary?: string;
      };

    if (!deviceType || !brand || !model || !complaint) {
      res.status(400).json({
        error: 'Jenis perangkat, merek, model, dan keluhan diperlukan untuk asisten diagnosis.',
      });
      return;
    }

    const assistance = await assistTechnicalDiagnosis({
      deviceType,
      brand,
      model,
      complaint,
      initialInspection,
      pastHistorySummary,
    });

    res.json({ assistance });
  } catch (error) {
    console.error('AI diagnosis assist error:', error);
    res.status(500).json({
      error:
        error instanceof Error ? error.message : 'Gagal membuat saran diagnosis teknis.',
    });
  }
});

// ============================================================
// GOOGLE MAPS GEOCODING PROXY (AVOID CLIENT CORS CF1)
// ============================================================
apiRouter.post('/maps/geocode', async (req: AuthRequest, res) => {
  try {
    const { address, customerId } = req.body as {
      address?: string;
      customerId?: number;
    };

    if (!address?.trim()) {
      res.status(400).json({ error: 'Alamat wajib diisi untuk geocoding.' });
      return;
    }

    const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      res.status(503).json({ error: 'Kunci Google Maps belum tersedia di server.' });
      return;
    }

    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address.trim())}&key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url);
    const data = (await response.json()) as {
      status: string;
      error_message?: string;
      results?: Array<{
        formatted_address: string;
        geometry: { location: { lat: number; lng: number } };
      }>;
    };

    if (response.status === 429 || data.status === 'OVER_QUERY_LIMIT') {
      res.status(429).json({
        error: 'Kuota Google Maps Geocoding tercapai.',
        status: 'RESOURCE_EXHAUSTED',
      });
      return;
    }

    if (data.status !== 'OK' || !data.results || data.results.length === 0) {
      res.status(404).json({
        error: data.error_message || 'Koordinat alamat tidak ditemukan.',
      });
      return;
    }

    const best = data.results[0];
    const { lat, lng } = best.geometry.location;

    if (customerId && Number.isInteger(Number(customerId))) {
      await db
        .update(customers)
        .set({ lat, lng, updatedAt: new Date() })
        .where(eq(customers.id, Number(customerId)));
    }

    res.json({
      lat,
      lng,
      formattedAddress: best.formatted_address,
    });
  } catch (error) {
    console.error('Geocode proxy failed:', error);
    res.status(500).json({ error: 'Gagal mencari koordinat alamat.' });
  }
});

// ============================================================
// ADMIN DATABASE BACKUP EXPORT
// ============================================================
apiRouter.get('/admin/backup', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const [
      allUsers,
      allCustomers,
      allDevices,
      allOrders,
      allDiags,
      allHistory,
      allActions,
      allSpareparts,
      allServiceParts,
      allPhotos,
      allAudits,
    ] = await Promise.all([
      db.select().from(users),
      db.select().from(customers),
      db.select().from(devices),
      db.select().from(serviceOrders),
      db.select().from(serviceDiagnostics),
      db.select().from(serviceStatusHistory),
      db.select().from(serviceActions),
      db.select().from(spareparts),
      db.select().from(serviceSpareparts),
      db.select().from(servicePhotos),
      db.select().from(sparepartStockAudits),
    ]);

    res.json({
      exportedAt: new Date().toISOString(),
      tables: {
        users: allUsers,
        customers: allCustomers,
        devices: allDevices,
        service_orders: allOrders,
        service_diagnostics: allDiags,
        service_status_history: allHistory,
        service_actions: allActions,
        spareparts: allSpareparts,
        service_spareparts: allServiceParts,
        service_photos: allPhotos,
        sparepart_stock_audits: allAudits,
      },
    });
  } catch (error) {
    console.error('Database backup export failed:', error);
    res.status(500).json({ error: 'Gagal membuat backup database.' });
  }
});

// ============================================================
// WHATSAPP FOLLOW-UP & CUSTOMER FEEDBACK (PUAS / BIASA / BURUK)
// ============================================================
apiRouter.post('/services/:id/followup', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      res.status(400).json({ error: 'ID service tidak valid.' });
      return;
    }

    const { message } = req.body as { message?: string };

    const updated = await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(serviceOrders)
        .where(eq(serviceOrders.id, orderId))
        .limit(1);
      if (existing.length === 0) return null;

      const token = existing[0].feedbackToken || randomBytes(12).toString('hex');
      const actor = req.dbUser?.name || 'Admin/Teknisi';

      const rows = await tx
        .update(serviceOrders)
        .set({
          followupSentAt: new Date(),
          followupBy: actor,
          followupMessage: message?.trim() || existing[0].followupMessage,
          feedbackToken: token,
          updatedAt: new Date(),
        })
        .where(eq(serviceOrders.id, orderId))
        .returning();

      await tx.insert(serviceActions).values({
        serviceOrderId: orderId,
        actionType: 'Follow Up WhatsApp',
        description: `Pesan follow up WhatsApp dikirim ke customer oleh ${actor}.`,
        technicianName: actor,
      });

      return rows[0];
    });

    if (!updated) {
      res.status(404).json({ error: 'Data service tidak ditemukan.' });
      return;
    }

    res.json({ order: updated });
  } catch (error) {
    console.error('WhatsApp follow-up log failed:', error);
    res.status(500).json({ error: 'Gagal mencatat follow up WhatsApp.' });
  }
});

apiRouter.patch('/services/:id/feedback', async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      res.status(400).json({ error: 'ID service tidak valid.' });
      return;
    }

    const { feedback, notes } = req.body as {
      feedback?: string | null;
      notes?: string;
    };

    if (
      feedback !== null &&
      feedback !== undefined &&
      !(CUSTOMER_FEEDBACK_OPTIONS as readonly string[]).includes(feedback)
    ) {
      res.status(400).json({ error: 'Respon customer harus Puas, Biasa, atau Buruk.' });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: serviceOrders.id })
        .from(serviceOrders)
        .where(eq(serviceOrders.id, orderId))
        .limit(1);
      if (existing.length === 0) return null;

      const actor = req.dbUser?.name || 'Admin/Teknisi';
      const rows = await tx
        .update(serviceOrders)
        .set({
          customerFeedback: feedback ?? null,
          customerFeedbackNotes: notes?.trim() || null,
          customerFeedbackAt: feedback ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(eq(serviceOrders.id, orderId))
        .returning();

      if (feedback) {
        await tx.insert(serviceActions).values({
          serviceOrderId: orderId,
          actionType: 'Respon Kepuasan Customer',
          description: `Respon customer dicatat sebagai "${feedback}"${notes?.trim() ? `: ${notes.trim()}` : '.'}`,
          technicianName: actor,
        });
      }

      return rows[0];
    });

    if (!updated) {
      res.status(404).json({ error: 'Data service tidak ditemukan.' });
      return;
    }

    res.json({ order: updated });
  } catch (error) {
    console.error('Save customer feedback failed:', error);
    res.status(500).json({ error: 'Gagal menyimpan respon kepuasan customer.' });
  }
});

// Public Customer Feedback Link Routes (Token-Verified, No Staff Login Needed)
publicFeedbackRouter.get('/feedback/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 8) {
      res.status(400).json({ error: 'Tautan penilaian tidak valid.' });
      return;
    }

    const rows = await db
      .select({
        serviceNumber: serviceOrders.serviceNumber,
        receivedDate: serviceOrders.receivedDate,
        completedDate: serviceOrders.completedDate,
        status: serviceOrders.status,
        customerFeedback: serviceOrders.customerFeedback,
        customerFeedbackNotes: serviceOrders.customerFeedbackNotes,
        customerFeedbackAt: serviceOrders.customerFeedbackAt,
        customerName: customers.name,
        deviceType: devices.deviceType,
        brand: devices.brand,
        model: devices.model,
      })
      .from(serviceOrders)
      .innerJoin(customers, eq(serviceOrders.customerId, customers.id))
      .innerJoin(devices, eq(serviceOrders.deviceId, devices.id))
      .where(eq(serviceOrders.feedbackToken, token))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Data layanan tidak ditemukan atau tautan kedaluwarsa.' });
      return;
    }

    res.json({ service: rows[0] });
  } catch (error) {
    console.error('Public feedback fetch failed:', error);
    res.status(500).json({ error: 'Gagal memuat formulir kepuasan layanan.' });
  }
});

publicFeedbackRouter.post('/feedback/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    const { feedback, notes } = req.body as { feedback?: string; notes?: string };

    if (!token || token.length < 8) {
      res.status(400).json({ error: 'Tautan penilaian tidak valid.' });
      return;
    }
    if (!feedback || !(CUSTOMER_FEEDBACK_OPTIONS as readonly string[]).includes(feedback)) {
      res.status(400).json({ error: 'Pilih respon kepuasan: Puas, Biasa, atau Buruk.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: serviceOrders.id })
        .from(serviceOrders)
        .where(eq(serviceOrders.feedbackToken, token))
        .limit(1);
      if (existing.length === 0) return null;

      const updated = await tx
        .update(serviceOrders)
        .set({
          customerFeedback: feedback,
          customerFeedbackNotes: notes?.trim() || null,
          customerFeedbackAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(serviceOrders.id, existing[0].id))
        .returning();

      await tx.insert(serviceActions).values({
        serviceOrderId: existing[0].id,
        actionType: 'Respon Customer via WhatsApp',
        description: `Customer mengisi formulir feedback: ${feedback}${notes?.trim() ? ` — "${notes.trim()}"` : ''}`,
        technicianName: 'Customer',
      });

      return updated[0];
    });

    if (!result) {
      res.status(404).json({ error: 'Data layanan tidak ditemukan.' });
      return;
    }

    res.json({
      success: true,
      customerFeedback: result.customerFeedback,
      customerFeedbackNotes: result.customerFeedbackNotes,
      customerFeedbackAt: result.customerFeedbackAt,
    });
  } catch (error) {
    console.error('Public feedback submit failed:', error);
    res.status(500).json({ error: 'Gagal mengirim respon kepuasan Anda.' });
  }
});

// HTTP Translation Fallback (works on Vercel Serverless Functions without WebSockets)
apiRouter.post('/translate', async (req: AuthRequest, res) => {
  try {
    const { targetLanguageCode, text, audioBase64, audioMimeType } = req.body as {
      targetLanguageCode?: string;
      text?: string;
      audioBase64?: string;
      audioMimeType?: string;
    };

    if (!targetLanguageCode || !targetLanguageCode.trim()) {
      res.status(400).json({ error: 'Bahasa target terjemahan harus dipilih.' });
      return;
    }

    const cleanText = typeof text === 'string' ? text.trim() : '';
    const cleanAudio = typeof audioBase64 === 'string' ? audioBase64.trim() : '';
    if (!cleanText && !cleanAudio) {
      res.status(400).json({ error: 'Masukkan teks atau rekam suara terlebih dahulu.' });
      return;
    }

    if (!process.env['GEMINI_API_KEY']) {
      res.status(503).json({
        error: 'GEMINI_API_KEY belum dikonfigurasi di environment server.',
      });
      return;
    }

    const result = await translateWithGeminiHttp({
      targetLanguageCode: targetLanguageCode.trim(),
      text: cleanText || undefined,
      audioBase64: cleanAudio || undefined,
      audioMimeType: typeof audioMimeType === 'string' ? audioMimeType : undefined,
    });

    res.json(result);
  } catch (error) {
    console.error('HTTP translation failed:', error);
    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : 'Gagal menerjemahkan pesan atau rekaman suara.',
    });
  }
});

// Admin Deployment & Database Connectivity Check (boolean status only, zero secrets exposed)
apiRouter.get('/admin/deploy-info', requireAdmin, async (_req: AuthRequest, res) => {
  let dbConnected = false;
  try {
    await db.execute(sql`SELECT 1`);
    dbConnected = true;
  } catch {
    dbConnected = false;
  }

  res.json({
    runtime: process.env['VERCEL'] ? 'vercel-serverless' : 'node-server',
    websocketSupported: !process.env['VERCEL'],
    dbConnected,
    hasDatabaseUrl: Boolean(process.env['DATABASE_URL']?.trim()),
    hasSqlHost: Boolean(process.env['SQL_HOST']?.trim()),
    sqlSslEnabled:
      process.env['SQL_SSL']?.trim().toLowerCase() === 'true' ||
      process.env['SQL_SSL']?.trim().toLowerCase() === 'require' ||
      Boolean(process.env['DATABASE_URL'] && /sslmode=require/i.test(process.env['DATABASE_URL'])),
    hasGeminiKey: Boolean(process.env['GEMINI_API_KEY']?.trim()),
    firebaseProjectId: resolvedFirebaseProjectId,
  });
});

// ============================================================
// PUBLIC WORKSHOP AUTH ROUTES (Domain-Independent Login)
// ============================================================
publicAuthRouter.get('/status', async (_req, res) => {
  try {
    const claimedAdmins = await db
      .select({ total: count() })
      .from(users)
      .where(and(eq(users.role, 'Admin'), isNotNull(users.passwordHash)));

    res.json({
      hasClaimedPasswordAdmin: Number(claimedAdmins[0]?.total ?? 0) > 0,
      hasEnvPasscode: hasConfiguredAdminPasscode(),
    });
  } catch (error) {
    console.error('Failed to load workshop auth status:', error);
    res.status(500).json({ error: 'Gagal memeriksa status login workshop.' });
  }
});

publicAuthRouter.post('/claim-admin', async (req, res) => {
  try {
    if (hasConfiguredAdminPasscode()) {
      res.status(403).json({
        error: 'Passcode Admin server sudah dikonfigurasi. Gunakan tab Masuk Workshop.',
      });
      return;
    }

    const { email, name, password } = req.body as {
      email?: string;
      name?: string;
      password?: string;
    };

    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanPassword = typeof password === 'string' ? password : '';

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Format email Admin tidak valid.' });
      return;
    }
    if (!cleanName) {
      res.status(400).json({ error: 'Nama Admin wajib diisi.' });
      return;
    }
    if (cleanPassword.length < 8 || cleanPassword.length > 128) {
      res.status(400).json({ error: 'Password Admin harus 8–128 karakter.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const claimedAdmins = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'Admin'), isNotNull(users.passwordHash)))
        .limit(1);

      if (claimedAdmins.length > 0) {
        return { locked: true as const };
      }

      const passwordHash = hashWorkshopPassword(cleanPassword);
      const existingByEmail = await tx
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = lower(${cleanEmail})`)
        .limit(1);

      let adminRow: typeof users.$inferSelect;
      if (existingByEmail.length > 0) {
        const updated = await tx
          .update(users)
          .set({
            name: cleanName || existingByEmail[0].name,
            role: 'Admin',
            passwordHash,
            isActive: true,
          })
          .where(eq(users.id, existingByEmail[0].id))
          .returning();
        adminRow = updated[0];
      } else {
        const inserted = await tx
          .insert(users)
          .values({
            uid: `workshop:${randomUUID()}`,
            email: cleanEmail,
            name: cleanName,
            role: 'Admin',
            passwordHash,
            isActive: true,
          })
          .returning();
        adminRow = inserted[0];
      }

      const rawToken = generateWorkshopSessionToken();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await tx.insert(userSessions).values({
        userId: adminRow.id,
        tokenHash: hashWorkshopSessionToken(rawToken),
        expiresAt,
      });

      return { locked: false as const, token: rawToken, user: adminRow };
    });

    if (result.locked) {
      res.status(403).json({
        error: 'Aktivasi Admin awal sudah diklaim. Silakan masuk menggunakan Email dan Password.',
      });
      return;
    }

    res.status(201).json({
      token: result.token,
      user: {
        id: result.user.id,
        uid: result.user.uid,
        email: result.user.email,
        name: result.user.name,
        role: result.user.role,
        phone: result.user.phone,
        isActive: result.user.isActive,
      },
    });
  } catch (error) {
    console.error('Claim initial admin failed:', error);
    res.status(500).json({ error: 'Gagal mengaktifkan akun Admin awal.' });
  }
});

publicAuthRouter.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body as {
      email?: string;
      password?: string;
    };

    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const rawPassword = typeof password === 'string' ? password : '';

    if (!cleanEmail || !rawPassword) {
      res.status(400).json({ error: 'Email dan password wajib diisi.' });
      return;
    }

    const existingRows = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = lower(${cleanEmail})`)
      .limit(1);

    let matchedUser = existingRows[0] ?? null;
    const isEnvPasscodeMatch = verifyConfiguredAdminPasscode(rawPassword);

    if (isEnvPasscodeMatch) {
      if (!matchedUser) {
        const totalAdmins = await db
          .select({ total: count() })
          .from(users)
          .where(eq(users.role, 'Admin'));
        if (Number(totalAdmins[0]?.total ?? 0) === 0 || cleanEmail === 'csjkt7fastprint@gmail.com') {
          const inserted = await db
            .insert(users)
            .values({
              uid: `workshop:${randomUUID()}`,
              email: cleanEmail,
              name: cleanEmail.split('@')[0] || 'Admin Workshop',
              role: 'Admin',
              isActive: true,
            })
            .returning();
          matchedUser = inserted[0];
        }
      }

      if (!matchedUser || matchedUser.role !== 'Admin') {
        res.status(401).json({ error: 'Passcode Admin hanya berlaku untuk akun Admin terdaftar.' });
        return;
      }
    } else {
      if (!matchedUser || !matchedUser.passwordHash) {
        res.status(401).json({
          error: 'Email atau password tidak sesuai, atau akun belum memiliki password workshop.',
        });
        return;
      }
      if (!verifyWorkshopPassword(rawPassword, matchedUser.passwordHash)) {
        res.status(401).json({ error: 'Email atau password workshop tidak sesuai.' });
        return;
      }
    }

    if (!matchedUser.isActive) {
      res.status(403).json({ error: 'Akun Anda dinonaktifkan oleh Administrator.' });
      return;
    }

    const rawToken = generateWorkshopSessionToken();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await db.insert(userSessions).values({
      userId: matchedUser.id,
      tokenHash: hashWorkshopSessionToken(rawToken),
      expiresAt,
    });

    res.json({
      token: rawToken,
      user: {
        id: matchedUser.id,
        uid: matchedUser.uid,
        email: matchedUser.email,
        name: matchedUser.name,
        role: matchedUser.role,
        phone: matchedUser.phone,
        isActive: matchedUser.isActive,
      },
    });
  } catch (error) {
    console.error('Workshop login failed:', error);
    res.status(500).json({ error: 'Gagal memproses login workshop.' });
  }
});

publicAuthRouter.post('/logout', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (token.startsWith('ws_')) {
        await db
          .delete(userSessions)
          .where(eq(userSessions.tokenHash, hashWorkshopSessionToken(token)));
      }
    }
    res.json({ ok: true });
  } catch {
    res.json({ ok: true });
  }
});
