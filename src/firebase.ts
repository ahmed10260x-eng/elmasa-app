import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  signOut,
  updatePassword,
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
export const ADMIN_EMAIL = 'ahmed10260x@gmail.com';
export const AUTH_EMAIL_DOMAIN = 'almasa.app';
export const DEFAULT_ADMIN_USERNAME = 'ahmed10260';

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
