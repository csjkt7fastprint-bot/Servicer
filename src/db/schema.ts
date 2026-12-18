import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').notNull(),
  role: text('role').notNull().default('Teknisi'), // 'Admin' | 'Teknisi'
  phone: text('phone'),
  passwordHash: text('password_hash'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userSessions = pgTable(
  'user_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_user_sessions_user').on(table.userId)],
);

export const customers = pgTable(
  'customers',
  {
    id: serial('id').primaryKey(),
    customerCode: text('customer_code').notNull().unique(),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    address: text('address'),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_customers_name').on(table.name),
    index('idx_customers_phone').on(table.phone),
  ],
);

export const devices = pgTable(
  'devices',
  {
    id: serial('id').primaryKey(),
    deviceCode: text('device_code').notNull().unique(),
    customerId: integer('customer_id')
      .references(() => customers.id, { onDelete: 'restrict' })
      .notNull(),
    deviceType: text('device_type').notNull(), // 'Printer' | 'Mesin Stempel'
    brand: text('brand').notNull(),
    model: text('model').notNull(),
    serialNumber: text('serial_number'), // Nullable to allow empty / unreadable SNs
    firstEntryDate: text('first_entry_date').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_devices_serial').on(table.serialNumber),
    index('idx_devices_customer').on(table.customerId),
    index('idx_devices_brand').on(table.brand),
    index('idx_devices_type').on(table.deviceType),
  ],
);

export const serviceOrders = pgTable(
  'service_orders',
  {
    id: serial('id').primaryKey(),
    serviceNumber: text('service_number').notNull().unique(), // SRV-YYYY-NNNN
    receivedDate: text('received_date').notNull(), // YYYY-MM-DD
    completedDate: text('completed_date'),
    customerId: integer('customer_id')
      .references(() => customers.id, { onDelete: 'restrict' })
      .notNull(),
    deviceId: integer('device_id')
      .references(() => devices.id, { onDelete: 'restrict' })
      .notNull(),
    assignedTechnicianId: integer('assigned_technician_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    accessories: text('accessories'),
    physicalCondition: text('physical_condition'),
    complaint: text('complaint').notNull(),
    intakeNotes: text('intake_notes'),
    status: text('status').notNull().default('Baru Masuk'),
    priority: text('priority').notNull().default('Normal'),
    followupSentAt: timestamp('followup_sent_at'),
    followupBy: text('followup_by'),
    followupMessage: text('followup_message'),
    feedbackToken: text('feedback_token').unique(),
    customerFeedback: text('customer_feedback'), // 'Puas' | 'Biasa' | 'Buruk'
    customerFeedbackNotes: text('customer_feedback_notes'),
    customerFeedbackAt: timestamp('customer_feedback_at'),
    createdByUid: text('created_by_uid'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_service_orders_number').on(table.serviceNumber),
    index('idx_service_orders_customer').on(table.customerId),
    index('idx_service_orders_device').on(table.deviceId),
    index('idx_service_orders_received_date').on(table.receivedDate),
    index('idx_service_orders_status').on(table.status),
    index('idx_service_orders_feedback').on(table.customerFeedback),
  ],
);

export const serviceDiagnostics = pgTable('service_diagnostics', {
  id: serial('id').primaryKey(),
  serviceOrderId: integer('service_order_id')
    .references(() => serviceOrders.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  initialInspection: text('initial_inspection'),
  diagnosisResult: text('diagnosis_result'),
  rootCause: text('root_cause'),
  repairAction: text('repair_action'),
  inspectedComponents: text('inspected_components'),
  replacedComponentsSummary: text('replaced_components_summary'),
  technicianNotes: text('technician_notes'),
  testResult: text('test_result'),
  updatedByUid: text('updated_by_uid'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const serviceStatusHistory = pgTable(
  'service_status_history',
  {
    id: serial('id').primaryKey(),
    serviceOrderId: integer('service_order_id')
      .references(() => serviceOrders.id, { onDelete: 'cascade' })
      .notNull(),
    previousStatus: text('previous_status'),
    newStatus: text('new_status').notNull(),
    changedAt: timestamp('changed_at').defaultNow().notNull(),
    technicianName: text('technician_name').notNull(),
    technicianUid: text('technician_uid'),
    activityNotes: text('activity_notes'),
  },
  (table) => [
    index('idx_status_history_order').on(table.serviceOrderId),
    index('idx_status_history_changed_at').on(table.changedAt),
  ],
);

export const serviceActions = pgTable('service_actions', {
  id: serial('id').primaryKey(),
  serviceOrderId: integer('service_order_id')
    .references(() => serviceOrders.id, { onDelete: 'cascade' })
    .notNull(),
  actionType: text('action_type').notNull(),
  description: text('description').notNull(),
  technicianName: text('technician_name').notNull(),
  performedAt: timestamp('performed_at').defaultNow().notNull(),
});

export const spareparts = pgTable(
  'spareparts',
  {
    id: serial('id').primaryKey(),
    partCode: text('part_code').notNull().unique(),
    name: text('name').notNull(),
    category: text('category').notNull(),
    brand: text('brand'),
    compatibility: text('compatibility'),
    stockEnabled: boolean('stock_enabled').notNull().default(true),
    stockQty: integer('stock_qty').notNull().default(0),
    price: integer('price').notNull().default(0),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_spareparts_code').on(table.partCode),
    index('idx_spareparts_name').on(table.name),
  ],
);

export const serviceSpareparts = pgTable(
  'service_spareparts',
  {
    id: serial('id').primaryKey(),
    serviceOrderId: integer('service_order_id')
      .references(() => serviceOrders.id, { onDelete: 'cascade' })
      .notNull(),
    sparepartId: integer('sparepart_id')
      .references(() => spareparts.id, { onDelete: 'restrict' })
      .notNull(),
    quantity: integer('quantity').notNull().default(1),
    condition: text('condition').notNull(), // 'Diganti' | 'Diperiksa' | 'Dibersihkan'
    stockDeducted: boolean('stock_deducted').notNull().default(false),
    isReversed: boolean('is_reversed').notNull().default(false),
    notes: text('notes'),
    recordedBy: text('recorded_by').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_service_spareparts_order').on(table.serviceOrderId)],
);

export const servicePhotos = pgTable(
  'service_photos',
  {
    id: serial('id').primaryKey(),
    serviceOrderId: integer('service_order_id')
      .references(() => serviceOrders.id, { onDelete: 'cascade' })
      .notNull(),
    stage: text('stage').notNull(), // 'Penerimaan' | 'Sebelum Perbaikan' | 'Sesudah Perbaikan'
    caption: text('caption'),
    mimeType: text('mime_type').notNull(),
    dataUrl: text('data_url').notNull(),
    driveFileId: text('drive_file_id'),
    driveWebLink: text('drive_web_link'),
    aiAnalysis: text('ai_analysis'),
    uploadedBy: text('uploaded_by').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_service_photos_order').on(table.serviceOrderId)],
);

export const sparepartStockAudits = pgTable('sparepart_stock_audits', {
  id: serial('id').primaryKey(),
  sparepartId: integer('sparepart_id')
    .references(() => spareparts.id, { onDelete: 'cascade' })
    .notNull(),
  serviceOrderId: integer('service_order_id').references(() => serviceOrders.id, {
    onDelete: 'set null',
  }),
  delta: integer('delta').notNull(),
  previousQty: integer('previous_qty').notNull(),
  newQty: integer('new_qty').notNull(),
  reason: text('reason').notNull(),
  actorName: text('actor_name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const customersRelations = relations(customers, ({ many }) => ({
  devices: many(devices),
  serviceOrders: many(serviceOrders),
}));

export const devicesRelations = relations(devices, ({ one, many }) => ({
  customer: one(customers, {
    fields: [devices.customerId],
    references: [customers.id],
  }),
  serviceOrders: many(serviceOrders),
}));

export const serviceOrdersRelations = relations(serviceOrders, ({ one, many }) => ({
  customer: one(customers, {
    fields: [serviceOrders.customerId],
    references: [customers.id],
  }),
  device: one(devices, {
    fields: [serviceOrders.deviceId],
    references: [devices.id],
  }),
  assignedTechnician: one(users, {
    fields: [serviceOrders.assignedTechnicianId],
    references: [users.id],
  }),
  diagnostics: one(serviceDiagnostics, {
    fields: [serviceOrders.id],
    references: [serviceDiagnostics.serviceOrderId],
  }),
  statusHistory: many(serviceStatusHistory),
  actions: many(serviceActions),
  sparepartsUsed: many(serviceSpareparts),
  photos: many(servicePhotos),
}));
