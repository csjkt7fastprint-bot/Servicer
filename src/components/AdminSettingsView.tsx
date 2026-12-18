import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Server,
  Shield,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import {
  authFetch,
  connectWorkspaceSession,
  firebasePublicInfo,
  getWorkspaceAccessToken,
} from '../lib/firebase.ts';
import type { AppUser } from '../lib/types.ts';
import { listUpcomingCalendarEvents } from '../lib/workspace-client.ts';
import { ConfirmModal } from './ConfirmModal.tsx';
import { formatDateTimeId } from './StatusBadge.tsx';

export function AdminSettingsView({
  currentUser,
  onWorkspaceTokenChange,
}: {
  currentUser: AppUser;
  onWorkspaceTokenChange: (token: string | null) => void;
}) {
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [backingUp, setBackingUp] = useState(false);

  const [pendingUpdate, setPendingUpdate] = useState<{
    user: AppUser;
    nextRole?: 'Admin' | 'Teknisi';
    nextActive?: boolean;
    label: string;
  } | null>(null);
  const [updatingUser, setUpdatingUser] = useState(false);

  const [calendarEvents, setCalendarEvents] = useState<
    Array<{ id: string; summary: string; start: string; location?: string; htmlLink: string }>
  >([]);
  const [loadingCalendar, setLoadingCalendar] = useState(false);
  const [workspaceConnected, setWorkspaceConnected] = useState(
    Boolean(getWorkspaceAccessToken()),
  );
  const [deployInfo, setDeployInfo] = useState<{
    runtime: string;
    websocketSupported: boolean;
    dbConnected: boolean;
    hasDatabaseUrl: boolean;
    hasSqlHost: boolean;
    sqlSslEnabled: boolean;
    hasGeminiKey: boolean;
    firebaseProjectId: string;
  } | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<'Teknisi' | 'Admin'>('Teknisi');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);

  const [passwordTargetUser, setPasswordTargetUser] = useState<AppUser | null>(null);
  const [passwordDraft, setPasswordDraft] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/users');
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Gagal memuat daftar pengguna.');
      }
      const json = (await res.json()) as { users?: AppUser[] };
      setUsers(json.users || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengguna.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCalendar = useCallback(async (token: string) => {
    setLoadingCalendar(true);
    try {
      const events = await listUpcomingCalendarEvents(token);
      setCalendarEvents(events);
    } catch {
      // ignore if token lacks scope or expired
    } finally {
      setLoadingCalendar(false);
    }
  }, []);

  const loadDeployInfo = useCallback(async () => {
    try {
      const res = await authFetch('/api/admin/deploy-info');
      if (res.ok) {
        const json = (await res.json()) as {
          runtime: string;
          websocketSupported: boolean;
          dbConnected: boolean;
          hasDatabaseUrl: boolean;
          hasSqlHost: boolean;
          sqlSslEnabled: boolean;
          hasGeminiKey: boolean;
          firebaseProjectId: string;
        };
        setDeployInfo(json);
      }
    } catch {
      // ignore non-critical deploy diagnostics failure
    }
  }, []);

  useEffect(() => {
    void loadUsers();
    void loadDeployInfo();
    const token = getWorkspaceAccessToken();
    setWorkspaceConnected(Boolean(token));
    if (token) {
      void loadCalendar(token);
    }
  }, [loadUsers, loadDeployInfo, loadCalendar]);

  const handleConfirmUserUpdate = async () => {
    if (!pendingUpdate) return;
    setUpdatingUser(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/users/${pendingUpdate.user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          role: pendingUpdate.nextRole,
          isActive: pendingUpdate.nextActive,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Gagal memperbarui peran pengguna.');
      }
      setNotice(`Perubahan akses untuk ${pendingUpdate.user.name} berhasil disimpan.`);
      setPendingUpdate(null);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui akses.');
      setPendingUpdate(null);
    } finally {
      setUpdatingUser(false);
    }
  };

  const handleDownloadBackup = async () => {
    setBackingUp(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/admin/backup');
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Gagal mengekspor backup database.');
      }
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `service-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice('File backup database JSON berhasil diunduh.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunduh backup.');
    } finally {
      setBackingUp(false);
    }
  };

  const handleConnectWorkspace = async () => {
    setError(null);
    try {
      const token = await connectWorkspaceSession();
      onWorkspaceTokenChange(token);
      setWorkspaceConnected(Boolean(token));
      if (token) {
        await loadCalendar(token);
        setNotice('Sesi Google Workspace (Drive, Sheets, Gmail, Calendar) terhubung.');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menghubungkan Google Workspace.',
      );
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-sm">
          {notice}
        </div>
      )}

      {/* Database Backup & Workspace Session */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-display font-bold text-base mb-1">
              <Download className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>Backup Database Workshop</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Unduh seluruh data PostgreSQL (customer, unit, order service, riwayat status, diagnosis, sparepart, dan audit stok) dalam satu file JSON terstruktur.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={() => void handleDownloadBackup()}
              disabled={backingUp}
              className="h-10 px-4 inline-flex items-center gap-2 bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{backingUp ? 'Menyiapkan Backup...' : 'Unduh Backup JSON Lengkap'}</span>
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-display font-bold text-base mb-1">
              <Calendar className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>Koneksi Google Workspace &amp; Jadwal Terdekat</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Hubungkan ulang izin Google Drive, Sheets, Gmail, dan Calendar untuk sesi browser aktif.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleConnectWorkspace()}
              className="h-10 px-4 inline-flex items-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <RefreshCw className="w-4 h-4" />
              <span>
                {workspaceConnected
                  ? 'Perbarui Sesi Google Workspace'
                  : 'Hubungkan Google Workspace'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Vercel Deployment & Firebase Domain Checklist */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-display font-bold text-base">
              <Server className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>Kesiapan Deploy Vercel &amp; Domain Login Firebase</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Pastikan domain Vercel ditambahkan ke Firebase Authorized Domains dan environment Cloud SQL diisi pada Vercel Project Settings.
            </p>
          </div>

          <a
            href={`https://console.firebase.google.com/project/${deployInfo?.firebaseProjectId || firebasePublicInfo.projectId}/authentication/settings`}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3 inline-flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-blue-700 dark:text-blue-400 text-xs font-semibold rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 shrink-0"
          >
            <span>Firebase Authorized Domains</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
            <span className="text-slate-500 dark:text-slate-400 block">Domain Aktif Saat Ini</span>
            <div className="flex items-center justify-between gap-2">
              <code className="font-mono text-slate-900 dark:text-slate-100 truncate">
                {typeof window !== 'undefined' ? window.location.hostname : '-'}
              </code>
              <button
                type="button"
                onClick={() => {
                  const host = typeof window !== 'undefined' ? window.location.hostname : '';
                  if (!host) return;
                  void navigator.clipboard.writeText(host).then(() => {
                    setCopiedDomain(true);
                    window.setTimeout(() => setCopiedDomain(false), 2000);
                  });
                }}
                className="text-blue-700 dark:text-blue-400 font-semibold inline-flex items-center gap-1 shrink-0"
              >
                {copiedDomain ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedDomain ? 'Disalin' : 'Salin'}</span>
              </button>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
            <span className="text-slate-500 dark:text-slate-400 block">Runtime Server</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {deployInfo?.runtime === 'vercel-serverless' ? 'Vercel Serverless' : 'Node.js Server'}
            </span>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
            <span className="text-slate-500 dark:text-slate-400 block">Koneksi Cloud SQL</span>
            <span
              className={`font-semibold ${
                deployInfo?.dbConnected
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {deployInfo ? (deployInfo.dbConnected ? 'Terhubung' : 'Terputus') : 'Memeriksa...'}
              {deployInfo?.sqlSslEnabled ? ' (SSL Aktif)' : ''}
            </span>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
            <span className="text-slate-500 dark:text-slate-400 block">Project Firebase</span>
            <code className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate block">
              {deployInfo?.firebaseProjectId || firebasePublicInfo.projectId}
            </code>
          </div>
        </div>

        <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg p-3.5 leading-relaxed">
          <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
            Environment Variables yang diperlukan di Vercel:
          </p>
          <p className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-words">
            SQL_HOST, SQL_PORT (5432), SQL_USER, SQL_PASSWORD, SQL_DB_NAME, SQL_SSL=true (atau DATABASE_URL), GEMINI_API_KEY, VITE_GOOGLE_MAPS_API_KEY
          </p>
        </div>
      </div>

      {/* Upcoming Google Calendar Events */}
      {workspaceConnected && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Jadwal Kunjungan &amp; Pengambilan Unit (Google Calendar)
            </h3>
            {loadingCalendar && (
              <span className="text-xs text-slate-400 dark:text-slate-500">Memuat jadwal...</span>
            )}
          </div>
          {calendarEvents.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
              Belum ada agenda mendatang di Google Calendar Anda.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {calendarEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {ev.summary}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatDateTimeId(ev.start)}
                      {ev.location ? ` · ${ev.location}` : ''}
                    </p>
                  </div>
                  {ev.htmlLink && (
                    <a
                      href={ev.htmlLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Buka</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* User & Role Management */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-slate-700 dark:text-slate-300" />
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Manajemen Akun Admin &amp; Teknisi
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Atur peran pengguna, status aktif, serta password login workshop untuk akses Vercel &amp; semua domain.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAddUser((prev) => !prev)}
            className="h-9 px-3 inline-flex items-center gap-1.5 bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 dark:hover:bg-blue-500 shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{showAddUser ? 'Tutup Form' : 'Tambah Akun Workshop'}</span>
          </button>
        </div>

        {showAddUser && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              setNotice(null);
              setCreatingUser(true);
              try {
                const res = await authFetch('/api/users', {
                  method: 'POST',
                  body: JSON.stringify({
                    name: newUserName.trim(),
                    email: newUserEmail.trim(),
                    role: newUserRole,
                    password: newUserPassword,
                  }),
                });
                const json = (await res.json().catch(() => ({}))) as { error?: string };
                if (!res.ok) {
                  throw new Error(json.error || 'Gagal menambahkan akun.');
                }
                setNotice(`Akun workshop untuk ${newUserName.trim()} berhasil ditambahkan.`);
                setNewUserName('');
                setNewUserEmail('');
                setNewUserPassword('');
                setNewUserRole('Teknisi');
                setShowAddUser(false);
                await loadUsers();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Gagal membuat akun.');
              } finally {
                setCreatingUser(false);
              }
            }}
            className="p-5 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                placeholder="Nama Teknisi / Admin"
                className="w-full h-9 px-3 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email Login
              </label>
              <input
                type="email"
                required
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                placeholder="teknisi@workshop.com"
                className="w-full h-9 px-3 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Peran
              </label>
              <select
                value={newUserRole}
                onChange={(e) =>
                  setNewUserRole(e.target.value === 'Admin' ? 'Admin' : 'Teknisi')
                }
                className="w-full h-9 px-3 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <option value="Teknisi">Teknisi</option>
                <option value="Admin">Admin</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Password (min. 8 karakter)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newUserPassword}
                onChange={(e) => setNewUserPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-9 px-3 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={creatingUser}
              className="h-9 px-4 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {creatingUser ? 'Menyimpan...' : 'Simpan Akun'}
            </button>
          </form>
        )}

        {passwordTargetUser && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              setNotice(null);
              setSavingPassword(true);
              try {
                const res = await authFetch(`/api/users/${passwordTargetUser.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ password: passwordDraft }),
                });
                const json = (await res.json().catch(() => ({}))) as { error?: string };
                if (!res.ok) {
                  throw new Error(json.error || 'Gagal menyimpan password workshop.');
                }
                setNotice(
                  `Password login workshop untuk ${passwordTargetUser.name} berhasil diperbarui.`,
                );
                setPasswordTargetUser(null);
                setPasswordDraft('');
                await loadUsers();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Gagal menyimpan password.');
              } finally {
                setSavingPassword(false);
              }
            }}
            className="p-4 bg-blue-50/70 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="text-xs">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Atur Password Login Workshop: {passwordTargetUser.name} ({passwordTargetUser.email})
              </p>
              <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                Password ini digunakan untuk login langsung di Vercel atau domain mana pun.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="password"
                required
                minLength={8}
                value={passwordDraft}
                onChange={(e) => setPasswordDraft(e.target.value)}
                placeholder="Password baru (min. 8)"
                className="h-9 px-3 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <button
                type="submit"
                disabled={savingPassword}
                className="h-9 px-3 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 shrink-0"
              >
                {savingPassword ? 'Menyimpan...' : 'Simpan'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasswordTargetUser(null);
                  setPasswordDraft('');
                }}
                className="h-9 px-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg"
              >
                Batal
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Memuat daftar pengguna...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">Nama Pengguna</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Peran</th>
                  <th className="py-3 px-4">Login Workshop</th>
                  <th className="py-3 px-4">Status Akun</th>
                  <th className="py-3 px-4">Terdaftar</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {users.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  const nextRole = u.role === 'Admin' ? 'Teknisi' : 'Admin';
                  return (
                    <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                        {u.name} {isSelf && <span className="text-blue-700 dark:text-blue-400">(Anda)</span>}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">{u.email}</td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex px-2.5 py-1 rounded-md font-medium border ${
                            u.role === 'Admin'
                              ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                        {u.hasPassword ? 'Password Aktif' : 'Hanya Google'}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium border ${
                            u.isActive
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                          }`}
                        >
                          {u.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDateTimeId(u.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setPasswordTargetUser(u);
                            setPasswordDraft('');
                          }}
                          className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-blue-700 dark:text-blue-400 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 font-medium inline-flex items-center gap-1"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>{u.hasPassword ? 'Reset Password' : 'Atur Password'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setPendingUpdate({
                              user: u,
                              nextRole,
                              label: `Ubah peran ${u.name} dari ${u.role} menjadi ${nextRole}?`,
                            })
                          }
                          className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 font-medium"
                        >
                          Jadikan {nextRole}
                        </button>

                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() =>
                              setPendingUpdate({
                                user: u,
                                nextActive: !u.isActive,
                                label: u.isActive
                                  ? `Nonaktifkan akun ${u.name}? Pengguna tidak akan bisa mengakses dashboard.`
                                  : `Aktifkan kembali akun ${u.name}?`,
                              })
                            }
                            className={`px-2.5 py-1.5 rounded-md font-medium inline-flex items-center gap-1 border ${
                              u.isActive
                                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/60'
                                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                            }`}
                          >
                            {u.isActive ? (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                <span>Nonaktifkan</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Aktifkan</span>
                              </>
                            )}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(pendingUpdate)}
        title="Konfirmasi Perubahan Akses Pengguna"
        description={pendingUpdate?.label || ''}
        confirmLabel="Simpan Perubahan"
        variant={pendingUpdate?.nextActive === false ? 'danger' : 'primary'}
        isLoading={updatingUser}
        onConfirm={() => void handleConfirmUserUpdate()}
        onCancel={() => setPendingUpdate(null)}
      />
    </div>
  );
}
