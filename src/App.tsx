import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  ClipboardPlus,
  Cpu,
  History,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Route,
  Settings,
  Sun,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  authFetch,
  connectWorkspaceSession,
  initFirebaseAuth,
  logOut,
  parseFirebaseAuthError,
  setWorkshopSessionToken,
  signInWithGoogle,
  signInWithGoogleRedirect,
} from './lib/firebase.ts';
import type { AppUser } from './lib/types.ts';
import { AdminSettingsView } from './components/AdminSettingsView.tsx';
import { CustomersView } from './components/CustomersView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { DevicesView } from './components/DevicesView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { LiveTranslateView } from './components/LiveTranslateView.tsx';
import { PublicFeedbackView } from './components/PublicFeedbackView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { ServiceDetailView } from './components/ServiceDetailView.tsx';
import { ServiceIntakeView } from './components/ServiceIntakeView.tsx';
import { SignedOutScreen } from './components/SignedOutScreen.tsx';
import { SparepartsView } from './components/SparepartsView.tsx';

type NavTab =
  | 'dashboard'
  | 'intake'
  | 'tracking'
  | 'history'
  | 'customers'
  | 'devices'
  | 'spareparts'
  | 'reports'
  | 'translate'
  | 'admin';

const NAV_ITEMS: Array<{
  key: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}> = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'intake', label: 'Service Masuk', icon: ClipboardPlus },
  { key: 'tracking', label: 'Tracking Service', icon: Route },
  { key: 'history', label: 'Riwayat Service', icon: History },
  { key: 'customers', label: 'Data Customer', icon: Users },
  { key: 'devices', label: 'Unit & Serial Number', icon: Cpu },
  { key: 'spareparts', label: 'Sparepart & Stok', icon: Package },
  { key: 'reports', label: 'Laporan & Grafik', icon: BarChart3 },
  { key: 'translate', label: 'Penerjemah Live', icon: Languages },
  { key: 'admin', label: 'Admin & Backup', icon: Settings, adminOnly: true },
];

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem('tsm_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // ignore storage errors
  }
  return 'light';
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [publicResponToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('respon');
  });

  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [dbUser, setDbUser] = useState<AppUser | null>(null);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedServiceId, setSelectedServiceId] = useState<number | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('tsm_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const fetchProfile = useCallback(async () => {
    try {
      const res = await authFetch('/api/me');
      if (res.ok) {
        const json = (await res.json()) as { user?: AppUser };
        setDbUser(json.user || null);
        setAuthNotice(null);
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setAuthNotice(err.error || 'Gagal memverifikasi akun pengguna.');
      }
    } catch {
      setAuthNotice('Tidak dapat terhubung ke server aplikasi.');
    }
  }, []);

  useEffect(() => {
    if (publicResponToken) {
      setIsCheckingAuth(false);
      return;
    }
    const unsubscribe = initFirebaseAuth(
      async (user, wsToken) => {
        setFirebaseUser(user);
        setWorkspaceToken(wsToken);
        setNeedsAuth(false);
        setAuthErrorCode(null);
        setUnauthorizedDomain(null);
        await fetchProfile();
        setIsCheckingAuth(false);
      },
      () => {
        setFirebaseUser(null);
        setDbUser(null);
        setWorkspaceToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      },
      (parsed) => {
        setAuthNotice(parsed.message);
        setAuthErrorCode(parsed.code);
        setUnauthorizedDomain(parsed.unauthorizedDomain);
      },
    );
    return () => unsubscribe();
  }, [fetchProfile, publicResponToken]);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  if (publicResponToken) {
    return <PublicFeedbackView token={publicResponToken} />;
  }

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    setAuthErrorCode(null);
    setUnauthorizedDomain(null);
    try {
      const { user, workspaceToken: wsToken } = await signInWithGoogle();
      setFirebaseUser(user);
      setWorkspaceToken(wsToken);
      setNeedsAuth(false);
      await fetchProfile();
    } catch (err) {
      const parsed = parseFirebaseAuthError(err);
      setAuthNotice(parsed.message);
      setAuthErrorCode(parsed.code);
      setUnauthorizedDomain(parsed.unauthorizedDomain);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignInRedirect = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    setAuthErrorCode(null);
    setUnauthorizedDomain(null);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      const parsed = parseFirebaseAuthError(err);
      setAuthNotice(parsed.message);
      setAuthErrorCode(parsed.code);
      setUnauthorizedDomain(parsed.unauthorizedDomain);
      setIsSigningIn(false);
    }
  };

  const handleWorkshopAuthenticated = (token: string, user: AppUser) => {
    setWorkshopSessionToken(token);
    setDbUser(user);
    setFirebaseUser(null);
    setNeedsAuth(false);
    setAuthNotice(null);
    setAuthErrorCode(null);
    setUnauthorizedDomain(null);
  };

  const handleSignOut = async () => {
    await logOut();
    setDbUser(null);
    setFirebaseUser(null);
    setWorkspaceToken(null);
    setNeedsAuth(true);
    setSelectedServiceId(null);
    setActiveTab('dashboard');
  };

  const handleConnectWorkspace = async () => {
    try {
      const token = await connectWorkspaceSession();
      setWorkspaceToken(token);
    } catch {
      // user closed popup
    }
  };

  const navigateToTab = (tab: NavTab) => {
    setSelectedServiceId(null);
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const openServiceDetail = (serviceId: number) => {
    setSelectedServiceId(serviceId);
    setMobileMenuOpen(false);
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-8 py-6 text-center shadow-sm">
          <div className="w-10 h-10 rounded-lg bg-slate-900 dark:bg-blue-600 text-white flex items-center justify-center mx-auto mb-3">
            <Wrench className="w-5 h-5" />
          </div>
          <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Memuat Technical Service Dashboard...
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Memverifikasi sesi pengguna &amp; database workshop
          </p>
        </div>
      </div>
    );
  }

  if (needsAuth || (!firebaseUser && !dbUser)) {
    return (
      <SignedOutScreen
        onSignIn={() => void handleSignIn()}
        onSignInRedirect={() => void handleSignInRedirect()}
        onWorkshopAuthenticated={handleWorkshopAuthenticated}
        isSigningIn={isSigningIn}
        notice={authNotice}
        errorCode={authErrorCode}
        unauthorizedDomain={unauthorizedDomain}
      />
    );
  }

  if (dbUser && !dbUser.isActive) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-xl p-6 text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-rose-600 mx-auto" />
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            Akun Dinonaktifkan
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Akses akun Anda ({dbUser.email}) sedang dinonaktifkan oleh Administrator workshop. Hubungi Admin untuk mengaktifkan kembali akses Anda.
          </p>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="px-4 py-2 bg-slate-900 dark:bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-slate-800"
          >
            Keluar Akun
          </button>
        </div>
      </div>
    );
  }

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.adminOnly || dbUser?.role === 'Admin',
  );

  const currentTitle = selectedServiceId
    ? 'Detail Diagnosis, Timeline & Perbaikan Unit'
    : NAV_ITEMS.find((i) => i.key === activeTab)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Google Maps Case A Quota Exceeded Notice Banner */}
      {mapsQuotaExceeded && (
        <div className="sticky top-0 z-50 bg-amber-50 dark:bg-amber-950 border-b border-amber-300 dark:border-amber-800 px-4 py-2.5 text-amber-950 dark:text-amber-100 text-xs sm:text-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>
              Kuota sementara Google Maps Platform telah tercapai.{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline"
              >
                Pelajari cara mengatasi batas kuota di AI Studio
              </a>
              .
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMapsQuotaExceeded(false)}
            className="p-1 rounded hover:bg-amber-200/60 dark:hover:bg-amber-800/60"
            aria-label="Tutup pemberitahuan kuota"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex-1 flex">
        {/* Desktop Fixed Navy Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-900 dark:bg-slate-950 border-r border-slate-800 text-slate-200 z-30">
          <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-800 shrink-0">
            <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
              <Wrench className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-white truncate">
                Technical Service
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                Printer &amp; Mesin Stempel
              </p>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = !selectedServiceId && activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigateToTab(item.key)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-800 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-800 text-blue-400 flex items-center justify-center font-display text-xs font-bold shrink-0">
                {(dbUser?.name || firebaseUser?.displayName || 'T').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">
                  {dbUser?.name || firebaseUser?.displayName || 'Teknisi'}
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  {dbUser?.role || 'Teknisi'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full h-9 px-3 flex items-center justify-center gap-2 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 hover:text-white rounded-lg transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 lg:pl-64 flex flex-col min-w-0 pb-16 lg:pb-0">
          {/* Top Header Bar */}
          <header className="sticky top-0 z-20 h-14 sm:h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Buka menu navigasi"
              >
                <Menu className="w-5 h-5" />
              </button>
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                {currentTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {/* Light / Dark Mode Switch */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden sm:inline">Mode Terang</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-slate-600" />
                    <span className="hidden sm:inline">Mode Gelap</span>
                  </>
                )}
              </button>

              {!workspaceToken && (
                <button
                  type="button"
                  onClick={() => void handleConnectWorkspace()}
                  className="hidden sm:inline-flex h-9 px-3 items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  <span>Hubungkan Workspace</span>
                </button>
              )}

              {activeTab !== 'intake' && !selectedServiceId && (
                <button
                  type="button"
                  onClick={() => navigateToTab('intake')}
                  className="h-9 px-3 sm:px-4 inline-flex items-center gap-1.5 text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors"
                >
                  <ClipboardPlus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Service Masuk</span>
                  <span className="sm:hidden">Masuk</span>
                </button>
              )}
            </div>
          </header>

          {/* Active Page View */}
          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
            {selectedServiceId ? (
              <ServiceDetailView
                serviceId={selectedServiceId}
                onBack={() => setSelectedServiceId(null)}
                onWorkspaceTokenChange={(t) => setWorkspaceToken(t)}
              />
            ) : activeTab === 'dashboard' ? (
              <DashboardView
                onOpenService={openServiceDetail}
                onNewIntake={() => navigateToTab('intake')}
                onWorkspaceTokenChange={(t) => setWorkspaceToken(t)}
                isDark={theme === 'dark'}
              />
            ) : activeTab === 'intake' ? (
              <ServiceIntakeView onCreated={openServiceDetail} />
            ) : activeTab === 'tracking' ? (
              <HistoryView onOpenService={openServiceDetail} mode="tracking" />
            ) : activeTab === 'history' ? (
              <HistoryView onOpenService={openServiceDetail} mode="history" />
            ) : activeTab === 'customers' ? (
              <CustomersView onOpenService={openServiceDetail} />
            ) : activeTab === 'devices' ? (
              <DevicesView onOpenService={openServiceDetail} />
            ) : activeTab === 'spareparts' ? (
              <SparepartsView />
            ) : activeTab === 'reports' ? (
              <ReportsView
                onOpenService={openServiceDetail}
                onWorkspaceTokenChange={(t) => setWorkspaceToken(t)}
                isDark={theme === 'dark'}
              />
            ) : activeTab === 'translate' ? (
              <LiveTranslateView />
            ) : activeTab === 'admin' && dbUser?.role === 'Admin' ? (
              <AdminSettingsView
                currentUser={dbUser}
                onWorkspaceTokenChange={(t) => setWorkspaceToken(t)}
              />
            ) : (
              <DashboardView
                onOpenService={openServiceDetail}
                onNewIntake={() => navigateToTab('intake')}
                onWorkspaceTokenChange={(t) => setWorkspaceToken(t)}
                isDark={theme === 'dark'}
              />
            )}
          </main>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-slate-900 dark:bg-slate-950 text-slate-200 flex flex-col h-full shadow-xl border-r border-slate-800">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center">
                  <Wrench className="w-4 h-4 text-white" />
                </div>
                <span className="font-display text-sm font-bold text-white">
                  Technical Service
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
                aria-label="Tutup menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = !selectedServiceId && activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => navigateToTab(item.key)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      isActive
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-slate-800 space-y-3">
              <div className="text-xs">
                <p className="font-semibold text-white truncate">
                  {dbUser?.name || firebaseUser?.displayName || 'Teknisi'}
                </p>
                <p className="text-slate-400">{dbUser?.role || 'Teknisi'}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full h-9 px-3 flex items-center justify-center gap-2 text-xs font-medium bg-slate-800 text-slate-200 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Quick Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-20 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 h-16">
        {(
          [
            { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
            { key: 'intake', label: 'Masuk', icon: ClipboardPlus },
            { key: 'tracking', label: 'Tracking', icon: Route },
            { key: 'history', label: 'Riwayat', icon: History },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = !selectedServiceId && activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => navigateToTab(tab.key)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                isActive
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
