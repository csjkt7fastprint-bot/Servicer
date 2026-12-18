import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Edit3,
  Eye,
  MapPin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { Customer, Device } from '../lib/types.ts';
import { ConfirmModal } from './ConfirmModal.tsx';
import { StatusBadge } from './StatusBadge.tsx';

interface CustomerDetail {
  customer: Customer;
  devices: Device[];
  serviceHistory: Array<{
    id: number;
    serviceNumber: string;
    receivedDate: string;
    completedDate: string | null;
    status: string;
    complaint: string;
    deviceType: string;
    brand: string;
    model: string;
    serialNumber: string | null;
  }>;
}

export function CustomersView({
  onOpenService,
}: {
  onOpenService: (serviceId: number) => void;
}) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [geocodingId, setGeocodingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(
        `/api/customers?q=${encodeURIComponent(query.trim())}`,
      );
      if (!res.ok) throw new Error('Gagal memuat data customer.');
      const json = (await res.json()) as { customers?: Customer[] };
      setCustomers(json.customers || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat customer.');
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const timer = setTimeout(() => void loadCustomers(), 250);
    return () => clearTimeout(timer);
  }, [loadCustomers]);

  const openCreate = () => {
    setEditingCustomer(null);
    setName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditingCustomer(c);
    setName(c.name);
    setPhone(c.phone);
    setEmail(c.email || '');
    setAddress(c.address || '');
    setNotes(c.notes || '');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const url = editingCustomer
        ? `/api/customers/${editingCustomer.id}`
        : '/api/customers';
      const res = await authFetch(url, {
        method: editingCustomer ? 'PUT' : 'POST',
        body: JSON.stringify({ name, phone, email, address, notes }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan customer.');
      setFormOpen(false);
      await loadCustomers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan customer.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenDetail = async (id: number) => {
    setError(null);
    try {
      const res = await authFetch(`/api/customers/${id}`);
      const json = (await res.json()) as CustomerDetail & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal memuat detail.');
      setDetail(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat detail.');
    }
  };

  const handleGeocodeCustomer = async (c: Customer) => {
    if (!c.address) {
      setError('Alamat customer belum diisi untuk dipetakan.');
      return;
    }
    setGeocodingId(c.id);
    setError(null);
    try {
      const res = await authFetch('/api/maps/geocode', {
        method: 'POST',
        body: JSON.stringify({ address: c.address, customerId: c.id }),
      });
      const json = (await res.json()) as { error?: string; status?: string };
      if (res.status === 429 || json.status === 'RESOURCE_EXHAUSTED') {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      if (!res.ok) throw new Error(json.error || 'Gagal memetakan alamat.');
      await loadCustomers();
      if (detail?.customer.id === c.id) {
        await handleOpenDetail(c.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal geocoding alamat.');
    } finally {
      setGeocodingId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await authFetch(`/api/customers/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus customer.');
      setDeleteTarget(null);
      if (detail?.customer.id === deleteTarget.id) setDetail(null);
      await loadCustomers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus customer.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Search */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            Database Customer
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola profil customer, seluruh unit yang dimiliki, serta koordinat lokasi Google Maps
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama, telepon, kode..."
              className="w-full h-10 pl-9 pr-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="h-10 px-4 inline-flex items-center gap-2 bg-slate-900 dark:bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Customer</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Create/Edit Modal Form */}
      {formOpen && (
        <form
          onSubmit={handleSave}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingCustomer ? `Edit Customer (${editingCustomer.customerCode})` : 'Tambah Customer Baru'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nama Customer *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nomor Telepon *
              </label>
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Alamat
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Catatan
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
              {saving ? 'Menyimpan...' : 'Simpan Customer'}
            </button>
          </div>
        </form>
      )}

      {/* Customer Detail Drawer / Card */}
      {detail && (
        <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                {detail.customer.customerCode}
              </p>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {detail.customer.name}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                {detail.customer.phone}
                {detail.customer.email ? ` · ${detail.customer.email}` : ''}
                {detail.customer.address ? ` · ${detail.customer.address}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDetail(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4">
              <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 mb-3">
                Unit Terdaftar ({detail.devices.length})
              </h4>
              {detail.devices.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">Belum ada unit terdaftar.</p>
              ) : (
                <div className="space-y-2">
                  {detail.devices.map((d) => (
                    <div
                      key={d.id}
                      className="p-2.5 rounded bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700 text-xs flex items-center justify-between"
                    >
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {d.deviceType} — {d.brand} {d.model}
                        </p>
                        <p className="font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          {d.deviceCode} · SN: {d.serialNumber || 'Tidak terbaca'}
                        </p>
                      </div>
                      <span className="text-slate-400 dark:text-slate-500 tabular-nums">
                        {d.firstEntryDate}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4">
              <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 mb-3">
                Riwayat Service Customer ({detail.serviceHistory.length})
              </h4>
              {detail.serviceHistory.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">Belum ada riwayat service.</p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {detail.serviceHistory.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => onOpenService(h.id)}
                      className="w-full text-left p-2.5 rounded bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-100 dark:border-slate-700 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {h.serviceNumber} · {h.receivedDate}
                        </p>
                        <p className="text-slate-700 dark:text-slate-300 truncate">
                          {h.brand} {h.model} — {h.complaint}
                        </p>
                      </div>
                      <StatusBadge status={h.status} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Desktop Table & Mobile Cards */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading && customers.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Memuat data customer...
          </div>
        ) : customers.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
              Belum ada data customer yang cocok.
            </p>
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg"
            >
              Tambah Customer Pertama
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Nama Customer</th>
                    <th className="py-3 px-4">Kontak</th>
                    <th className="py-3 px-4">Alamat &amp; Peta</th>
                    <th className="py-3 px-4 text-right">Unit</th>
                    <th className="py-3 px-4 text-right">Service</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {customers.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                        {c.customerCode}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{c.name}</p>
                        {c.notes && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                            {c.notes}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                        <p className="tabular-nums">{c.phone}</p>
                        {c.email && <p className="text-slate-500 dark:text-slate-400">{c.email}</p>}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 max-w-xs">
                        <p className="truncate">{c.address || '-'}</p>
                        {c.lat !== null && c.lng !== null ? (
                          <span className="text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                            Terpetakan ({c.lat.toFixed(3)}, {c.lng.toFixed(3)})
                          </span>
                        ) : (
                          c.address && (
                            <button
                              type="button"
                              onClick={() => void handleGeocodeCustomer(c)}
                              disabled={geocodingId === c.id}
                              className="text-[11px] text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 mt-0.5"
                            >
                              <MapPin className="w-3 h-3" />
                              <span>
                                {geocodingId === c.id ? 'Memetakan...' : 'Petakan ke Maps'}
                              </span>
                            </button>
                          )
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {c.deviceCount || 0}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {c.serviceCount || 0}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleOpenDetail(c.id)}
                            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Lihat Detail"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Edit"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            className="p-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                            title="Hapus"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {customers.map((c) => (
                <div key={c.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {c.customerCode}
                      </p>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{c.name}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">{c.phone}</p>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {c.deviceCount || 0} unit · {c.serviceCount || 0} service
                    </span>
                  </div>
                  {c.address && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">{c.address}</p>
                  )}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleOpenDetail(c.id)}
                      className="flex-1 h-9 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg"
                    >
                      Detail &amp; Riwayat
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="h-9 px-3 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(c)}
                      className="h-9 px-3 text-xs font-medium border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded-lg"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <ConfirmModal
        open={deleteTarget !== null}
        title="Hapus Data Customer?"
        description={`Customer "${deleteTarget?.name || ''}" akan dihapus. Sistem otomatis menolak penghapusan jika customer masih memiliki unit atau riwayat service.`}
        confirmLabel="Hapus Customer"
        variant="danger"
        isLoading={deleting}
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
