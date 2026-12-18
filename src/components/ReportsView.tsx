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
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AlertCircle,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Filter,
  RotateCcw,
  Sheet,
} from 'lucide-react';
import {
  authFetch,
  connectWorkspaceSession,
  getWorkspaceAccessToken,
} from '../lib/firebase.ts';
import { DEVICE_TYPES, SERVICE_STATUSES } from '../lib/types.ts';
import { exportReportToGoogleSheets } from '../lib/workspace-client.ts';
import { ConfirmModal } from './ConfirmModal.tsx';
import { StatusBadge } from './StatusBadge.tsx';

interface ReportOrderRow {
  id: number;
  serviceNumber: string;
  receivedDate: string;
  completedDate: string | null;
  status: string;
  complaint: string;
  customerName: string;
  customerPhone: string;
  deviceType: string;
  brand: string;
  model: string;
  serialNumber: string | null;
  rootCause: string | null;
  diagnosisResult: string | null;
  repairAction: string | null;
}

interface ReportsResponse {
  orders: ReportOrderRow[];
  availableBrands: string[];
  availableYears: string[];
  monthlyChart: Array<{ month: string; monthNum: string; jumlah: number }>;
  yearlyChart: Array<{ year: string; jumlah: number }>;
  brandChart: Array<{ brand: string; jumlah: number }>;
  deviceTypeChart: Array<{ name: string; value: number }>;
  completionChart: Array<{ name: string; value: number }>;
  topDamages: Array<{ issue: string; jumlah: number }>;
  topSpareparts: Array<{ name: string; totalQty: number }>;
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
const COMPLETION_COLORS = ['#059669', '#d97706'];

export function ReportsView({
  onOpenService,
  onWorkspaceTokenChange,
  isDark = false,
}: {
  onOpenService: (serviceId: number) => void;
  onWorkspaceTokenChange: (token: string | null) => void;
  isDark?: boolean;
}) {
  const [year, setYear] = useState<string>('all');
  const [month, setMonth] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [deviceType, setDeviceType] = useState<string>('all');
  const [brand, setBrand] = useState<string>('all');
  const [status, setStatus] = useState<string>('all');

  const [data, setData] = useState<ReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [confirmSheetsOpen, setConfirmSheetsOpen] = useState(false);
  const [exportingSheets, setExportingSheets] = useState(false);
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);

  const gridStroke = isDark ? '#334155' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';
  const labelTickColor = isDark ? '#cbd5e1' : '#334155';
  const tooltipStyle = isDark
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
  const pieColors = isDark ? ['#60a5fa', '#3b82f6'] : PIE_COLORS;

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        year,
        month,
        dateFrom,
        dateTo,
        deviceType,
        brand,
        status,
      });
      const res = await authFetch(`/api/reports?${params.toString()}`);
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Gagal memuat laporan.');
      }
      const json = (await res.json()) as ReportsResponse;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data laporan.');
    } finally {
      setLoading(false);
    }
  }, [year, month, dateFrom, dateTo, deviceType, brand, status]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const handleResetFilters = () => {
    setYear('all');
    setMonth('all');
    setDateFrom('');
    setDateTo('');
    setDeviceType('all');
    setBrand('all');
    setStatus('all');
  };

  const orders = data?.orders || [];

  const handleExportExcel = () => {
    if (orders.length === 0) {
      setNotice('Tidak ada data untuk diekspor ke Excel.');
      return;
    }

    const rows = orders.map((o, idx) => ({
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
      'Hasil Diagnosis': o.diagnosisResult || '-',
      'Penyebab Kerusakan': o.rootCause || '-',
      'Tindakan Perbaikan': o.repairAction || '-',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Laporan Service');

    if (data?.topSpareparts && data.topSpareparts.length > 0) {
      const partRows = data.topSpareparts.map((sp, i) => ({
        No: i + 1,
        'Nama Sparepart': sp.name,
        'Total Digunakan': sp.totalQty,
      }));
      const wsParts = XLSX.utils.json_to_sheet(partRows);
      XLSX.utils.book_append_sheet(wb, wsParts, 'Rekap Sparepart');
    }

    const fileStamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `laporan-service-${fileStamp}.xlsx`);
    setNotice(`Berhasil mengekspor ${orders.length} data service ke file Excel.`);
  };

  const handleExportPdf = () => {
    if (orders.length === 0) {
      setNotice('Tidak ada data untuk diekspor ke PDF.');
      return;
    }

    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFontSize(14);
    doc.text('Laporan Teknis Workshop Printer & Mesin Stempel Flash', 40, 40);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(
      `Dicetak: ${new Date().toLocaleString('id-ID')} | Total Data: ${orders.length} unit`,
      40,
      58,
    );

    autoTable(doc, {
      startY: 72,
      head: [
        [
          'No. Service',
          'Masuk',
          'Customer',
          'Perangkat',
          'Merek & Model',
          'Serial Number',
          'Keluhan / Diagnosis',
          'Status',
        ],
      ],
      body: orders.map((o) => [
        o.serviceNumber,
        o.receivedDate,
        `${o.customerName}\n${o.customerPhone}`,
        o.deviceType,
        `${o.brand} ${o.model}`,
        o.serialNumber || '-',
        o.rootCause || o.diagnosisResult || o.complaint,
        o.status,
      ]),
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [15, 23, 42] },
    });

    const fileStamp = new Date().toISOString().slice(0, 10);
    doc.save(`laporan-service-${fileStamp}.pdf`);
    setNotice(`Berhasil mengekspor ${orders.length} data service ke file PDF.`);
  };

  const handleConfirmExportSheets = async () => {
    setExportingSheets(true);
    setError(null);
    setNotice(null);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        token = await connectWorkspaceSession();
        onWorkspaceTokenChange(token);
      }
      if (!token) {
        throw new Error('Izin akses Google Sheets belum diberikan.');
      }

      const header = [
        'Nomor Service',
        'Tanggal Masuk',
        'Tanggal Selesai',
        'Status',
        'Nama Customer',
        'Telepon',
        'Jenis Perangkat',
        'Merek',
        'Model',
        'Serial Number',
        'Keluhan',
        'Diagnosis',
        'Penyebab Kerusakan',
        'Tindakan Perbaikan',
      ];
      const rows = [
        header,
        ...orders.map((o) => [
          o.serviceNumber,
          o.receivedDate,
          o.completedDate || '-',
          o.status,
          o.customerName,
          o.customerPhone,
          o.deviceType,
          o.brand,
          o.model,
          o.serialNumber || '-',
          o.complaint,
          o.diagnosisResult || '-',
          o.rootCause || '-',
          o.repairAction || '-',
        ]),
      ];

      const title = `Laporan Service Workshop (${new Date().toISOString().slice(0, 10)})`;
      const result = await exportReportToGoogleSheets(token, title, rows);
      setSheetUrl(result.spreadsheetUrl);
      setNotice('Laporan berhasil diekspor ke Google Sheets baru.');
      setConfirmSheetsOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengekspor laporan ke Google Sheets.',
      );
      setConfirmSheetsOpen(false);
    } finally {
      setExportingSheets(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Actions */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              Laporan &amp; Grafik Analitik Workshop
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Filter laporan bulanan, tahunan, merek, jenis perangkat, dan ekspor ke Excel, PDF, atau Google Sheets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={orders.length === 0}
              className="h-10 px-3.5 inline-flex items-center gap-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-40 transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={orders.length === 0}
              className="h-10 px-3.5 inline-flex items-center gap-2 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-40 transition-colors"
            >
              <FileText className="w-4 h-4" />
              <span>Export PDF</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmSheetsOpen(true)}
              disabled={orders.length === 0}
              className="h-10 px-3.5 inline-flex items-center gap-2 text-xs font-semibold bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors"
            >
              <Sheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Export ke Google Sheets</span>
            </button>
          </div>
        </div>

        {/* Multi-Filter Controls */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Tahun
            </label>
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="all">Semua Tahun</option>
              {(data?.availableYears || []).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Bulan
            </label>
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Dari Tanggal
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Perangkat
            </label>
            <select
              value={deviceType}
              onChange={(e) => setDeviceType(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="all">Semua Perangkat</option>
              {DEVICE_TYPES.map((dt) => (
                <option key={dt} value={dt}>
                  {dt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Merek
            </label>
            <select
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="all">Semua Merek</option>
              {(data?.availableBrands || []).map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <option value="all">Semua Status</option>
              {SERVICE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={handleResetFilters}
              className="w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-sm flex flex-wrap items-center justify-between gap-3">
          <span>{notice}</span>
          {sheetUrl && (
            <a
              href={sheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 underline"
            >
              <span>Buka Google Sheet</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      {/* 7 Analytical Charts */}
      {loading && !data ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 1. Service Masuk per Bulan */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
                1. Grafik Service Masuk per Bulan
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Volume unit diterima setiap bulan berdasarkan filter aktif
              </p>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.monthlyChart || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: tickColor }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickColor }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="jumlah" name="Jumlah Service" fill={isDark ? '#3b82f6' : '#0f172a'} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* 2. Service per Tahun */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
                2. Grafik Service per Tahun
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Perbandingan jumlah pekerjaan antar tahun
              </p>
              <div className="h-60">
                {(data?.yearlyChart || []).length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 dark:text-slate-500">
                    Tidak ada data pada filter ini.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data?.yearlyChart || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                      <XAxis dataKey="year" tick={{ fontSize: 11, fill: tickColor }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickColor }} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="jumlah" name="Total Service" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* 3. Service Berdasarkan Merek */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
                3. Grafik Service Berdasarkan Merek
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Distribusi unit service berdasarkan merek perangkat
              </p>
              <div className="h-60">
                {(data?.brandChart || []).length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 dark:text-slate-500">
                    Tidak ada data merek pada filter ini.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data?.brandChart || []} layout="vertical" margin={{ left: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: tickColor }} />
                      <YAxis dataKey="brand" type="category" width={90} tick={{ fontSize: 11, fill: labelTickColor }} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="jumlah" name="Unit" fill={isDark ? '#60a5fa' : '#0f172a'} radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* 4. Printer vs Mesin Stempel */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
                4. Perbandingan Printer vs Mesin Stempel
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Proporsi kategori perangkat yang ditangani teknisi
              </p>
              <div className="h-60">
                {(data?.deviceTypeChart || []).every((d) => d.value === 0) ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 dark:text-slate-500">
                    Belum ada data perangkat.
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
                        innerRadius={50}
                        outerRadius={82}
                        paddingAngle={4}
                      >
                        {(data?.deviceTypeChart || []).map((entry, idx) => (
                          <Cell key={entry.name} fill={pieColors[idx % pieColors.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: '12px', color: labelTickColor }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* 5. Selesai vs Belum Selesai */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
                5. Rasio Selesai vs Belum Selesai
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Perbandingan unit selesai/diambil terhadap unit masih diproses
              </p>
              <div className="h-60">
                {(data?.completionChart || []).every((d) => d.value === 0) ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 dark:text-slate-500">
                    Belum ada data status penyelesaian.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data?.completionChart || []}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={82}
                        paddingAngle={4}
                      >
                        {(data?.completionChart || []).map((entry, idx) => (
                          <Cell
                            key={entry.name}
                            fill={COMPLETION_COLORS[idx % COMPLETION_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: '12px', color: labelTickColor }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* 6. Kerusakan Paling Sering */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
                6. Kerusakan Paling Sering Terjadi
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Ringkasan penyebab kerusakan dan keluhan tersering
              </p>
              <div className="h-60">
                {(data?.topDamages || []).length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 dark:text-slate-500">
                    Belum ada catatan kerusakan pada periode ini.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data?.topDamages || []} layout="vertical" margin={{ left: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: tickColor }} />
                      <YAxis dataKey="issue" type="category" width={140} tick={{ fontSize: 10, fill: labelTickColor }} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="jumlah" name="Kasus" fill="#dc2626" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* 7. Sparepart Paling Sering Digunakan */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
              7. Sparepart Paling Sering Digunakan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Total kuantitas komponen yang tercatat pada order service sesuai filter
            </p>
            <div className="h-64">
              {(data?.topSpareparts || []).length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400 dark:text-slate-500">
                  Belum ada pemakaian sparepart tercatat pada periode filter ini.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.topSpareparts || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: labelTickColor }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickColor }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="totalQty" name="Jumlah Pemakaian" fill="#0284c7" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Filtered Data Preview Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Rincian Data Laporan ({orders.length} unit)
                </h3>
              </div>
            </div>

            {orders.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Tidak ada data service yang cocok dengan kombinasi filter yang dipilih.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-3 px-4">No. Service</th>
                      <th className="py-3 px-4">Tgl Masuk</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Unit</th>
                      <th className="py-3 px-4">Serial Number</th>
                      <th className="py-3 px-4">Diagnosis / Keluhan</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {orders.slice(0, 50).map((o) => (
                      <tr
                        key={o.id}
                        onClick={() => onOpenService(o.id)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {o.serviceNumber}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {o.receivedDate}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{o.customerName}</p>
                          <p className="text-slate-500 dark:text-slate-400 tabular-nums">{o.customerPhone}</p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {o.brand} {o.model}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400">{o.deviceType}</p>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                          {o.serialNumber || '-'}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                          {o.rootCause || o.diagnosisResult || o.complaint}
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge status={o.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <ConfirmModal
        open={confirmSheetsOpen}
        title="Ekspor Laporan ke Google Sheets"
        description={`Sistem akan membuat Google Spreadsheet baru di Google Drive Anda berisi ${orders.length} baris data laporan service sesuai filter aktif saat ini. Lanjutkan?`}
        confirmLabel="Buat Google Sheet"
        isLoading={exportingSheets}
        onConfirm={() => void handleConfirmExportSheets()}
        onCancel={() => setConfirmSheetsOpen(false)}
      />
    </div>
  );
}
