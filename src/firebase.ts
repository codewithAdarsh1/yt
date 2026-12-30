import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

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
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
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

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

export async function syncWorkspaceProfileToCloud(params: {
  userId: string;
  brandName: string;
  publishingMode: 'automatic' | 'manual';
  downloadQuality: '2160p' | '1440p' | '1080p';
  timezone: string;
  theme: 'light' | 'dark';
}): Promise<void> {
  const path = `users/${params.userId}`;
  try {
    await setDoc(doc(db, 'users', params.userId), {
      ownerId: params.userId,
      brandName: params.brandName.slice(0, 80) || 'SyncFlow Creator',
      publishingMode: params.publishingMode,
      downloadQuality: params.downloadQuality,
      timezone: params.timezone.slice(0, 64) || 'UTC',
      theme: params.theme,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncScheduleToCloud(params: {
  userId: string;
  videosPerDay: number;
  timezone: string;
  dailyLimit: number;
  weeklyLimit: number;
  duplicateGuard: boolean;
}): Promise<void> {
  const path = `workspaces/${params.userId}/schedules/default`;
  try {
    await setDoc(doc(db, 'workspaces', params.userId, 'schedules', 'default'), {
      ownerId: params.userId,
      videosPerDay: Math.max(1, Math.min(50, Math.round(params.videosPerDay))),
      timezone: params.timezone.slice(0, 64) || 'UTC',
      dailyLimit: Math.max(1, Math.min(100, Math.round(params.dailyLimit))),
      weeklyLimit: Math.max(1, Math.min(500, Math.round(params.weeklyLimit))),
      duplicateGuard: params.duplicateGuard,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
