import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  deleteUser,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const EMAIL_LINK_STORAGE_KEY = 'notchwork_email_link_address';

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const logOut = () => signOut(auth);

export async function requestEmailSignInLink(email: string): Promise<void> {
  const actionCodeSettings = {
    url: `${window.location.origin}/`,
    handleCodeInApp: true,
  };
  await sendSignInLinkToEmail(auth, email, actionCodeSettings);
  try {
    window.localStorage.setItem(EMAIL_LINK_STORAGE_KEY, email);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function hasIncomingEmailSignInLink(): boolean {
  return isSignInWithEmailLink(auth, window.location.href);
}

export async function finishEmailSignInLink(emailOverride?: string): Promise<void> {
  let email = emailOverride?.trim() || '';
  if (!email) {
    try {
      email = window.localStorage.getItem(EMAIL_LINK_STORAGE_KEY) || '';
    } catch {
      email = '';
    }
  }
  if (!email) {
    throw new Error('EMAIL_REQUIRED');
  }
  await signInWithEmailLink(auth, email, window.location.href);
  try {
    window.localStorage.removeItem(EMAIL_LINK_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  window.history.replaceState({}, document.title, window.location.pathname);
}

export async function deleteCurrentFirebaseUser(): Promise<void> {
  const user = auth.currentUser;
  if (user) {
    await deleteUser(user);
  }
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
