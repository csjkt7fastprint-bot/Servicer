import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  History,
  MapPin,
  Search,
  Sparkles,
  UserPlus,
  Wrench,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { DEVICE_TYPES, type AppUser, type Customer } from '../lib/types.ts';
import { StatusBadge } from './StatusBadge.tsx';

interface SerialLookupResult {
  found: boolean;
  device?: {
    id: number;
    deviceCode: string;
    customerId: number;
    deviceType: string;
    brand: string;
    model: string;
    serialNumber: string | null;
    firstEntryDate: string;
  };
  customer?: Customer | null;
  serviceHistory?: Array<{
    id: number;
    serviceNumber: string;
    receivedDate: string;
    completedDate: string | null;
    status: string;
    complaint: string;
    diagnosisResult: string | null;
    rootCause: string | null;
    repairAction: string | null;
  }>;
  replacedSpareparts?: Array<{
    serviceNumber: string;
    sparepartName: string;
    partCode: string;
    quantity: number;
    condition: string;
  }>;
}

interface PhotoAnalysis {
  summary: string;
  visibleDamage: string[];
  suspectedComponents: string[];
  recommendedChecks: string[];
  severity: string;
}

export function ServiceIntakeView({
  onCreated,
}: {
  onCreated: (serviceOrderId: number) => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [receivedDate, setReceivedDate] = useState(today);
  const [nextServiceNumber, setNextServiceNumber] = useState('SRV-2026-0001');

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [technicians, setTechnicians] = useState<AppUser[]>([]);
  const [customerMode, setCustomerMode] = useState<'existing' | 'new'>('new');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerLat, setCustomerLat] = useState<number | null>(null);
  const [customerLng, setCustomerLng] = useState<number | null>(null);
  const [geocoding, setGeocoding] = useState(false);

  const [deviceType, setDeviceType] = useState<string>('Printer');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [serialUnreadable, setSerialUnreadable] = useState(false);
  const [linkedDeviceId, setLinkedDeviceId] = useState<number | null>(null);
  const [lookupResult, setLookupResult] = useState<SerialLookupResult | null>(null);
  const [checkingSerial, setCheckingSerial] = useState(false);

  const [accessories, setAccessories] = useState('');
  const [physicalCondition, setPhysicalCondition] = useState('');
  const [complaint, setComplaint] = useState('');
  const [intakeNotes, setIntakeNotes] = useState('');
  const [priority, setPriority] = useState('Normal');
  const [assignedTechnicianId, setAssignedTechnicianId] = useState<string>('');

  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [photoMimeType, setPhotoMimeType] = useState<string>('');
  const [photoAnalysis, setPhotoAnalysis] = useState<PhotoAnalysis | null>(null);
  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const year = receivedDate.slice(0, 4) || String(new Date().getFullYear());
    authFetch(`/api/services/next-number?year=${encodeURIComponent(year)}`)
      .then((r) => r.json())
      .then((d: { nextServiceNumber?: string }) => {
        if (d.nextServiceNumber) setNextServiceNumber(d.nextServiceNumber);
      })
      .catch(() => {});
  }, [receivedDate]);

  useEffect(() => {
    Promise.all([
      authFetch('/api/customers').then((r) => r.json()),
      authFetch('/api/users').then((r) => r.json()),
    ])
      .then(([cData, uData]) => {
        setCustomers((cData as { customers?: Customer[] }).customers || []);
        setTechnicians((uData as { users?: AppUser[] }).users || []);
      })
      .catch(() => {});
  }, []);

  // Automatic Serial Number Lookup
  useEffect(() => {
    if (serialUnreadable) {
      setLookupResult(null);
      setLinkedDeviceId(null);
      return;
    }
    const trimmed = serialNumber.trim();
    if (trimmed.length < 3) {
      setLookupResult(null);
      setLinkedDeviceId(null);
      return;
    }

    const timer = setTimeout(async () => {
      setCheckingSerial(true);
      try {
        const res = await authFetch(
          `/api/devices/lookup?serial=${encodeURIComponent(trimmed)}`,
        );
        if (res.ok) {
          const data = (await res.json()) as SerialLookupResult;
          setLookupResult(data);
        }
      } catch {
        // ignore transient lookup failure
      } finally {
        setCheckingSerial(false);
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [serialNumber, serialUnreadable]);

  const handleUseExistingUnit = () => {
    if (!lookupResult?.found || !lookupResult.device) return;
    const d = lookupResult.device;
    setLinkedDeviceId(d.id);
    setDeviceType(d.deviceType);
    setBrand(d.brand);
    setModel(d.model);
    if (lookupResult.customer) {
      setCustomerMode('existing');
      setSelectedCustomerId(String(lookupResult.customer.id));
    }
  };

  const handleGeocodeAddress = async () => {
    if (!customerAddress.trim()) return;
    setGeocoding(true);
    setError(null);
    try {
      const res = await authFetch('/api/maps/geocode', {
        method: 'POST',
        body: JSON.stringify({ address: customerAddress }),
      });
      const json = (await res.json()) as {
        lat?: number;
        lng?: number;
        formattedAddress?: string;
        error?: string;
        status?: string;
      };
      if (res.status === 429 || json.status === 'RESOURCE_EXHAUSTED') {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      if (!res.ok) throw new Error(json.error || 'Gagal mencari koordinat.');
      if (typeof json.lat === 'number' && typeof json.lng === 'number') {
        setCustomerLat(json.lat);
        setCustomerLng(json.lng);
        if (json.formattedAddress) setCustomerAddress(json.formattedAddress);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal geocoding alamat.');
    } finally {
      setGeocoding(false);
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Ukuran foto maksimal 4MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setPhotoDataUrl(dataUrl);
      setPhotoMimeType(file.type || 'image/jpeg');
      setPhotoAnalysis(null);
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzePhoto = async () => {
    if (!photoDataUrl) return;
    setAnalyzingPhoto(true);
    setError(null);
    try {
      const res = await authFetch('/api/ai/analyze-photo', {
        method: 'POST',
        body: JSON.stringify({
          dataUrl: photoDataUrl,
          stage: 'Penerimaan',
          deviceType,
          brand,
          model,
          complaint,
        }),
      });
      const json = (await res.json()) as { analysis?: PhotoAnalysis; error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menganalisis foto.');
      setPhotoAnalysis(json.analysis || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menganalisis foto.');
    } finally {
      setAnalyzingPhoto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (customerMode === 'existing' && !selectedCustomerId) {
      setError('Silakan pilih customer dari daftar.');
      return;
    }
    if (customerMode === 'new' && (!customerName.trim() || !customerPhone.trim())) {
      setError('Nama dan nomor telepon customer wajib diisi.');
      return;
    }
    if (!brand.trim() || !model.trim() || !complaint.trim()) {
      setError('Merek, model unit, dan keluhan customer wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authFetch('/api/services', {
        method: 'POST',
        body: JSON.stringify({
          receivedDate,
          customerId: customerMode === 'existing' ? Number(selectedCustomerId) : undefined,
          customerName: customerMode === 'new' ? customerName : undefined,
          customerPhone: customerMode === 'new' ? customerPhone : undefined,
          customerEmail: customerMode === 'new' ? customerEmail : undefined,
          customerAddress: customerMode === 'new' ? customerAddress : undefined,
          customerLat: customerMode === 'new' ? customerLat : undefined,
          customerLng: customerMode === 'new' ? customerLng : undefined,
          deviceId: linkedDeviceId || undefined,
          deviceType,
          brand,
          model,
          serialNumber: serialUnreadable ? null : serialNumber.trim() || null,
          accessories,
          physicalCondition,
          complaint,
          intakeNotes,
          priority,
          assignedTechnicianId: assignedTechnicianId
            ? Number(assignedTechnicianId)
            : null,
          intakePhoto: photoDataUrl
            ? {
                dataUrl: photoDataUrl,
                mimeType: photoMimeType || 'image/jpeg',
                caption: 'Foto penerimaan unit',
                aiAnalysis: photoAnalysis ? JSON.stringify(photoAnalysis) : undefined,
              }
            : null,
        }),
      });
      const json = (await res.json()) as {
        serviceOrder?: { id: number };
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan service masuk.');
      if (json.serviceOrder?.id) {
        onCreated(json.serviceOrder.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data service.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-5xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Penerimaan Unit Service Masuk
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Nomor service unik dibuat otomatis dan serial number diperiksa terhadap database riwayat unit.
          </p>
        </div>
        <div className="bg-slate-900 dark:bg-slate-800 border border-slate-800 dark:border-slate-700 text-white px-4 py-2.5 rounded-lg shrink-0">
          <p className="text-[11px] text-slate-300">Nomor Service Otomatis</p>
          <p className="font-mono text-base font-semibold tabular-nums">
            {nextServiceNumber}
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Section 1: Serial Number & Unit Lookup */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              1. Identitas Unit &amp; Pengecekan Serial Number
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Masukkan serial number untuk mendeteksi apakah unit pernah masuk service sebelumnya
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={serialUnreadable}
              onChange={(e) => setSerialUnreadable(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-slate-900 dark:bg-slate-800"
            />
            <span>SN Kosong / Tidak Terbaca</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Serial Number
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                disabled={serialUnreadable}
                value={serialUnreadable ? '' : serialNumber}
                onChange={(e) => {
                  setSerialNumber(e.target.value);
                  setLinkedDeviceId(null);
                }}
                placeholder={
                  serialUnreadable
                    ? 'Serial number ditandai tidak terbaca'
                    : 'Ketik atau scan serial number unit...'
                }
                className="w-full h-10 pl-10 pr-4 text-sm font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 dark:disabled:bg-slate-800/50 disabled:text-slate-400"
              />
            </div>
            {checkingSerial && (
              <p className="text-xs text-blue-600 dark:text-blue-400 mt-1.5">
                Mencari serial number di database unit...
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Tanggal Penerimaan
            </label>
            <input
              type="date"
              required
              value={receivedDate}
              onChange={(e) => setReceivedDate(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* Serial Number Found Alert */}
        {lookupResult?.found && lookupResult.device && (
          <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <History className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Unit Terdaftar: {lookupResult.device.brand} {lookupResult.device.model} (
                    {lookupResult.device.deviceCode})
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Pemilik tercatat: {lookupResult.customer?.name || '-'} ·{' '}
                    {lookupResult.customer?.phone || '-'} · Pertama masuk{' '}
                    {lookupResult.device.firstEntryDate}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleUseExistingUnit}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                  linkedDeviceId === lookupResult.device.id
                    ? 'bg-emerald-700 text-white'
                    : 'bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500'
                }`}
              >
                {linkedDeviceId === lookupResult.device.id
                  ? 'Unit Terhubung ke Form'
                  : 'Gunakan Unit & Riwayat Ini'}
              </button>
            </div>

            {lookupResult.serviceHistory && lookupResult.serviceHistory.length > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-lg border border-blue-100 dark:border-blue-900 p-3 space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Riwayat Kerusakan &amp; Perbaikan Sebelumnya ({lookupResult.serviceHistory.length}x):
                </p>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {lookupResult.serviceHistory.map((h) => (
                    <div
                      key={h.id}
                      className="text-xs flex flex-wrap items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-0"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {h.serviceNumber}
                        </span>{' '}
                        <span className="text-slate-500 dark:text-slate-400">({h.receivedDate})</span>:{' '}
                        <span className="text-slate-700 dark:text-slate-300">
                          {h.rootCause || h.diagnosisResult || h.complaint}
                        </span>
                      </div>
                      <StatusBadge status={h.status} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {lookupResult.replacedSpareparts && lookupResult.replacedSpareparts.length > 0 && (
              <div className="text-xs text-slate-700 dark:text-slate-300">
                <span className="font-semibold">Sparepart pernah diganti/diperiksa: </span>
                {lookupResult.replacedSpareparts
                  .map((sp) => `${sp.sparepartName} (${sp.quantity}x - ${sp.condition})`)
                  .join(', ')}
              </div>
            )}
          </div>
        )}

        {lookupResult && !lookupResult.found && serialNumber.trim().length >= 3 && !serialUnreadable && (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Serial number belum terdaftar. Data unit baru akan otomatis dibuat saat form disimpan.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Jenis Perangkat *
            </label>
            <select
              value={deviceType}
              onChange={(e) => setDeviceType(e.target.value)}
              disabled={linkedDeviceId !== null}
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 dark:disabled:bg-slate-800/50"
            >
              {DEVICE_TYPES.map((dt) => (
                <option key={dt} value={dt}>
                  {dt}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Merek *
            </label>
            <input
              type="text"
              required
              disabled={linkedDeviceId !== null}
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Contoh: Epson, Canon, Brother, Flash Stamp"
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 dark:disabled:bg-slate-800/50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Model / Tipe *
            </label>
            <input
              type="text"
              required
              disabled={linkedDeviceId !== null}
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Contoh: L3210, G2010, FS-200"
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 dark:disabled:bg-slate-800/50"
            />
          </div>
        </div>
      </div>

      {/* Section 2: Customer */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              2. Data Customer
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pilih customer yang sudah ada atau daftarkan customer baru
            </p>
          </div>

          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setCustomerMode('new')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                customerMode === 'new'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Customer Baru
            </button>
            <button
              type="button"
              onClick={() => setCustomerMode('existing')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                customerMode === 'existing'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Pilih Terdaftar ({customers.length})
            </button>
          </div>
        </div>

        {customerMode === 'existing' ? (
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Pilih Customer *
            </label>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">-- Pilih customer --</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.phone}) — {c.customerCode}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Nama Customer *
              </label>
              <div className="relative">
                <UserPlus className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  required={customerMode === 'new'}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nama lengkap / Nama toko / Perusahaan"
                  className="w-full h-10 pl-9 pr-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Nomor Telepon / WhatsApp *
              </label>
              <input
                type="text"
                required={customerMode === 'new'}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="08xxxxxxxxxx"
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Email Customer (untuk notifikasi Gmail)
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="customer@email.com"
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Alamat Customer
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Alamat lengkap customer"
                  className="flex-1 h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => void handleGeocodeAddress()}
                  disabled={geocoding || !customerAddress.trim()}
                  className="h-10 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
                >
                  <MapPin className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                  <span>{geocoding ? 'Mencari...' : 'Pin Peta'}</span>
                </button>
              </div>
              {customerLat !== null && customerLng !== null && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                  Koordinat tersimpan: {customerLat.toFixed(5)}, {customerLng.toFixed(5)}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Section 3: Keluhan, Kondisi & Foto */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          3. Kondisi Unit, Keluhan &amp; Foto Penerimaan
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Kelengkapan Unit
            </label>
            <input
              type="text"
              value={accessories}
              onChange={(e) => setAccessories(e.target.value)}
              placeholder="Contoh: Kabel power, kabel USB, tray kertas, adaptor"
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Kondisi Fisik Unit
            </label>
            <input
              type="text"
              value={physicalCondition}
              onChange={(e) => setPhysicalCondition(e.target.value)}
              placeholder="Contoh: Casing lecet pemakaian, penutup scanner patah"
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Keluhan Customer *
            </label>
            <textarea
              required
              rows={3}
              value={complaint}
              onChange={(e) => setComplaint(e.target.value)}
              placeholder="Jelaskan keluhan kerusakan yang disampaikan customer..."
              className="w-full p-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Teknisi Penanggung Jawab
            </label>
            <select
              value={assignedTechnicianId}
              onChange={(e) => setAssignedTechnicianId(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">-- Otomatis pengguna aktif --</option>
              {technicians.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.role})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Prioritas Pengerjaan
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="Normal">Normal</option>
              <option value="Prioritas">Prioritas</option>
              <option value="Urgent">Urgent</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Catatan Penerimaan Tambahan
            </label>
            <input
              type="text"
              value={intakeNotes}
              onChange={(e) => setIntakeNotes(e.target.value)}
              placeholder="Catatan khusus penerimaan unit..."
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* Photo Upload + Gemini Analysis */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
            Foto Kondisi Unit (Opsional + Analisis Kerusakan AI)
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <label className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">
              <Camera className="w-4 h-4" />
              <span>{photoDataUrl ? 'Ganti Foto Unit' : 'Unggah Foto Unit'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </label>

            {photoDataUrl && (
              <button
                type="button"
                onClick={() => void handleAnalyzePhoto()}
                disabled={analyzingPhoto}
                className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {analyzingPhoto ? 'Menganalisis Foto...' : 'Analisis Foto Kerusakan AI'}
                </span>
              </button>
            )}
          </div>

          {photoDataUrl && (
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <img
                src={photoDataUrl}
                alt="Foto penerimaan unit"
                className="w-full max-h-60 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
              />

              {photoAnalysis && (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Hasil Analisis Visual AI
                    </span>
                    <span className="font-semibold text-blue-700 dark:text-blue-400">
                      Tingkat: {photoAnalysis.severity}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{photoAnalysis.summary}</p>
                  {photoAnalysis.suspectedComponents.length > 0 && (
                    <p className="text-slate-600 dark:text-slate-400">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Komponen terkait:</span>{' '}
                      {photoAnalysis.suspectedComponents.join(', ')}
                    </p>
                  )}
                  {photoAnalysis.recommendedChecks.length > 0 && (
                    <p className="text-slate-600 dark:text-slate-400">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Saran pemeriksaan:</span>{' '}
                      {photoAnalysis.recommendedChecks.join('; ')}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Submit Bar */}
      <div className="flex items-center justify-end gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="h-11 px-6 inline-flex items-center gap-2 bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
        >
          <Wrench className="w-4 h-4" />
          <span>{submitting ? 'Menyimpan...' : 'Simpan & Terbitkan Nomor Service'}</span>
        </button>
      </div>
    </form>
  );
}
