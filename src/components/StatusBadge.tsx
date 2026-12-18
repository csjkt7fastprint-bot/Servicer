import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  Frown,
  Meh,
  PackageCheck,
  Search,
  Settings,
  ShieldCheck,
  Smile,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  FEEDBACK_STYLES,
  STATUS_STYLES,
  type CustomerFeedback,
  type ServiceStatus,
} from '../lib/types.ts';

function getStatusIcon(status: ServiceStatus) {
  switch (status) {
    case 'Baru Masuk':
      return <ClipboardList className="w-3.5 h-3.5 shrink-0" />;
    case 'Menunggu Pemeriksaan':
      return <Clock className="w-3.5 h-3.5 shrink-0" />;
    case 'Proses Diagnosis':
      return <Search className="w-3.5 h-3.5 shrink-0" />;
    case 'Menunggu Persetujuan':
      return <AlertTriangle className="w-3.5 h-3.5 shrink-0" />;
    case 'Menunggu Sparepart':
      return <Settings className="w-3.5 h-3.5 shrink-0" />;
    case 'Proses Perbaikan':
      return <Wrench className="w-3.5 h-3.5 shrink-0" />;
    case 'Quality Control':
      return <ShieldCheck className="w-3.5 h-3.5 shrink-0" />;
    case 'Selesai':
      return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
    case 'Sudah Diambil':
      return <PackageCheck className="w-3.5 h-3.5 shrink-0" />;
    case 'Tidak Dapat Diperbaiki':
      return <XCircle className="w-3.5 h-3.5 shrink-0" />;
  }
}

export function StatusBadge({ status }: { status: string }) {
  const style =
    STATUS_STYLES[status as ServiceStatus] || STATUS_STYLES['Baru Masuk'];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border whitespace-nowrap ${style.bg} ${style.text} ${style.border}`}
    >
      {getStatusIcon(status as ServiceStatus)}
      <span>{status}</span>
    </span>
  );
}

export function FeedbackBadge({
  feedback,
}: {
  feedback: CustomerFeedback | string | null | undefined;
}) {
  if (!feedback || !(feedback in FEEDBACK_STYLES)) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 whitespace-nowrap">
        Belum Direspon
      </span>
    );
  }
  const typed = feedback as CustomerFeedback;
  const style = FEEDBACK_STYLES[typed];
  const Icon = typed === 'Puas' ? Smile : typed === 'Biasa' ? Meh : Frown;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold border whitespace-nowrap ${style.bg} ${style.text} ${style.border}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{typed}</span>
    </span>
  );
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateTimeId(dateVal: string | Date | null | undefined): string {
  if (!dateVal) return '-';
  const d = typeof dateVal === 'string' ? new Date(dateVal) : dateVal;
  if (Number.isNaN(d.getTime())) return String(dateVal);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
