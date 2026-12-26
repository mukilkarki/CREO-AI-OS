import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { testConnection } from './firestoreError.ts';
import { handleAuthenticatedApiRequest } from './firestoreApi.ts';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/documents.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://www.googleapis.com/auth/presentations',
  'https://www.googleapis.com/auth/presentations.readonly',
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/forms.body.readonly',
  'https://www.googleapis.com/auth/forms.responses.readonly',
  'https://www.googleapis.com/auth/meetings.space.created',
  'https://www.googleapis.com/auth/meetings.space.readonly',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/tasks.readonly',
] as const;

// For independent Render/GitHub deployments, override all Firebase config values together
// via VITE_FIREBASE_* environment variables so fields from different projects are never mixed.
const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
const envAppId = import.meta.env.VITE_FIREBASE_APP_ID?.trim();
const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
const envAuthDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
const useEnvFirebaseConfig = Boolean(envProjectId && envAppId && envApiKey && envAuthDomain);

const resolvedFirebaseConfig = useEnvFirebaseConfig
  ? {
      projectId: envProjectId,
      appId: envAppId,
      apiKey: envApiKey,
      authDomain: envAuthDomain,
      storageBucket:
        import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || `${envProjectId}.firebasestorage.app`,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
      measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID?.trim() || '',
      oAuthClientId: import.meta.env.VITE_FIREBASE_OAUTH_CLIENT_ID?.trim() || '',
    }
  : firebaseConfig;

export const activeFirebaseProjectId = resolvedFirebaseConfig.projectId;

const app = getApps().length ? getApp() : initializeApp(resolvedFirebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
void testConnection(db);

// Keep initial sign-in lightweight (basic profile/email only) so new Google accounts
// aren't blocked by sensitive Workspace scopes. Request Gmail/Calendar/Drive scopes
// incrementally via connectGoogleWorkspace().
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory only Google Workspace OAuth access token.
// Never persisted in localStorage, sessionStorage, or the database.
let workspaceAccessToken: string | null = null;
const tokenListeners = new Set<(hasToken: boolean) => void>();

function notifyTokenListeners() {
  const has = Boolean(workspaceAccessToken);
  for (const fn of tokenListeners) fn(has);
}

export const subscribeWorkspaceToken = (listener: (hasToken: boolean) => void) => {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
};

export const setWorkspaceAccessToken = (token: string | null) => {
  workspaceAccessToken = token;
  notifyTokenListeners();
};

export const getWorkspaceAccessToken = () => workspaceAccessToken;

export function isTopLevelWindow(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self === window.top;
  } catch {
    return false;
  }
}

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const hay = `${code} ${rawMsg}`.toLowerCase();
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';

  if (
    hay.includes('access_denied') ||
    hay.includes('access-denied') ||
    hay.includes('verification') ||
    hay.includes('approved testers') ||
    hay.includes('403')
  ) {
    return `Access blocked (403 access_denied): project "${activeFirebaseProjectId}" is in Google OAuth Testing mode. Add your Google account under Google Cloud Console → Google Auth Platform → Audience → Test users (or publish the OAuth app), then try again.`;
  }

  switch (code) {
    case 'auth/unauthorized-domain':
      return `Domain "${host}" is not authorized for sign-in. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is disabled in this Firebase project. Enable it under Authentication → Sign-in method.';
    case 'auth/popup-blocked':
      return isTopLevelWindow()
        ? 'Pop-up was blocked by your browser. Allow pop-ups or tap "Sign in with redirect" below.'
        : 'Pop-up was blocked by your browser in this preview window. Allow pop-ups for this site and try again, or open the app in a new tab.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return isTopLevelWindow()
        ? 'Sign-in window was closed before finishing. Try again or use redirect sign-in.'
        : 'Sign-in window was closed before finishing. Please try again.';
    case 'auth/argument-error':
      return 'Previous session could not be validated. Please sign in again.';
    case 'auth/network-request-failed':
      return 'Network error while contacting Google sign-in. Check your connection and try again.';
    default: {
      return code
        ? `Sign-in failed (${code}). ${rawMsg}`
        : 'Sign-in was cancelled or blocked. Please allow pop-ups and try again.';
    }
  }
}

export const completeRedirectSignIn = async () => {
  const { getRedirectResult } = await import('firebase/auth');
  const result = await getRedirectResult(auth);
  if (result) {
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setWorkspaceAccessToken(credential.accessToken);
    }
  }
  return result;
};

export const signInWithGoogleRedirect = async () => {
  const { signInWithRedirect } = await import('firebase/auth');
  await signInWithRedirect(auth, googleAuthProvider);
};

export const signInWithGoogle = async () => {
  try {
    const result = await signInWithPopup(auth, googleAuthProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setWorkspaceAccessToken(credential.accessToken);
    }
    return result;
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (
      isTopLevelWindow() &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment')
    ) {
      await signInWithGoogleRedirect();
      return null;
    }
    throw err;
  }
};

// Re-run Google consent popup to obtain or refresh a live Gmail + Calendar access token.
export const connectGoogleWorkspace = async () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'consent select_account' });
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain a Google Workspace access token from sign-in.');
    }
    setWorkspaceAccessToken(credential.accessToken);
    return { user: result.user, accessToken: credential.accessToken };
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
};

export const logOut = async () => {
  setWorkspaceAccessToken(null);
  await signOut(auth);
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  return handleAuthenticatedApiRequest(db, auth, workspaceAccessToken, input, init);
}
