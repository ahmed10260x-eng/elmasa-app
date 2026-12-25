import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  linkWithPopup,
  reauthenticateWithCredential,
  signInAnonymously,
  signInWithCredential,
  signInWithPopup,
  signOut,
  updatePassword,
  User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = getApps().some((a) => a.name === '[DEFAULT]')
  ? getApp()
  : initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
export const ADMIN_EMAIL = 'ahmed10260x@gmail.com';
export const AUTH_EMAIL_DOMAIN = 'almasa.app';
export const DEFAULT_ADMIN_USERNAME = 'ahmed10260';

let pendingAnonymousSignIn: Promise<User | null> | null = null;
let lastAnonymousAuthErrorCode: string | null = null;

export function getLastAnonymousAuthErrorCode(): string | null {
  return lastAnonymousAuthErrorCode;
}

/**
 * Ensures there is an active Firebase Auth session (registered or anonymous)
 * and its ID token is ready BEFORE reading or writing customer-owned Firestore orders.
 * Deduplicates concurrent calls so a single browser session never mints two anonymous UIDs.
 */
export async function ensureAnonymousUser(): Promise<User | null> {
  try {
    await auth.authStateReady();
  } catch {
    // Proceed to check currentUser
  }

  if (auth.currentUser) {
    lastAnonymousAuthErrorCode = null;
    try {
      await auth.currentUser.getIdToken();
    } catch {
      // Token refresh will be attempted by Firestore SDK
    }
    return auth.currentUser;
  }

  if (pendingAnonymousSignIn) {
    return pendingAnonymousSignIn;
  }

  pendingAnonymousSignIn = (async () => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const credential = await signInAnonymously(auth);
        lastAnonymousAuthErrorCode = null;
        await credential.user.getIdToken();
        return credential.user;
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        lastAnonymousAuthErrorCode = code || 'unknown';
        if (code === 'auth/network-request-failed' && attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 600));
          continue;
        }
        if (
          code === 'auth/operation-not-allowed' ||
          code === 'auth/admin-restricted-operation'
        ) {
          console.warn(
            'Firebase Anonymous Auth is not enabled in Firebase Console (Authentication -> Sign-in method -> Anonymous).'
          );
        } else {
          console.warn('Anonymous sign-in unavailable:', code || err);
        }
        return null;
      }
    }
    return null;
  })().finally(() => {
    pendingAnonymousSignIn = null;
  });

  return pendingAnonymousSignIn;
}

export function detectInAppBrowser(): { isInApp: boolean; appName: string } {
  if (typeof navigator === 'undefined') return { isInApp: false, appName: '' };
  const ua = navigator.userAgent || '';
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua)) return { isInApp: true, appName: 'فيسبوك' };
  if (/Instagram/i.test(ua)) return { isInApp: true, appName: 'إنستجرام' };
  if (/Messenger|Orca/i.test(ua)) return { isInApp: true, appName: 'ماسنجر' };
  if (/TikTok|BytedanceWebview/i.test(ua)) return { isInApp: true, appName: 'تيك توك' };
  if (/Snapchat/i.test(ua)) return { isInApp: true, appName: 'سناب شات' };
  if (/WhatsApp/i.test(ua)) return { isInApp: true, appName: 'واتساب' };
  if (/; wv\)|WebView/i.test(ua)) return { isInApp: true, appName: 'المتصفح الداخلي' };
  return { isInApp: false, appName: '' };
}

export function getOpenInChromeUrl(): string | null {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null;
  const isAndroid = /Android/i.test(navigator.userAgent || '');
  if (!isAndroid) return null;
  const { host, pathname, search, hash } = window.location;
  return `intent://${host}${pathname}${search}${hash}#Intent;scheme=https;package=com.android.chrome;end`;
}

/**
 * Signs in with Google while upgrading an active anonymous guest session
 * (keeping the exact same UID so all previous guest orders stay linked).
 * If that Google account already exists in Firebase Auth, signs into it directly.
 */
export async function signInOrLinkWithGoogle(): Promise<{
  user: User;
  linkedFromAnonymous: boolean;
  switchedToExistingAccount: boolean;
}> {
  const current = auth.currentUser;
  if (current && current.isAnonymous) {
    try {
      const linked = await linkWithPopup(current, googleProvider);
      return {
        user: linked.user,
        linkedFromAnonymous: true,
        switchedToExistingAccount: false,
      };
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/credential-already-in-use') {
        const cred = GoogleAuthProvider.credentialFromError(
          err as Parameters<typeof GoogleAuthProvider.credentialFromError>[0]
        );
        if (cred) {
          const result = await signInWithCredential(auth, cred);
          return {
            user: result.user,
            linkedFromAnonymous: false,
            switchedToExistingAccount: true,
          };
        }
        const result = await signInWithPopup(auth, googleProvider);
        return {
          user: result.user,
          linkedFromAnonymous: false,
          switchedToExistingAccount: true,
        };
      }
      throw err;
    }
  }
  const result = await signInWithPopup(auth, googleProvider);
  return {
    user: result.user,
    linkedFromAnonymous: false,
    switchedToExistingAccount: false,
  };
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidUsernameFormat(username: string): boolean {
  return /^[a-z0-9._-]{3,32}$/.test(normalizeUsername(username));
}

export function usernameToAuthEmail(username: string, slot = 1): string {
  const clean = normalizeUsername(username);
  if (slot <= 1) {
    return `${clean}@${AUTH_EMAIL_DOMAIN}`;
  }
  return `${clean}__v${slot}@${AUTH_EMAIL_DOMAIN}`;
}

export async function getUsernameSlot(username: string): Promise<number> {
  const clean = normalizeUsername(username);
  if (!isValidUsernameFormat(clean)) return 1;
  try {
    const snap = await getDoc(doc(db, 'username_slots', clean));
    if (!snap.exists()) return 1;
    const raw = snap.data().slot;
    return typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 100
      ? raw
      : 1;
  } catch {
    return 1;
  }
}

export async function resolveAuthEmailForUsername(username: string): Promise<string> {
  const slot = await getUsernameSlot(username);
  return usernameToAuthEmail(username, slot);
}

/**
 * Advances the auth email alias slot for a deleted username so it can be reused immediately
 * even though the Firebase Web SDK cannot delete another user's Firebase Auth entry.
 */
export async function bumpUsernameSlot(username: string): Promise<number> {
  const clean = normalizeUsername(username);
  if (!isValidUsernameFormat(clean)) return 1;
  try {
    const current = await getUsernameSlot(clean);
    const nextSlot = Math.min(100, current + 1);
    await setDoc(doc(db, 'username_slots', clean), {
      slot: nextSlot,
      updatedAt: serverTimestamp(),
    });
    return nextSlot;
  } catch {
    return 1;
  }
}

/**
 * Creates a Firebase Auth account using an isolated secondary app instance
 * so the currently signed-in admin session is never replaced or interrupted.
 */
export async function provisionAuthAccountWithoutSwitchingSession(
  username: string,
  password: string,
  options?: { allowSlotFallback?: boolean }
): Promise<string> {
  const secondaryName = 'almasa-account-provisioner';
  const secondaryApp = getApps().some((a) => a.name === secondaryName)
    ? getApp(secondaryName)
    : initializeApp(firebaseConfig, secondaryName);

  let secondaryAuth;
  try {
    secondaryAuth = initializeAuth(secondaryApp, {
      persistence: inMemoryPersistence,
    });
  } catch {
    secondaryAuth = getAuth(secondaryApp);
  }

  const clean = normalizeUsername(username);
  const startSlot = await getUsernameSlot(clean);
  const maxAttempts = options?.allowSlotFallback ? 10 : 1;

  let lastError: unknown = null;
  for (let offset = 0; offset < maxAttempts; offset += 1) {
    const candidateSlot = startSlot + offset;
    if (candidateSlot > 100) break;
    const email = usernameToAuthEmail(clean, candidateSlot);
    try {
      const credential = await createUserWithEmailAndPassword(
        secondaryAuth,
        email,
        password
      );
      const newUid = credential.user.uid;
      await signOut(secondaryAuth);
      if (candidateSlot !== startSlot) {
        try {
          await setDoc(doc(db, 'username_slots', clean), {
            slot: candidateSlot,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal; admins can still retry
        }
      }
      return newUid;
    } catch (err) {
      lastError = err;
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/email-already-in-use' && options?.allowSlotFallback) {
        continue;
      }
      throw err;
    }
  }
  throw lastError ?? new Error('PROVISION_FAILED');
}

export async function changeCurrentUserPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw { code: 'auth/user-not-found' };
  }
  const hasPasswordProvider = user.providerData.some(
    (p) => p.providerId === 'password'
  );
  if (!hasPasswordProvider) {
    throw { code: 'auth/no-password-provider' };
  }
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

export function mapAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  if (code === 'auth/operation-not-allowed') {
    return 'OPERATION_NOT_ALLOWED';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'اسم المستخدم أو كلمة المرور غير صحيحة.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'اسم المستخدم هذا مسجل بالفعل. اختر اسماً آخر.';
  }
  if (code === 'auth/weak-password') {
    return 'كلمة المرور ضعيفة جداً. استخدم 8 أحرف وأرقام على الأقل.';
  }
  if (code === 'auth/too-many-requests') {
    return 'محاولات دخول كثيرة. انتظر قليلاً ثم حاول مرة أخرى.';
  }
  if (code === 'auth/invalid-email') {
    return 'اسم المستخدم يجب أن يكون بحروف إنجليزية وأرقام فقط (3 إلى 32 حرفاً).';
  }
  if (code === 'auth/requires-recent-login') {
    return 'يرجى تسجيل الخروج والدخول مرة أخرى ثم إعادة محاولة تغيير كلمة المرور.';
  }
  if (code === 'auth/no-password-provider') {
    return 'هذا الحساب مسجل عبر Google — يمكنك تغيير كلمة المرور من إعدادات حساب Google.';
  }
  return 'تعذر إتمام العملية حالياً. تأكد من الاتصال بالإنترنت وحاول مرة أخرى.';
}

export function mapGoogleAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const hostname =
    typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/unauthorized-domain') {
    return `نطاق التطبيق الحالي غير مصرح به في Firebase Authentication (${hostname}). أضفه من: Firebase Console ← Authentication ← Settings ← Authorized domains.`;
  }
  if (code === 'auth/popup-blocked') {
    return 'المتصفح حجب نافذة تسجيل الدخول المنبثقة. اسمح بالنوافذ المنبثقة (Pop-ups) لهذا الموقع أو افتح التطبيق في تبويب مستقل ثم حاول مرة أخرى.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'تم إغلاق نافذة تسجيل الدخول بحساب Google قبل إتمام العملية. حاول مرة أخرى.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'تم إلغاء محاولة الدخول السابقة. اضغط على زر دخول Google مرة أخرى.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'تسجيل الدخول بحساب Google غير مفعّل في Firebase Console (Authentication ← Sign-in method ← Google).';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'هذا البريد مسجل بطريقة دخول أخرى. استخدم اسم المستخدم وكلمة المرور أو حساب Google مختلف.';
  }
  if (code === 'auth/network-request-failed') {
    return 'تعذر الاتصال بخوادم Google. تأكد من الاتصال بالإنترنت وحاول مرة أخرى.';
  }
  if (code === 'auth/internal-error') {
    return 'حدث خطأ مؤقت من Google أثناء فتح نافذة الدخول. جرّب فتح التطبيق في تبويب جديد وحاول مرة أخرى.';
  }
  return code
    ? `تعذر تسجيل الدخول بحساب Google (رمز الخطأ: ${code}).`
    : 'تعذر تسجيل الدخول بحساب Google. تأكد من السماح بالنوافذ المنبثقة وحاول مرة أخرى.';
}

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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
