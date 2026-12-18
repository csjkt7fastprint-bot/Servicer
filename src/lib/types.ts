export const SERVICE_STATUSES = [
  'Baru Masuk',
  'Menunggu Pemeriksaan',
  'Proses Diagnosis',
  'Menunggu Persetujuan',
  'Menunggu Sparepart',
  'Proses Perbaikan',
  'Quality Control',
  'Selesai',
  'Sudah Diambil',
  'Tidak Dapat Diperbaiki',
] as const;

export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export const DEVICE_TYPES = ['Printer', 'Mesin Stempel'] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];

export const SPAREPART_CONDITIONS = ['Diganti', 'Diperiksa', 'Dibersihkan'] as const;
export type SparepartCondition = (typeof SPAREPART_CONDITIONS)[number];

export const PHOTO_STAGES = [
  'Penerimaan',
  'Sebelum Perbaikan',
  'Sesudah Perbaikan',
] as const;
export type PhotoStage = (typeof PHOTO_STAGES)[number];

export const STATUS_STYLES: Record<
  ServiceStatus,
  { bg: string; text: string; dot: string; border: string }
> = {
  'Baru Masuk': {
    bg: 'bg-sky-50 dark:bg-sky-950/60',
    text: 'text-sky-800 dark:text-sky-200',
    dot: 'bg-sky-600',
    border: 'border-sky-200 dark:border-sky-800',
  },
  'Menunggu Pemeriksaan': {
    bg: 'bg-indigo-50 dark:bg-indigo-950/60',
    text: 'text-indigo-800 dark:text-indigo-200',
    dot: 'bg-indigo-600',
    border: 'border-indigo-200 dark:border-indigo-800',
  },
  'Proses Diagnosis': {
    bg: 'bg-blue-50 dark:bg-blue-950/60',
    text: 'text-blue-800 dark:text-blue-200',
    dot: 'bg-blue-600',
    border: 'border-blue-200 dark:border-blue-800',
  },
  'Menunggu Persetujuan': {
    bg: 'bg-amber-50 dark:bg-amber-950/60',
    text: 'text-amber-800 dark:text-amber-200',
    dot: 'bg-amber-600',
    border: 'border-amber-200 dark:border-amber-800',
  },
  'Menunggu Sparepart': {
    bg: 'bg-orange-50 dark:bg-orange-950/60',
    text: 'text-orange-800 dark:text-orange-200',
    dot: 'bg-orange-600',
    border: 'border-orange-200 dark:border-orange-800',
  },
  'Proses Perbaikan': {
    bg: 'bg-cyan-50 dark:bg-cyan-950/60',
    text: 'text-cyan-800 dark:text-cyan-200',
    dot: 'bg-cyan-600',
    border: 'border-cyan-200 dark:border-cyan-800',
  },
  'Quality Control': {
    bg: 'bg-violet-50 dark:bg-violet-950/60',
    text: 'text-violet-800 dark:text-violet-200',
    dot: 'bg-violet-600',
    border: 'border-violet-200 dark:border-violet-800',
  },
  Selesai: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/60',
    text: 'text-emerald-800 dark:text-emerald-200',
    dot: 'bg-emerald-600',
    border: 'border-emerald-200 dark:border-emerald-800',
  },
  'Sudah Diambil': {
    bg: 'bg-slate-100 dark:bg-slate-800',
    text: 'text-slate-700 dark:text-slate-200',
    dot: 'bg-slate-500',
    border: 'border-slate-300 dark:border-slate-700',
  },
  'Tidak Dapat Diperbaiki': {
    bg: 'bg-rose-50 dark:bg-rose-950/60',
    text: 'text-rose-800 dark:text-rose-200',
    dot: 'bg-rose-600',
    border: 'border-rose-200 dark:border-rose-800',
  },
};

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  name: string;
  role: 'Admin' | 'Teknisi';
  phone: string | null;
  isActive: boolean;
  hasPassword?: boolean;
  createdAt: string;
}

export interface Customer {
  id: number;
  customerCode: string;
  name: string;
  phone: string;
  email: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  deviceCount?: number;
  serviceCount?: number;
}

export interface Device {
  id: number;
  deviceCode: string;
  customerId: number;
  deviceType: DeviceType;
  brand: string;
  model: string;
  serialNumber: string | null;
  firstEntryDate: string;
  notes: string | null;
  createdAt: string;
  customerName?: string;
  customerPhone?: string;
  serviceCount?: number;
}

export interface ServiceOrderSummary {
  id: number;
  serviceNumber: string;
  receivedDate: string;
  completedDate: string | null;
  customerId: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  customerAddress: string | null;
  customerLat: number | null;
  customerLng: number | null;
  deviceId: number;
  deviceCode: string;
  deviceType: DeviceType;
  brand: string;
  model: string;
  serialNumber: string | null;
  assignedTechnicianId: number | null;
  assignedTechnicianName: string | null;
  accessories: string | null;
  physicalCondition: string | null;
  complaint: string;
  intakeNotes: string | null;
  status: ServiceStatus;
  priority: string;
  followupSentAt?: string | null;
  followupBy?: string | null;
  feedbackToken?: string | null;
  customerFeedback?: CustomerFeedback | null;
  customerFeedbackNotes?: string | null;
  customerFeedbackAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export const CUSTOMER_FEEDBACK_OPTIONS = ['Puas', 'Biasa', 'Buruk'] as const;
export type CustomerFeedback = (typeof CUSTOMER_FEEDBACK_OPTIONS)[number];

export const FEEDBACK_STYLES: Record<
  CustomerFeedback,
  { bg: string; text: string; border: string }
> = {
  Puas: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/50',
    text: 'text-emerald-800 dark:text-emerald-300',
    border: 'border-emerald-200 dark:border-emerald-800',
  },
  Biasa: {
    bg: 'bg-amber-50 dark:bg-amber-950/50',
    text: 'text-amber-800 dark:text-amber-300',
    border: 'border-amber-200 dark:border-amber-800',
  },
  Buruk: {
    bg: 'bg-rose-50 dark:bg-rose-950/50',
    text: 'text-rose-800 dark:text-rose-300',
    border: 'border-rose-200 dark:border-rose-800',
  },
};

export function normalizeIndonesianPhone(phone: string): string {
  const digits = phone.replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const normalized = normalizeIndonesianPhone(phone);
  if (!normalized) return 'https://wa.me/';
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export interface Sparepart {
  id: number;
  partCode: string;
  name: string;
  category: string;
  brand: string | null;
  compatibility: string | null;
  stockEnabled: boolean;
  stockQty: number;
  price: number;
  notes: string | null;
  createdAt: string;
}
