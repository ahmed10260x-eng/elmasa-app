import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  createUserWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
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

export function usernameToAuthEmail(username: string): string {
  return `${normalizeUsername(username)}@${AUTH_EMAIL_DOMAIN}`;
}

/**
 * Creates a Firebase Auth account using an isolated secondary app instance
 * so the currently signed-in admin session is never replaced or interrupted.
 */
export async function provisionAuthAccountWithoutSwitchingSession(
  username: string,
  password: string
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

  const email = usernameToAuthEmail(username);
  const credential = await createUserWithEmailAndPassword(
    secondaryAuth,
    email,
    password
  );
  const newUid = credential.user.uid;
  await signOut(secondaryAuth);
  return newUid;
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
