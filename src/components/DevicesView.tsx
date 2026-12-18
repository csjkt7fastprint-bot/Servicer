import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, History, Plus, Search, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { DEVICE_TYPES, type Customer, type Device } from '../lib/types.ts';
import { StatusBadge } from './StatusBadge.tsx';

export function DevicesView({
  onOpenService,
}: {
  onOpenService: (serviceId: number) => void;
}) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [query, setQuery] = useState('');
  const [deviceTypeFilter, setDeviceTypeFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [deviceType, setDeviceType] = useState('Printer');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [selectedHistory, setSelectedHistory] = useState<{
    device: Device;
    serviceHistory: Array<{
      id: number;
      serviceNumber: string;
      receivedDate: string;
      status: string;
      complaint: string;
      rootCause: string | null;
    }>;
    replacedSpareparts: Array<{
      serviceNumber: string;
      sparepartName: string;
      quantity: number;
      condition: string;
    }>;
  } | null>(null);

  const loadDevices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [devRes, custRes] = await Promise.all([
        authFetch(
          `/api/devices?q=${encodeURIComponent(query.trim())}&deviceType=${encodeURIComponent(deviceTypeFilter)}`,
        ),
        authFetch('/api/customers'),
      ]);
      if (!devRes.ok) throw new Error('Gagal memuat database unit.');
      const devJson = (await devRes.json()) as { devices?: Device[] };
      setDevices(devJson.devices || []);
      if (custRes.ok) {
        const custJson = (await custRes.json()) as { customers?: Customer[] };
        setCustomers(custJson.customers || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data unit.');
    } finally {
      setLoading(false);
    }
  }, [query, deviceTypeFilter]);

  useEffect(() => {
    const timer = setTimeout(() => void loadDevices(), 250);
    return () => clearTimeout(timer);
  }, [loadDevices]);

  const handleSaveDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch('/api/devices', {
        method: 'POST',
        body: JSON.stringify({
          customerId: Number(customerId),
          deviceType,
          brand,
          model,
          serialNumber: serialNumber.trim() || null,
          notes,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan unit.');
      setFormOpen(false);
      setBrand('');
      setModel('');
      setSerialNumber('');
      setNotes('');
      await loadDevices();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan unit.');
    } finally {
      setSaving(false);
    }
  };

  const handleInspectUnit = async (d: Device) => {
    if (!d.serialNumber) {
      setSelectedHistory({
        device: d,
        serviceHistory: [],
        replacedSpareparts: [],
      });
      return;
    }
    try {
      const res = await authFetch(
        `/api/devices/lookup?serial=${encodeURIComponent(d.serialNumber)}`,
      );
      if (res.ok) {
        const json = (await res.json()) as {
          found: boolean;
          serviceHistory?: Array<{
            id: number;
            serviceNumber: string;
            receivedDate: string;
            status: string;
            complaint: string;
            rootCause: string | null;
          }>;
          replacedSpareparts?: Array<{
            serviceNumber: string;
            sparepartName: string;
            quantity: number;
            condition: string;
          }>;
        };
        setSelectedHistory({
          device: d,
          serviceHistory: json.serviceHistory || [],
          replacedSpareparts: json.replacedSpareparts || [],
        });
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            Database Unit &amp; Serial Number
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Identitas unik per unit printer dan mesin stempel flash · Serial number duplikat ditolak otomatis
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari SN, merek, model..."
              className="w-full h-10 pl-9 pr-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
            />
          </div>
          <select
            value={deviceTypeFilter}
            onChange={(e) => setDeviceTypeFilter(e.target.value)}
            className="h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <option value="all">Semua Jenis</option>
            {DEVICE_TYPES.map((dt) => (
              <option key={dt} value={dt}>
                {dt}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setFormOpen((prev) => !prev)}
            className="h-10 px-4 inline-flex items-center gap-2 bg-slate-900 dark:bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Unit</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleSaveDevice}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Daftarkan Unit Baru
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Pemilik (Customer) *
              </label>
              <select
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="">-- Pilih customer --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Jenis Perangkat *
              </label>
              <select
                value={deviceType}
                onChange={(e) => setDeviceType(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {DEVICE_TYPES.map((dt) => (
                  <option key={dt} value={dt}>
                    {dt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Serial Number (Kosongkan jika tidak terbaca)
              </label>
              <input
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="Nomor seri unik..."
                className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Merek *
              </label>
              <input
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Model / Tipe *
              </label>
              <input
                type="text"
                required
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Catatan Unit
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="h-10 px-4 text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Unit'}
            </button>
          </div>
        </form>
      )}

      {selectedHistory && (
        <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                {selectedHistory.device.deviceCode} · SN:{' '}
                {selectedHistory.device.serialNumber || 'Tidak terbaca'}
              </p>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {selectedHistory.device.deviceType} — {selectedHistory.device.brand}{' '}
                {selectedHistory.device.model}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedHistory(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {selectedHistory.serviceHistory.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Riwayat service terperinci tersedia untuk unit dengan serial number terdaftar.
            </p>
          ) : (
            <div className="space-y-2">
              {selectedHistory.serviceHistory.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onOpenService(h.id)}
                  className="w-full text-left p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {h.serviceNumber}
                    </span>{' '}
                    <span className="text-slate-500 dark:text-slate-400">({h.receivedDate})</span>
                    <p className="text-slate-700 dark:text-slate-300 mt-0.5">
                      {h.rootCause || h.complaint}
                    </p>
                  </div>
                  <StatusBadge status={h.status} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading && devices.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Memuat database unit...
          </div>
        ) : devices.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Belum ada unit terdaftar.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">Unit ID</th>
                    <th className="py-3 px-4">Jenis</th>
                    <th className="py-3 px-4">Merek &amp; Model</th>
                    <th className="py-3 px-4">Serial Number</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Masuk Pertama</th>
                    <th className="py-3 px-4 text-right">Riwayat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {devices.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                        {d.deviceCode}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-800 dark:text-slate-200">
                        {d.deviceType}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                        {d.brand} {d.model}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">
                        {d.serialNumber || (
                          <span className="text-slate-400 dark:text-slate-500 italic">Tidak terbaca</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{d.customerName}</p>
                        <p className="text-slate-500 dark:text-slate-400 tabular-nums">{d.customerPhone}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        {d.firstEntryDate}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void handleInspectUnit(d)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 tabular-nums"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>{d.serviceCount || 0}x Service</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {devices.map((d) => (
                <div key={d.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {d.deviceCode} · {d.deviceType}
                      </p>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {d.brand} {d.model}
                      </p>
                      <p className="font-mono text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        SN: {d.serialNumber || 'Tidak terbaca'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleInspectUnit(d)}
                      className="px-2.5 py-1 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg tabular-nums"
                    >
                      {d.serviceCount || 0}x
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pemilik: {d.customerName} · Masuk pertama {d.firstEntryDate}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
