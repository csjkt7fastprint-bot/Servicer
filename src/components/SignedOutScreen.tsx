import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  ExternalLink,
  KeyRound,
  Languages,
  Lock,
  Mail,
  MapPin,
  Printer,
  ShieldAlert,
  ShieldCheck,
  User as UserIcon,
  Wrench,
} from 'lucide-react';
import { firebasePublicInfo } from '../lib/firebase.ts';
import type { AppUser } from '../lib/types.ts';

interface SignedOutScreenProps {
  onSignIn: () => void;
  onSignInRedirect: () => void;
  onWorkshopAuthenticated: (token: string, user: AppUser) => void;
  isSigningIn: boolean;
  notice: string | null;
  errorCode: string | null;
  unauthorizedDomain: string | null;
}

export function SignedOutScreen({
  onSignIn,
  onSignInRedirect,
  onWorkshopAuthenticated,
  isSigningIn,
  notice,
  errorCode,
  unauthorizedDomain,
}: SignedOutScreenProps) {
  const [copied, setCopied] = useState(false);

  const [authStatus, setAuthStatus] = useState<{
    hasClaimedPasswordAdmin: boolean;
    hasEnvPasscode: boolean;
  } | null>(null);
  const [workshopMode, setWorkshopMode] = useState<'login' | 'claim'>('login');
  const [showWorkshopForm, setShowWorkshopForm] = useState(false);

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [submittingWorkshop, setSubmittingWorkshop] = useState(false);
  const [workshopError, setWorkshopError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch('/api/public/auth/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { hasClaimedPasswordAdmin?: boolean; hasEnvPasscode?: boolean } | null) => {
        if (!active || !json) return;
        const status = {
          hasClaimedPasswordAdmin: Boolean(json.hasClaimedPasswordAdmin),
          hasEnvPasscode: Boolean(json.hasEnvPasscode),
        };
        setAuthStatus(status);
        if (!status.hasClaimedPasswordAdmin && !status.hasEnvPasscode) {
          setWorkshopMode('claim');
        }
      })
      .catch(() => {
        // ignore status check error
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (errorCode === 'auth/unauthorized-domain') {
      setShowWorkshopForm(true);
    }
  }, [errorCode]);

  const activeHost =
    unauthorizedDomain || (typeof window !== 'undefined' ? window.location.hostname : '');
  const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${firebasePublicInfo.projectId}/authentication/settings`;

  const handleCopyDomain = async () => {
    if (!activeHost) return;
    try {
      await navigator.clipboard.writeText(activeHost);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleWorkshopSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWorkshopError(null);
    setSubmittingWorkshop(true);

    try {
      const endpoint =
        workshopMode === 'claim' ? '/api/public/auth/claim-admin' : '/api/public/auth/login';
      const payload =
        workshopMode === 'claim'
          ? { email: email.trim(), name: name.trim(), password }
          : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const json = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: AppUser;
        error?: string;
      };

      if (!res.ok || !json.token || !json.user) {
        throw new Error(json.error || 'Gagal masuk dengan akun workshop.');
      }

      onWorkshopAuthenticated(json.token, json.user);
    } catch (err) {
      setWorkshopError(
        err instanceof Error ? err.message : 'Gagal memproses login workshop.',
      );
    } finally {
      setSubmittingWorkshop(false);
    }
  };

  const canClaimFirstAdmin =
    authStatus !== null && !authStatus.hasClaimedPasswordAdmin && !authStatus.hasEnvPasscode;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col lg:flex-row">
      {/* Left Navy Operational Identity Panel */}
      <div className="lg:w-5/12 bg-slate-900 dark:bg-slate-950 border-r border-slate-800 text-white p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3 mb-10">
            <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
              <Wrench className="w-5 h-5 text-white" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight">
              Technical Service Management
            </span>
          </div>

          <h1 className="font-display text-3xl lg:text-4xl font-bold tracking-tight leading-tight mb-4 [text-wrap:balance]">
            Pusat Kendali Teknisi Printer &amp; Mesin Stempel Flash
          </h1>
          <p className="text-slate-300 text-base leading-relaxed max-w-md">
            Catat penerimaan unit, lacak status perbaikan dari masuk hingga pengambilan, kelola stok sparepart dengan audit transaksi, dan analisis riwayat serial number dalam satu sistem terintegrasi.
          </p>
        </div>

        <div className="mt-10 pt-8 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="flex items-start gap-2.5 text-slate-300">
            <Database className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
            <span>Database PostgreSQL permanen untuk unit, customer, dan sparepart</span>
          </div>
          <div className="flex items-start gap-2.5 text-slate-300">
            <Printer className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
            <span>Nomor service otomatis SRV-YYYY-NNNN &amp; lookup serial number</span>
          </div>
          <div className="flex items-start gap-2.5 text-slate-300">
            <MapPin className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
            <span>Pemetaan lokasi customer &amp; rute kunjungan Google Maps</span>
          </div>
          <div className="flex items-start gap-2.5 text-slate-300">
            <Languages className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
            <span>Terjemahan suara langsung &amp; analisis foto kerusakan AI</span>
          </div>
        </div>
      </div>

      {/* Right Sign-In Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-7 sm:p-8 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 dark:text-blue-400 mb-3">
            <ShieldCheck className="w-4 h-4" />
            <span>Akses Terotentikasi Admin &amp; Teknisi</span>
          </div>

          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 mb-2">
            Masuk ke Dashboard Workshop
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
            Masuk dengan akun Google Anda atau gunakan Email &amp; Password Akun Workshop yang berfungsi di semua domain termasuk Vercel.
          </p>

          {errorCode === 'auth/unauthorized-domain' ? (
            <div className="mb-5 p-4 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-100 text-xs space-y-2.5">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-sm">
                    Login Google Membutuhkan Izin Domain di Firebase
                  </p>
                  <p className="text-amber-900/90 dark:text-amber-200/90 mt-1 leading-relaxed">
                    Domain aktif belum terdaftar di Firebase Authorized domains. Anda bisa langsung masuk menggunakan Akun Workshop di bawah, atau tambahkan domain ini ke Firebase:
                  </p>
                </div>
              </div>

              {activeHost && (
                <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-md px-3 py-2">
                  <code className="font-mono text-xs text-slate-900 dark:text-slate-100 truncate">
                    {activeHost}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyDomain()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              <a
                href={firebaseAuthSettingsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-blue-700 dark:text-blue-400 hover:underline"
              >
                <span>Buka Authorized Domains Firebase ({firebasePublicInfo.projectId})</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          ) : (
            notice && (
              <div className="mb-5 p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-sm">
                {notice}
              </div>
            )
          )}

          <button
            type="button"
            onClick={onSignIn}
            disabled={isSigningIn}
            className="gsi-material-button w-full"
          >
            <div className="gsi-material-button-state"></div>
            <div className="gsi-material-button-content-wrapper">
              <div className="gsi-material-button-icon">
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  style={{ display: 'block' }}
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
              </div>
              <span className="gsi-material-button-contents">
                {isSigningIn ? 'Menghubungkan akun...' : 'Sign in with Google'}
              </span>
            </div>
          </button>

          {errorCode === 'auth/popup-blocked' && (
            <button
              type="button"
              onClick={onSignInRedirect}
              disabled={isSigningIn}
              className="mt-3 w-full h-10 px-4 text-xs font-semibold text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
            >
              Lanjutkan Login via Halaman Google (Redirect)
            </button>
          )}

          {/* Divider & Workshop Email+Password Toggle */}
          <div className="my-5 flex items-center gap-3">
            <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
            <button
              type="button"
              onClick={() => setShowWorkshopForm((prev) => !prev)}
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 inline-flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>
                {showWorkshopForm
                  ? 'Sembunyikan Login Akun Workshop'
                  : 'Masuk dengan Email & Password Workshop'}
              </span>
            </button>
            <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
          </div>

          {showWorkshopForm && (
            <div className="space-y-4 pt-1">
              {canClaimFirstAdmin && (
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setWorkshopMode('login');
                      setWorkshopError(null);
                    }}
                    className={`py-1.5 px-2 rounded-md font-semibold transition-colors ${
                      workshopMode === 'login'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Masuk Workshop
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWorkshopMode('claim');
                      setWorkshopError(null);
                    }}
                    className={`py-1.5 px-2 rounded-md font-semibold transition-colors ${
                      workshopMode === 'claim'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Aktivasi Admin Awal
                  </button>
                </div>
              )}

              {workshopError && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs">
                  {workshopError}
                </div>
              )}

              <form onSubmit={(e) => void handleWorkshopSubmit(e)} className="space-y-3">
                {workshopMode === 'claim' && canClaimFirstAdmin && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nama Admin Workshop
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Nama lengkap Admin"
                        className="w-full h-10 pl-9 pr-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Email Staff / Admin
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="contoh@workshop.com"
                      className="w-full h-10 pl-9 pr-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {workshopMode === 'claim' && canClaimFirstAdmin
                      ? 'Buat Password Admin (min. 8 karakter)'
                      : 'Password Workshop'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={workshopMode === 'claim' ? 8 : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full h-10 pl-9 pr-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submittingWorkshop}
                  className="w-full h-10 px-4 bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors disabled:opacity-50"
                >
                  {submittingWorkshop
                    ? 'Memverifikasi...'
                    : workshopMode === 'claim' && canClaimFirstAdmin
                      ? 'Aktifkan & Masuk sebagai Admin'
                      : 'Masuk dengan Akun Workshop'}
                </button>
              </form>
            </div>
          )}

          <p className="mt-5 text-xs text-slate-500 dark:text-slate-400 text-center">
            Akses dilindungi verifikasi server dan kontrol peran Admin &amp; Teknisi.
          </p>
        </div>
      </div>
    </div>
  );
}
