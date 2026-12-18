import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Frown,
  Meh,
  Smile,
  Wrench,
} from 'lucide-react';
import {
  CUSTOMER_FEEDBACK_OPTIONS,
  type CustomerFeedback,
} from '../lib/types.ts';

interface PublicServiceInfo {
  serviceNumber: string;
  receivedDate: string;
  completedDate: string | null;
  status: string;
  customerFeedback: CustomerFeedback | null;
  customerFeedbackNotes: string | null;
  customerFeedbackAt: string | null;
  customerName: string;
  deviceType: string;
  brand: string;
  model: string;
}

export function PublicFeedbackView({ token }: { token: string }) {
  const [info, setInfo] = useState<PublicServiceInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<CustomerFeedback | null>(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/public/feedback/${encodeURIComponent(token)}`);
        const json = (await res.json()) as {
          service?: PublicServiceInfo;
          error?: string;
        };
        if (!res.ok || !json.service) {
          throw new Error(json.error || 'Tautan penilaian tidak ditemukan.');
        }
        if (!cancelled) {
          setInfo(json.service);
          if (json.service.customerFeedback) {
            setSelected(json.service.customerFeedback);
            setNotes(json.service.customerFeedbackNotes || '');
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Gagal memuat formulir.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/feedback/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feedback: selected, notes }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan respon.');
      setSubmitted(true);
      setInfo((prev) =>
        prev
          ? {
              ...prev,
              customerFeedback: selected,
              customerFeedbackNotes: notes,
            }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim penilaian.');
    } finally {
      setSubmitting(false);
    }
  };

  const optionConfig: Record<
    CustomerFeedback,
    { icon: typeof Smile; label: string; desc: string; activeClass: string }
  > = {
    Puas: {
      icon: Smile,
      label: 'Puas',
      desc: 'Pelayanan & hasil perbaikan sangat memuaskan',
      activeClass:
        'border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-500',
    },
    Biasa: {
      icon: Meh,
      label: 'Biasa',
      desc: 'Cukup baik, masih ada yang perlu ditingkatkan',
      activeClass:
        'border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-500',
    },
    Buruk: {
      icon: Frown,
      label: 'Buruk',
      desc: 'Kurang puas dan perlu tindak lanjut teknis',
      activeClass:
        'border-rose-600 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-500',
    },
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        <div className="bg-slate-900 dark:bg-slate-950 text-white px-6 py-5 flex items-center gap-3 border-b border-slate-800">
          <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
            <Wrench className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-display text-base font-bold">
              Penilaian Layanan Service Workshop
            </h1>
            <p className="text-xs text-slate-300">
              Bagikan pengalaman Anda agar layanan teknisi kami semakin baik
            </p>
          </div>
        </div>

        <div className="p-6">
          {loading ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-8">
              Memuat detail service Anda...
            </p>
          ) : error && !info ? (
            <div className="text-center py-6 space-y-2">
              <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {error}
              </p>
            </div>
          ) : info ? (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100 text-sm">
                    {info.serviceNumber}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    Status: {info.status}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {info.customerName}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  {info.deviceType} — {info.brand} {info.model}
                </p>
              </div>

              {submitted && (
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-sm flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <p className="font-semibold">Terima kasih atas respon Anda!</p>
                    <p className="text-xs mt-0.5">
                      Penilaian Anda (&ldquo;{selected}&rdquo;) telah langsung terhubung dengan dashboard layanan workshop kami.
                    </p>
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs">
                  {error}
                </div>
              )}

              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Bagaimana tingkat kepuasan Anda terhadap hasil service unit ini?
                </p>
                <div className="grid grid-cols-3 gap-3">
                  {CUSTOMER_FEEDBACK_OPTIONS.map((opt) => {
                    const cfg = optionConfig[opt];
                    const Icon = cfg.icon;
                    const isSelected = selected === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setSelected(opt)}
                        className={`p-3.5 rounded-xl border text-center flex flex-col items-center gap-1.5 transition-colors ${
                          isSelected
                            ? cfg.activeClass
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        <Icon className="w-6 h-6" />
                        <span className="text-sm font-bold">{cfg.label}</span>
                      </button>
                    );
                  })}
                </div>
                {selected && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                    {optionConfig[selected].desc}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Saran atau Catatan Tambahan (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Tulis masukan mengenai hasil perbaikan atau pelayanan kami..."
                  className="w-full p-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <button
                type="submit"
                disabled={!selected || submitting}
                className="w-full h-11 bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-40 transition-colors"
              >
                {submitting ? 'Mengirim Respon...' : 'Kirim Respon Kepuasan'}
              </button>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
