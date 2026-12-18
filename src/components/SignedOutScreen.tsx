import { Printer, ShieldCheck, Wrench, Database, MapPin, Languages } from 'lucide-react';

interface SignedOutScreenProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export function SignedOutScreen({
  onSignIn,
  isSigningIn,
  notice,
}: SignedOutScreenProps) {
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
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 dark:text-blue-400 mb-3">
            <ShieldCheck className="w-4 h-4" />
            <span>Akses Terotentikasi Admin &amp; Teknisi</span>
          </div>

          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 mb-2">
            Masuk ke Dashboard Workshop
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
            Masuk dengan akun Google Anda untuk mengakses data service workshop serta menghubungkan Google Drive, Google Sheets, Gmail, dan Google Calendar dengan izin Anda.
          </p>

          {notice && (
            <div className="mb-5 p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-sm">
              {notice}
            </div>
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

          <p className="mt-5 text-xs text-slate-500 text-center">
            Akses dilindungi verifikasi server dan kontrol peran Admin &amp; Teknisi.
          </p>
        </div>
      </div>
    </div>
  );
}
