import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Edit3, Package, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { Sparepart } from '../lib/types.ts';
import { formatDateTimeId, formatRupiah } from './StatusBadge.tsx';

interface StockAuditRow {
  id: number;
  partCode: string;
  sparepartName: string;
  delta: number;
  previousQty: number;
  newQty: number;
  reason: string;
  actorName: string;
  createdAt: string;
}

export function SparepartsView() {
  const [spareparts, setSpareparts] = useState<Sparepart[]>([]);
  const [audits, setAudits] = useState<StockAuditRow[]>([]);
  const [tab, setTab] = useState<'catalog' | 'audits'>('catalog');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Sparepart | null>(null);
  const [partCode, setPartCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [compatibility, setCompatibility] = useState('');
  const [stockEnabled, setStockEnabled] = useState(true);
  const [stockQty, setStockQty] = useState(0);
  const [price, setPrice] = useState(0);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [adjustTarget, setAdjustTarget] = useState<Sparepart | null>(null);
  const [adjustDelta, setAdjustDelta] = useState<number>(1);
  const [adjustReason, setAdjustReason] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [spRes, audRes] = await Promise.all([
        authFetch(`/api/spareparts?q=${encodeURIComponent(query.trim())}`),
        authFetch('/api/spareparts/audits'),
      ]);
      if (!spRes.ok) throw new Error('Gagal memuat daftar sparepart.');
      const spJson = (await spRes.json()) as { spareparts?: Sparepart[] };
      setSpareparts(spJson.spareparts || []);
      if (audRes.ok) {
        const audJson = (await audRes.json()) as { audits?: StockAuditRow[] };
        setAudits(audJson.audits || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat sparepart.');
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const timer = setTimeout(() => void loadData(), 250);
    return () => clearTimeout(timer);
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setPartCode('');
    setName('');
    setCategory('');
    setBrand('');
    setCompatibility('');
    setStockEnabled(true);
    setStockQty(0);
    setPrice(0);
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (sp: Sparepart) => {
    setEditing(sp);
    setPartCode(sp.partCode);
    setName(sp.name);
    setCategory(sp.category);
    setBrand(sp.brand || '');
    setCompatibility(sp.compatibility || '');
    setStockEnabled(sp.stockEnabled);
    setStockQty(sp.stockQty);
    setPrice(sp.price);
    setNotes(sp.notes || '');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const url = editing ? `/api/spareparts/${editing.id}` : '/api/spareparts';
      const res = await authFetch(url, {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify({
          partCode,
          name,
          category,
          brand,
          compatibility,
          stockEnabled,
          stockQty,
          price,
          notes,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan sparepart.');
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan sparepart.');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setAdjusting(true);
    setError(null);
    try {
      const res = await authFetch(`/api/spareparts/${adjustTarget.id}/adjust-stock`, {
        method: 'PATCH',
        body: JSON.stringify({
          delta: adjustDelta,
          reason: adjustReason,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal mengoreksi stok.');
      setAdjustTarget(null);
      setAdjustReason('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengoreksi stok.');
    } finally {
      setAdjusting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            Pengelolaan Sparepart &amp; Stok
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Master sparepart printer &amp; mesin stempel dengan pelacakan stok opsional dan log audit
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('catalog')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                tab === 'catalog'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Daftar Sparepart
            </button>
            <button
              type="button"
              onClick={() => setTab('audits')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                tab === 'audits'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Audit Stok ({audits.length})
            </button>
          </div>

          <button
            type="button"
            onClick={openCreate}
            className="h-10 px-4 inline-flex items-center gap-2 bg-slate-900 dark:bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Sparepart</span>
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
          onSubmit={handleSave}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {editing ? `Edit Sparepart (${editing.partCode})` : 'Tambah Sparepart Baru'}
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
            {!editing && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Kode Part (Otomatis jika kosong)
                </label>
                <input
                  type="text"
                  value={partCode}
                  onChange={(e) => setPartCode(e.target.value)}
                  placeholder="Contoh: PRT-0001"
                  className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nama Sparepart *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Printhead Epson L3210, Lampu Xenon Flash"
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Kategori *
              </label>
              <input
                type="text"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Printhead / Roller / Lampu Flash / IC"
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Merek
              </label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tipe / Kompatibilitas
              </label>
              <input
                type="text"
                value={compatibility}
                onChange={(e) => setCompatibility(e.target.value)}
                placeholder="L3110 / L3210 / Mesin Stempel 200W"
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Harga Satuan (Rp)
              </label>
              <input
                type="number"
                min={0}
                value={price}
                onChange={(e) => setPrice(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg tabular-nums"
              />
            </div>
            {!editing && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Stok Awal
                </label>
                <input
                  type="number"
                  min={0}
                  value={stockQty}
                  onChange={(e) => setStockQty(Number(e.target.value))}
                  disabled={!stockEnabled}
                  className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg tabular-nums disabled:bg-slate-100 dark:disabled:bg-slate-800/50"
                />
              </div>
            )}
            <div className="flex items-center pt-5">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stockEnabled}
                  onChange={(e) => setStockEnabled(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 dark:bg-slate-800"
                />
                <span>Aktifkan pelacakan stok otomatis</span>
              </label>
            </div>
            <div className="md:col-span-3">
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
              className="h-10 px-4 text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Sparepart'}
            </button>
          </div>
        </form>
      )}

      {/* Manual Stock Correction Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleAdjustStock}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Koreksi Stok: {adjustTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Stok saat ini: <strong className="tabular-nums text-slate-800 dark:text-slate-200">{adjustTarget.stockQty} pcs</strong>. Gunakan angka positif (+) untuk penambahan atau negatif (-) untuk pengurangan.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Perubahan Jumlah (Delta) *
              </label>
              <input
                type="number"
                required
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Alasan Koreksi (Audit) *
              </label>
              <input
                type="text"
                required
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="Restock supplier / Koreksi opname"
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="h-9 px-4 text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={adjusting || adjustDelta === 0}
                className="h-9 px-4 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg disabled:opacity-50"
              >
                {adjusting ? 'Menyimpan...' : 'Simpan Koreksi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {tab === 'catalog' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800">
            <div className="relative max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari kode part, nama, kompatibilitas..."
                className="w-full h-10 pl-9 pr-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          {loading && spareparts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Memuat sparepart...</div>
          ) : spareparts.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Belum ada data sparepart.
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-3 px-4">Kode Part</th>
                      <th className="py-3 px-4">Nama &amp; Kategori</th>
                      <th className="py-3 px-4">Merek &amp; Kompatibilitas</th>
                      <th className="py-3 px-4 text-right">Harga</th>
                      <th className="py-3 px-4 text-right">Stok</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {spareparts.map((sp) => (
                      <tr key={sp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                          {sp.partCode}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{sp.name}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{sp.category}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          <p>{sp.brand || '-'}</p>
                          <p className="text-slate-400 dark:text-slate-500">{sp.compatibility || '-'}</p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {sp.price > 0 ? formatRupiah(sp.price) : '-'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {sp.stockEnabled ? (
                            <span
                              className={`font-mono text-xs font-semibold tabular-nums ${
                                sp.stockQty <= 2 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {sp.stockQty} pcs
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">Non-stok</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {sp.stockEnabled && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustTarget(sp);
                                  setAdjustDelta(1);
                                }}
                                className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center gap-1"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                <span>Koreksi</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(sp)}
                              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Edit"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {spareparts.map((sp) => (
                  <div key={sp.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {sp.partCode} · {sp.category}
                        </p>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{sp.name}</p>
                      </div>
                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {sp.stockEnabled ? `${sp.stockQty} pcs` : 'Non-stok'}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      {sp.stockEnabled && (
                        <button
                          type="button"
                          onClick={() => setAdjustTarget(sp)}
                          className="flex-1 h-9 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg"
                        >
                          Koreksi Stok
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(sp)}
                        className="h-9 px-3 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg"
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {audits.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              <Package className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
              Belum ada transaksi audit stok.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {audits.map((a) => (
                <div
                  key={a.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      <span className="font-mono">{a.partCode}</span> · {a.sparepartName}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300 mt-0.5">{a.reason}</p>
                    <p className="text-slate-400 dark:text-slate-500 mt-0.5">
                      Oleh {a.actorName} · {formatDateTimeId(a.createdAt)}
                    </p>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <p
                      className={`font-bold ${
                        a.delta >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {a.delta >= 0 ? `+${a.delta}` : a.delta} pcs
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      {a.previousQty} → {a.newQty}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
