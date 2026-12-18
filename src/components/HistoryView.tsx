import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  DEVICE_TYPES,
  SERVICE_STATUSES,
  type ServiceOrderSummary,
} from '../lib/types.ts';
import { FeedbackBadge, StatusBadge } from './StatusBadge.tsx';

export function HistoryView({
  onOpenService,
  mode = 'history',
}: {
  onOpenService: (serviceId: number) => void;
  mode?: 'history' | 'tracking';
}) {
  const [services, setServices] = useState<ServiceOrderSummary[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [deviceType, setDeviceType] = useState('all');
  const [year, setYear] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadServices = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        q: q.trim(),
        status,
        deviceType,
        year,
        page: String(page),
        limit: '12',
      });
      const res = await authFetch(`/api/services?${params.toString()}`);
      if (res.ok) {
        const json = (await res.json()) as {
          services?: ServiceOrderSummary[];
          total?: number;
          totalPages?: number;
        };
        setServices(json.services || []);
        setTotal(json.total || 0);
        setTotalPages(json.totalPages || 1);
      }
    } finally {
      setLoading(false);
    }
  }, [q, status, deviceType, year, page]);

  useEffect(() => {
    const timer = setTimeout(() => void loadServices(), 250);
    return () => clearTimeout(timer);
  }, [loadServices]);

  const currentYear = new Date().getFullYear();
  const yearOptions = [currentYear, currentYear - 1, currentYear - 2, currentYear - 3];

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            {mode === 'tracking'
              ? 'Tracking Proses Service & Timeline'
              : 'Riwayat Service Lengkap'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {mode === 'tracking'
              ? 'Pilih nomor service untuk memperbarui status pengerjaan, diagnosis, atau melihat timeline aktivitas.'
              : 'Cari berdasarkan nomor service, nama customer, telepon, serial number, merek, atau model unit.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="sm:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="No. service, customer, HP, SN, merek, model..."
              className="w-full h-10 pl-9 pr-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <option value="all">Semua Status</option>
            {SERVICE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={deviceType}
            onChange={(e) => {
              setDeviceType(e.target.value);
              setPage(1);
            }}
            className="h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <option value="all">Semua Perangkat</option>
            {DEVICE_TYPES.map((dt) => (
              <option key={dt} value={dt}>
                {dt}
              </option>
            ))}
          </select>

          <select
            value={year}
            onChange={(e) => {
              setYear(e.target.value);
              setPage(1);
            }}
            className="h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <option value="all">Semua Tahun</option>
            {yearOptions.map((y) => (
              <option key={y} value={String(y)}>
                Tahun {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading && services.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Memuat data service...
          </div>
        ) : services.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Tidak ditemukan data service yang sesuai dengan filter.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">No. Service</th>
                    <th className="py-3 px-4">Tgl Masuk</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Unit &amp; Merek</th>
                    <th className="py-3 px-4">Serial Number</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Respon WA</th>
                    <th className="py-3 px-4 text-right">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {services.map((s) => (
                    <tr
                      key={s.id}
                      onClick={() => onOpenService(s.id)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {s.serviceNumber}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {s.receivedDate}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {s.customerName}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                          {s.customerPhone}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {s.brand} {s.model}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400">{s.deviceType}</p>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                        {s.serialNumber || '-'}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={s.status} />
                      </td>
                      <td className="py-3 px-4">
                        <FeedbackBadge feedback={s.customerFeedback} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <ArrowRight className="w-4 h-4 text-slate-400 inline" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Cards */}
            <div className="lg:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {services.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onOpenService(s.id)}
                  className="w-full text-left p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                      {s.serviceNumber}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={s.status} />
                      {s.customerFeedback && <FeedbackBadge feedback={s.customerFeedback} />}
                    </div>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {s.customerName} — {s.brand} {s.model}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                    {s.complaint}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>
                      Masuk: {s.receivedDate} · SN: {s.serialNumber || 'Tidak terbaca'}
                    </span>
                    {s.completedDate && <span>Selesai: {s.completedDate}</span>}
                  </div>
                </button>
              ))}
            </div>

            {/* Pagination */}
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span className="tabular-nums">
                Total {total} data · Halaman {page} dari {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-8 px-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md disabled:opacity-40 inline-flex items-center"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 px-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md disabled:opacity-40 inline-flex items-center"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
