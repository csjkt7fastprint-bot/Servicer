import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const resolvedFirebaseConfig = {
  ...firebaseConfig,
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || firebaseConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || firebaseConfig.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || firebaseConfig.appId,
};

export const firebasePublicInfo = {
  projectId: resolvedFirebaseConfig.projectId,
  authDomain: resolvedFirebaseConfig.authDomain,
};

const app = getApps().length ? getApp() : initializeApp(resolvedFirebaseConfig);
export const auth = getAuth(app);

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.events',
];

const googleProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory only caching for Workspace OAuth & Workshop Bearer tokens (never localStorage/sessionStorage)
let cachedWorkspaceAccessToken: string | null = null;
let cachedWorkshopSessionToken: string | null = null;
let isSigningIn = false;

export function setWorkshopSessionToken(token: string | null): void {
  cachedWorkshopSessionToken = token;
}

export function getWorkshopSessionToken(): string | null {
  return cachedWorkshopSessionToken;
}

export interface ParsedFirebaseAuthError {
  code: string;
  message: string;
  unauthorizedDomain: string | null;
}

export function parseFirebaseAuthError(err: unknown): ParsedFirebaseAuthError {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMessage = err instanceof Error ? err.message : '';
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/unauthorized-domain' || rawMessage.includes('auth/unauthorized-domain')) {
    return {
      code: 'auth/unauthorized-domain',
      message: `Domain "${currentHost}" belum terdaftar di Authorized Domains Firebase Authentication.`,
      unauthorizedDomain: currentHost || null,
    };
  }

  if (code === 'auth/popup-blocked' || rawMessage.includes('auth/popup-blocked')) {
    return {
      code: 'auth/popup-blocked',
      message:
        'Popup login Google diblokir oleh browser. Izinkan popup untuk situs ini atau gunakan tombol login halaman penuh di bawah.',
      unauthorizedDomain: null,
    };
  }

  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    rawMessage.includes('auth/popup-closed-by-user')
  ) {
    return {
      code: 'auth/popup-closed-by-user',
      message: 'Jendela login Google ditutup sebelum selesai. Silakan coba masuk kembali.',
      unauthorizedDomain: null,
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      code: 'auth/network-request-failed',
      message: 'Koneksi jaringan ke server autentikasi Google gagal. Periksa internet Anda.',
      unauthorizedDomain: null,
    };
  }

  return {
    code: code || 'auth/unknown',
    message: rawMessage || 'Login Google dibatalkan atau gagal. Silakan coba lagi.',
    unauthorizedDomain: null,
  };
}

export function initFirebaseAuth(
  onAuthenticated: (user: User, workspaceToken: string | null) => void,
  onUnauthenticated: () => void,
  onAuthError?: (parsed: ParsedFirebaseAuthError) => void,
) {
  void getRedirectResult(auth)
    .then((result) => {
      if (result) {
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.accessToken) {
          cachedWorkspaceAccessToken = credential.accessToken;
        }
      }
    })
    .catch((err) => {
      onAuthError?.(parseFirebaseAuthError(err));
    });

  return onAuthStateChanged(auth, (user) => {
    if (user) {
      onAuthenticated(user, cachedWorkspaceAccessToken);
    } else if (!isSigningIn && !cachedWorkshopSessionToken) {
      cachedWorkspaceAccessToken = null;
      onUnauthenticated();
    }
  });
}

export async function signInWithGoogle(): Promise<{
  user: User;
  workspaceToken: string | null;
}> {
  try {
    isSigningIn = true;
    cachedWorkshopSessionToken = null;
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedWorkspaceAccessToken = credential?.accessToken ?? null;
    return { user: result.user, workspaceToken: cachedWorkspaceAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signInWithGoogleRedirect(): Promise<void> {
  cachedWorkshopSessionToken = null;
  await signInWithRedirect(auth, googleProvider);
}

export async function connectWorkspaceSession(): Promise<string | null> {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  cachedWorkspaceAccessToken = credential?.accessToken ?? null;
  return cachedWorkspaceAccessToken;
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
}

export async function logOut(): Promise<void> {
  const wsToken = cachedWorkshopSessionToken;
  cachedWorkshopSessionToken = null;
  cachedWorkspaceAccessToken = null;

  if (wsToken) {
    try {
      await fetch('/api/public/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${wsToken}` },
      });
    } catch {
      // ignore logout network errors
    }
  }

  if (auth.currentUser) {
    await signOut(auth);
  }
}

export async function getFirebaseIdToken(): Promise<string> {
  if (cachedWorkshopSessionToken) {
    return cachedWorkshopSessionToken;
  }
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Pengguna belum login.');
  }
  return user.getIdToken();
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = await getFirebaseIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
