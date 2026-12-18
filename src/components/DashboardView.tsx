import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Frown,
  Meh,
  MessageCircle,
  PackageCheck,
  Plus,
  Sheet,
  Smile,
  Wrench,
} from 'lucide-react';
import {
  authFetch,
  connectWorkspaceSession,
  getWorkspaceAccessToken,
} from '../lib/firebase.ts';
import {
  buildWhatsAppUrl,
  CUSTOMER_FEEDBACK_OPTIONS,
  type CustomerFeedback,
} from '../lib/types.ts';
import { exportReportToGoogleSheets } from '../lib/workspace-client.ts';
import { ConfirmModal } from './ConfirmModal.tsx';
import { CustomerMapPanel, type CustomerMapPin } from './CustomerMapPanel.tsx';
import { FeedbackBadge, StatusBadge } from './StatusBadge.tsx';

interface DashboardOrderRow {
  id: number;
  serviceNumber: string;
  receivedDate: string;
  completedDate: string | null;
  status: string;
  priority: string;
  complaint: string;
  followupSentAt: string | null;
  followupBy: string | null;
  feedbackToken: string | null;
  customerFeedback: CustomerFeedback | null;
  customerFeedbackNotes: string | null;
  customerFeedbackAt: string | null;
  customerName: string;
  customerPhone: string;
  deviceType: string;
  brand: string;
  model: string;
  serialNumber: string | null;
  assignedTechnicianName: string | null;
}

interface DashboardResponse {
  stats: {
    totalMasuk: number;
    baru: number;
    sedangDikerjakan: number;
    menungguSparepart: number;
    selesai: number;
    sudahDiambil: number;
  };
  feedbackStats?: {
    puas: number;
    biasa: number;
    buruk: number;
    sudahFollowup: number;
    belumDirespon: number;
  };
  availableYears: string[];
  chartYear: string;
  monthlyChart: Array<{ month: string; monthNum: string; jumlah: number; selesai: number }>;
  yearlyChart: Array<{ year: string; jumlah: number }>;
  brandChart: Array<{ brand: string; jumlah: number }>;
  deviceTypeChart: Array<{ name: string; value: number }>;
  recentServices: DashboardOrderRow[];
  unfinishedJobs: DashboardOrderRow[];
  followupQueue?: DashboardOrderRow[];
  exportRows?: DashboardOrderRow[];
  customerPins: CustomerMapPin[];
}

const MONTH_OPTIONS = [
  { value: 'all', label: 'Semua Bulan' },
  { value: '01', label: 'Januari' },
  { value: '02', label: 'Februari' },
  { value: '03', label: 'Maret' },
  { value: '04', label: 'April' },
  { value: '05', label: 'Mei' },
  { value: '06', label: 'Juni' },
  { value: '07', label: 'Juli' },
  { value: '08', label: 'Agustus' },
  { value: '09', label: 'September' },
  { value: '10', label: 'Oktober' },
  { value: '11', label: 'November' },
  { value: '12', label: 'Desember' },
];

const PIE_COLORS = ['#0f172a', '#2563eb'];
const PIE_COLORS_DARK = ['#38bdf8', '#3b82f6'];

export function DashboardView({
  onOpenService,
  onNewIntake,
  onWorkspaceTokenChange,
  isDark = false,
}: {
  onOpenService: (serviceId: number) => void;
  onNewIntake: () => void;
  onWorkspaceTokenChange?: (token: string | null) => void;
  isDark?: boolean;
}) {
  const [year, setYear] = useState<string>(String(new Date().getFullYear()));
  const [month, setMonth] = useState<string>('all');
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [confirmSheetsOpen, setConfirmSheetsOpen] = useState(false);
  const [exportingSheets, setExportingSheets] = useState(false);
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);
  const [updatingFeedbackId, setUpdatingFeedbackId] = useState<number | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(
        `/api/dashboard?year=${encodeURIComponent(year)}&month=${encodeURIComponent(month)}`,
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Gagal memuat data dashboard.');
      }
      const json = (await res.json()) as DashboardResponse;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat data.');
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const exportRows = data?.exportRows || data?.recentServices || [];

  const buildSpreadsheetRecords = () =>
    exportRows.map((o, idx) => ({
      No: idx + 1,
      'Nomor Service': o.serviceNumber,
      'Tanggal Masuk': o.receivedDate,
      'Tanggal Selesai': o.completedDate || '-',
      Status: o.status,
      Customer: o.customerName,
      Telepon: o.customerPhone,
      'Jenis Perangkat': o.deviceType,
      Merek: o.brand,
      Model: o.model,
      'Serial Number': o.serialNumber || '-',
      Keluhan: o.complaint,
      Teknisi: o.assignedTechnicianName || '-',
      'Follow Up WhatsApp': o.followupSentAt
        ? new Date(o.followupSentAt).toLocaleString('id-ID')
        : 'Belum',
      'Respon Customer': o.customerFeedback || 'Belum Direspon',
      'Catatan Respon': o.customerFeedbackNotes || '-',
    }));

  const handleExportSpreadsheetFile = (format: 'xlsx' | 'csv') => {
    setExportMenuOpen(false);
    if (exportRows.length === 0) {
      setNotice('Tidak ada data tabel service untuk diekspor pada periode ini.');
      return;
    }

    const records = buildSpreadsheetRecords();
    const ws = XLSX.utils.json_to_sheet(records);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Data Service');

    const suffix = `${year === 'all' ? 'semua-tahun' : year}-${month === 'all' ? 'semua-bulan' : month}`;
    if (format === 'csv') {
      XLSX.writeFile(wb, `tabel-service-${suffix}.csv`, { bookType: 'csv' });
      setNotice(`Berhasil mengunduh tabel spreadsheet CSV (${exportRows.length} baris).`);
    } else {
      XLSX.writeFile(wb, `tabel-service-${suffix}.xlsx`);
      setNotice(`Berhasil mengunduh tabel spreadsheet Excel (${exportRows.length} baris).`);
    }
  };

  const handleConfirmExportGoogleSheets = async () => {
    setExportingSheets(true);
    setNotice(null);
    setError(null);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        token = await connectWorkspaceSession();
        onWorkspaceTokenChange?.(token);
      }
      if (!token) {
        throw new Error('Izin Google Sheets belum diberikan.');
      }

      const records = buildSpreadsheetRecords();
      const headers = Object.keys(records[0] || {});
      const rows = [
        headers,
        ...records.map((rec) => headers.map((h) => String((rec as Record<string, unknown>)[h] ?? ''))),
      ];
      const title = `Tabel Dashboard Service (${year}/${month}) - ${new Date().toISOString().slice(0, 10)}`;
      const res = await exportReportToGoogleSheets(token, title, rows);
      setSheetUrl(res.spreadsheetUrl);
      setNotice(`Tabel dashboard (${exportRows.length} baris) berhasil diekspor ke Google Sheets.`);
      setConfirmSheetsOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengekspor tabel ke Google Sheets.',
      );
      setConfirmSheetsOpen(false);
    } finally {
      setExportingSheets(false);
    }
  };

  const buildFollowupText = (row: DashboardOrderRow) => {
    const feedbackLink = row.feedbackToken
      ? `${window.location.origin}/?respon=${row.feedbackToken}`
      : '';
    return [
      `Halo ${row.customerName}, kami dari Technical Service Workshop.`,
      `Mengenai unit ${row.deviceType} ${row.brand} ${row.model} (No. Service: ${row.serviceNumber}) dengan status "${row.status}".`,
      `Bagaimana pengalaman & kepuasan Anda terhadap layanan kami (Puas / Biasa / Buruk)?`,
      feedbackLink ? `Silakan pilih respon Anda langsung di tautan ini: ${feedbackLink}` : '',
      `Terima kasih.`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleLogWhatsAppFollowup = async (row: DashboardOrderRow) => {
    try {
      const msg = buildFollowupText(row);
      const res = await authFetch(`/api/services/${row.id}/followup`, {
        method: 'POST',
        body: JSON.stringify({ message: msg }),
      });
      if (res.ok) {
        setNotice(`Follow up WhatsApp untuk ${row.serviceNumber} (${row.customerName}) dicatat.`);
        await loadDashboard();
      }
    } catch {
      // ignore non-blocking log failure while WhatsApp opens
    }
  };

  const handleQuickFeedback = async (
    orderId: number,
    feedback: CustomerFeedback,
  ) => {
    setUpdatingFeedbackId(orderId);
    try {
      const res = await authFetch(`/api/services/${orderId}/feedback`, {
        method: 'PATCH',
        body: JSON.stringify({ feedback }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Gagal menyimpan respon customer.');
      }
      setNotice(`Respon customer disimpan sebagai "${feedback}".`);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui respon.');
    } finally {
      setUpdatingFeedbackId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse p-4"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-80 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
          <div className="h-80 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-xl p-6 text-center">
        <AlertCircle className="w-8 h-8 text-rose-600 mx-auto mb-2" />
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-1">
          Gagal Memuat Dashboard
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400 mb-4">{error}</p>
        <button
          type="button"
          onClick={() => void loadDashboard()}
          className="px-4 py-2 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500"
        >
          Coba Lagi
        </button>
      </div>
    );
  }

  const stats = data?.stats || {
    totalMasuk: 0,
    baru: 0,
    sedangDikerjakan: 0,
    menungguSparepart: 0,
    selesai: 0,
    sudahDiambil: 0,
  };

  const fbStats = data?.feedbackStats || {
    puas: 0,
    biasa: 0,
    buruk: 0,
    sudahFollowup: 0,
    belumDirespon: 0,
  };

  const statCards = [
    {
      label: 'Total Service Masuk',
      value: stats.totalMasuk,
      icon: ClipboardList,
      accent: 'text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800',
    },
    {
      label: 'Service Baru',
      value: stats.baru,
      icon: Clock,
      accent: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60',
    },
    {
      label: 'Sedang Dikerjakan',
      value: stats.sedangDikerjakan,
      icon: Wrench,
      accent: 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60',
    },
    {
      label: 'Menunggu Sparepart',
      value: stats.menungguSparepart,
      icon: AlertCircle,
      accent: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60',
    },
    {
      label: 'Service Selesai',
      value: stats.selesai,
      icon: CheckCircle2,
      accent: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60',
    },
    {
      label: 'Sudah Diambil',
      value: stats.sudahDiambil,
      icon: PackageCheck,
      accent: 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800',
    },
  ];

  const chartGridColor = isDark ? '#1e293b' : '#e2e8f0';
  const chartTickColor = isDark ? '#94a3b8' : '#64748b';
  const chartTooltipStyle = isDark
    ? {
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        color: '#f8fafc',
        borderRadius: '8px',
        fontSize: '12px',
      }
    : {
        backgroundColor: '#ffffff',
        borderColor: '#e2e8f0',
        color: '#0f172a',
        borderRadius: '8px',
        fontSize: '12px',
      };

  return (
    <div className="space-y-6">
      {/* Top Filter & Spreadsheet Export Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            Ringkasan Operasional Workshop
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Statistik &amp; ekspor tabel spreadsheet dihitung langsung dari database PostgreSQL
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Calendar className="w-4 h-4" />
            <span>Periode:</span>
          </div>
          <select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="h-10 px-3 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            aria-label="Filter Tahun"
          >
            <option value="all">Semua Tahun</option>
            {(data?.availableYears || []).map((y) => (
              <option key={y} value={y}>
                Tahun {y}
              </option>
            ))}
          </select>

          <select
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="h-10 px-3 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            aria-label="Filter Bulan"
          >
            {MONTH_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>

          {/* Top Spreadsheet File Export Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((prev) => !prev)}
              disabled={exportRows.length === 0}
              className="h-10 px-3.5 inline-flex items-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap disabled:opacity-40"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Spreadsheet</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {exportMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setExportMenuOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-30 py-1.5 text-xs">
                  <div className="px-3.5 py-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                    Bentuk Tabel ({exportRows.length} data)
                  </div>
                  <button
                    type="button"
                    onClick={() => handleExportSpreadsheetFile('xlsx')}
                    className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <p className="font-semibold">Download Excel (.xlsx)</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        File tabel spreadsheet lengkap
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportSpreadsheetFile('csv')}
                    className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                    <div>
                      <p className="font-semibold">Download CSV (.csv)</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Format tabel teks terpisah koma
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      setConfirmSheetsOpen(true);
                    }}
                    className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 border-t border-slate-100 dark:border-slate-800"
                  >
                    <Sheet className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <p className="font-semibold">Simpan ke Google Sheets</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Buat spreadsheet online langsung
                      </p>
                    </div>
                  </button>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onNewIntake}
            className="h-10 px-4 inline-flex items-center gap-2 bg-slate-900 dark:bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Service Masuk</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-sm flex flex-wrap items-center justify-between gap-2">
          <span>{notice}</span>
          {sheetUrl && (
            <a
              href={sheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold underline"
            >
              <span>Buka Google Sheet</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 leading-snug">
                  {card.label}
                </span>
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${card.accent}`}
                >
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <p className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {card.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Follow Up WhatsApp & Respon Kepuasan Customer Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Follow Up WhatsApp &amp; Respon Kepuasan Customer</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Hubungi pelanggan via WhatsApp dan pantau respon kepuasan (Puas, Biasa, Buruk)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-semibold tabular-nums">
              <Smile className="w-4 h-4" />
              <span>Puas: {fbStats.puas}</span>
            </div>
            <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-semibold tabular-nums">
              <Meh className="w-4 h-4" />
              <span>Biasa: {fbStats.biasa}</span>
            </div>
            <div className="flex items-center gap-1.5 text-rose-700 dark:text-rose-300 font-semibold tabular-nums">
              <Frown className="w-4 h-4" />
              <span>Buruk: {fbStats.buruk}</span>
            </div>
            <span className="text-slate-400 dark:text-slate-600">|</span>
            <span className="text-slate-600 dark:text-slate-400 tabular-nums">
              Terkirim WA: {fbStats.sudahFollowup} · Belum Direspon: {fbStats.belumDirespon}
            </span>
          </div>
        </div>

        {(data?.followupQueue || []).length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Unit berstatus Selesai atau Sudah Diambil akan muncul di sini untuk follow up WhatsApp &amp; survei kepuasan customer.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data?.followupQueue || []).map((row) => (
              <div
                key={row.id}
                className="px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs mb-1">
                    <button
                      type="button"
                      onClick={() => onOpenService(row.id)}
                      className="font-mono font-bold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400"
                    >
                      {row.serviceNumber}
                    </button>
                    <StatusBadge status={row.status} />
                    <FeedbackBadge feedback={row.customerFeedback} />
                    {row.followupSentAt && (
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        · WA terkirim
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {row.customerName} ({row.customerPhone}) — {row.brand} {row.model}
                  </p>
                  {row.customerFeedbackNotes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 italic">
                      &ldquo;{row.customerFeedbackNotes}&rdquo;
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {/* Quick Feedback Selector */}
                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                    {CUSTOMER_FEEDBACK_OPTIONS.map((opt) => {
                      const active = row.customerFeedback === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          disabled={updatingFeedbackId === row.id}
                          onClick={() => void handleQuickFeedback(row.id, opt)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                            active
                              ? opt === 'Puas'
                                ? 'bg-emerald-600 text-white'
                                : opt === 'Biasa'
                                  ? 'bg-amber-500 text-white'
                                  : 'bg-rose-600 text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>

                  {/* Direct WhatsApp Follow-Up Anchor (no window.open) */}
                  <a
                    href={buildWhatsAppUrl(row.customerPhone, buildFollowupText(row))}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => void handleLogWhatsAppFollowup(row)}
                    className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Follow Up WA</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => onOpenService(row.id)}
                    className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    <span>Detail</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monthly Chart */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Jumlah Service per Bulan ({data?.chartYear})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Perbandingan total unit masuk dan selesai
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthlyChart || []}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: chartTickColor }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: chartTickColor }} />
                <Tooltip contentStyle={chartTooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="jumlah"
                  name="Masuk"
                  fill={isDark ? '#38bdf8' : '#0f172a'}
                  radius={[4, 4, 0, 0]}
                />
                <Bar dataKey="selesai" name="Selesai" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Yearly Chart */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Jumlah Service per Tahun
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tren volume pekerjaan tahunan workshop
            </p>
          </div>
          <div className="h-64 w-full">
            {(data?.yearlyChart || []).length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Belum ada data service tercatat.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.yearlyChart || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} vertical={false} />
                  <XAxis dataKey="year" tick={{ fontSize: 12, fill: chartTickColor }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: chartTickColor }} />
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Bar
                    dataKey="jumlah"
                    name="Total Service"
                    fill={isDark ? '#3b82f6' : '#1e3a8a'}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Brand Chart */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Service Berdasarkan Merek
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Distribusi merek printer dan mesin stempel pada periode aktif
            </p>
          </div>
          <div className="h-64 w-full">
            {(data?.brandChart || []).length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Belum ada data merek pada periode ini.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.brandChart || []} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: chartTickColor }} />
                  <YAxis dataKey="brand" type="category" width={90} tick={{ fontSize: 12, fill: chartTickColor }} />
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Bar
                    dataKey="jumlah"
                    name="Unit"
                    fill={isDark ? '#38bdf8' : '#0f172a'}
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Device Type Chart */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Berdasarkan Jenis Perangkat
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Proporsi Printer dibandingkan Mesin Stempel Flash
            </p>
          </div>
          <div className="h-64 w-full">
            {(data?.deviceTypeChart || []).every((d) => d.value === 0) ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Belum ada data perangkat pada periode ini.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data?.deviceTypeChart || []}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={88}
                    paddingAngle={4}
                  >
                    {(data?.deviceTypeChart || []).map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={(isDark ? PIE_COLORS_DARK : PIE_COLORS)[idx % 2]}
                      />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Lists: Recent Services & Unfinished Jobs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Services */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Daftar Service Terbaru
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                8 penerimaan terakhir
              </p>
            </div>
          </div>

          {(data?.recentServices || []).length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
                Belum ada penerimaan service pada periode ini.
              </p>
              <button
                type="button"
                onClick={onNewIntake}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500"
              >
                Catat Service Pertama
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data!.recentServices.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenService(item.id)}
                  className="w-full text-left px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {item.serviceNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{item.receivedDate}</span>
                      {item.customerFeedback && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium">{item.customerFeedback}</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.customerName} — {item.brand} {item.model}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {item.complaint}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge status={item.status} />
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Unfinished Jobs */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Pekerjaan Belum Selesai
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Antrean aktif yang masih diproses teknisi
              </p>
            </div>
          </div>

          {(data?.unfinishedJobs || []).length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Semua unit pada periode ini telah selesai atau diambil.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data!.unfinishedJobs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenService(item.id)}
                  className="w-full text-left px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {item.serviceNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.deviceType}</span>
                      {item.assignedTechnicianName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Teknisi: {item.assignedTechnicianName}</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.brand} {item.model} ({item.customerName})
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {item.complaint}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge status={item.status} />
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Customer Location & Technician Route Map */}
      <CustomerMapPanel pins={data?.customerPins || []} />

      <ConfirmModal
        open={confirmSheetsOpen}
        title="Ekspor Tabel Dashboard ke Google Sheets"
        description={`Sistem akan membuat Google Spreadsheet baru berisi tabel service (${exportRows.length} baris) sesuai filter periode aktif. Lanjutkan?`}
        confirmLabel="Buat Google Sheet"
        isLoading={exportingSheets}
        onConfirm={() => void handleConfirmExportGoogleSheets()}
        onCancel={() => setConfirmSheetsOpen(false)}
      />
    </div>
  );
}
