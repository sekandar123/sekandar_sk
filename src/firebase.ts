import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const isBrowser = typeof window !== 'undefined';

function hasValidFirebaseConfig(): boolean {
  const { projectId, apiKey, appId, firestoreDatabaseId } = firebaseConfig;
  return [projectId, apiKey, appId, firestoreDatabaseId].every(
    (value) =>
      typeof value === 'string' &&
      value.trim().length > 0 &&
      !value.toLowerCase().includes('placeholder') &&
      value !== 'remixed-project-id'
  );
}

const app = initializeApp(firebaseConfig);
export const db = isBrowser
  ? initializeFirestore(
      app,
      {
        // Prefer WebChannel and auto-detect long-polling cleanly with bounded timeout for proxied networks.
        experimentalAutoDetectLongPolling: true,
        experimentalLongPollingOptions: { timeoutSeconds: 15 },
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    )
  : getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isFirestoreOfflineError(error: unknown): boolean {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const message = error instanceof Error ? error.message : String(error);
  return (
    code === 'unavailable' ||
    /the client is offline|didn't respond|could not reach cloud firestore|failed to fetch|networkerror/i.test(
      message
    )
  );
}

let connectionCheckInFlight = false;
let connectionCheckPassed = false;

async function canReachFirestoreEndpoint(): Promise<boolean> {
  if (!isBrowser || typeof fetch !== 'function') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4500);
  try {
    const { projectId, firestoreDatabaseId, apiKey } = firebaseConfig;
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(
      firestoreDatabaseId
    )}/documents/test/connection?key=${encodeURIComponent(apiKey)}`;
    // Any HTTP response (including 403 PERMISSION_DENIED) confirms the backend is reachable.
    await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

async function testConnection(): Promise<void> {
  if (!isBrowser || connectionCheckInFlight || connectionCheckPassed) return;
  if (!hasValidFirebaseConfig()) {
    console.error('Please check your Firebase configuration.');
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }

  connectionCheckInFlight = true;
  try {
    // Avoid triggering Firestore's 10s WebChannel timeout error when the network/proxy blocks it.
    const reachable = await canReachFirestoreEndpoint();
    if (!reachable) {
      console.warn(
        'Firestore backend is currently unreachable from this network; continuing with local memory until connectivity returns.'
      );
      return;
    }

    await getDocFromServer(doc(db, 'test', 'connection'));
    connectionCheckPassed = true;
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    const message = error instanceof Error ? error.message : String(error);

    if (code === 'permission-denied') {
      // Expected when signed out; confirms Firestore backend is reachable and rules are active.
      connectionCheckPassed = true;
      return;
    }
    if (isFirestoreOfflineError(error)) {
      console.warn(
        'Firestore is temporarily unreachable; continuing with local memory until connectivity returns.'
      );
      return;
    }
    console.warn('Firestore connection check warning:', message);
  } finally {
    connectionCheckInFlight = false;
  }
}

if (isBrowser) {
  void testConnection();
  window.addEventListener('online', () => {
    if (!connectionCheckPassed) {
      void testConnection();
    }
  });
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutOwner(): Promise<void> {
  await signOut(auth);
}

export function onOwnerAuthChanged(
  callback: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function createAccountWithEmail(email: string, password: string): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await sendEmailVerification(result.user);
  return result.user;
}

export async function sendOwnerPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function sendVerificationToCurrentUser(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Please sign in first to resend the verification email.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function reloadCurrentUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await reload(auth.currentUser);
  // Refresh ID token so updated email_verified claim is reflected immediately
  await auth.currentUser.getIdToken(true);
  return auth.currentUser;
}

export async function getCurrentIdToken(forceRefresh = false): Promise<string | null> {
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken(forceRefresh);
}

export function mapFirebaseAuthError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. You can use Forgot Password to recover your account.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error while reaching authentication. Check your internet connection.';
    case 'auth/popup-closed-by-user':
      return 'Google Sign-In was closed before finishing.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in your Firebase Console (Authentication → Sign-in method → Email/Password). Enable it there or use Google Sign-In.';
    case 'auth/unauthorized-domain':
      return 'This domain is not yet allowlisted in Firebase Console (Authentication → Settings → Authorized domains).';
    default:
      return error instanceof Error && error.message
        ? error.message
        : 'Sign-in failed. Please try again.';
  }
}
