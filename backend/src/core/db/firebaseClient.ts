import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore, type Query } from 'firebase-admin/firestore';
import { getStorage, type Storage } from 'firebase-admin/storage';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../../..');
const LOCAL_UPLOADS_DIR = path.resolve(BACKEND_ROOT, 'uploads');

export type StorageBackendMode = 'firebase-cloud' | 'firebase-emulator' | 'local-emulator-fallback';

interface LocalDbSchema {
  collections: Record<string, Record<string, Record<string, unknown>>>;
}

let activeMode: StorageBackendMode = 'local-emulator-fallback';
let firestoreInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let storageInstance: Storage | null = null;
let initialized = false;

// In-memory store synchronized cleanly across process for zero-config fallback when Firebase Java Emulators aren't running
const memoryStore: LocalDbSchema = {
  collections: {},
};

async function checkFirestoreEmulator(host: string, port: number, timeoutMs = 600): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`http://${host}:${port}/`, {
      method: 'GET',
      signal: controller.signal,
    });
    const contentType = res.headers.get('content-type') || '';
    const text = (await res.text()).trim();
    // Genuine Firebase Firestore Emulator responds to GET / with plain text "Ok"
    return res.ok && !contentType.includes('text/html') && text === 'Ok';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function initializeDataLayer(): Promise<StorageBackendMode> {
  if (initialized) return activeMode;
  initialized = true;

  const projectId = process.env.FIREBASE_PROJECT_ID || 'medos-local-dev';
  const bucketName = process.env.FIREBASE_STORAGE_BUCKET || `${projectId}.appspot.com`;
  const hasRealCredentials = Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  );

  if (hasRealCredentials) {
    if (!getApps().length) {
      if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
        const parsed = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON) as ServiceAccount;
        initializeApp({
          credential: cert(parsed),
          projectId,
          storageBucket: bucketName,
        });
      } else {
        initializeApp({
          credential: applicationDefault(),
          projectId,
          storageBucket: bucketName,
        });
      }
    }
    firestoreInstance = getFirestore();
    authInstance = getAuth();
    storageInstance = getStorage();
    activeMode = 'firebase-cloud';
    console.log(`[MedOS DB] Connected to Firebase Cloud Project: ${projectId}`);
    return activeMode;
  }

  // Zero-Config Local Development Mode: verify genuine Firebase Firestore Local Emulator
  const firestoreHostRaw = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const [fsHost, fsPortStr] = firestoreHostRaw.split(':');
  const fsPort = Number(fsPortStr || '8080');

  const emulatorReachable = await checkFirestoreEmulator(fsHost, fsPort);

  if (emulatorReachable) {
    process.env.FIRESTORE_EMULATOR_HOST = firestoreHostRaw;
    process.env.FIREBASE_AUTH_EMULATOR_HOST =
      process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
    process.env.FIREBASE_STORAGE_EMULATOR_HOST =
      process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';

    if (!getApps().length) {
      initializeApp({
        projectId,
        storageBucket: bucketName,
      });
    }
    firestoreInstance = getFirestore();
    authInstance = getAuth();
    storageInstance = getStorage();
    activeMode = 'firebase-emulator';
    console.log(
      `[MedOS DB] Connected to Firebase Local Emulators (Firestore ${firestoreHostRaw}, Auth ${process.env.FIREBASE_AUTH_EMULATOR_HOST}, Storage ${process.env.FIREBASE_STORAGE_EMULATOR_HOST})`
    );
    return activeMode;
  }

  activeMode = 'local-emulator-fallback';
  console.log(
    `[MedOS DB] Firebase Emulator not running on ${firestoreHostRaw}; active in Zero-Config Local Firestore-Compatible Mode.`
  );
  return activeMode;
}

export function getStorageMode(): StorageBackendMode {
  return activeMode;
}

export function getFirebaseAuth(): Auth | null {
  return authInstance;
}

function getCollectionMap(collectionPath: string): Record<string, Record<string, unknown>> {
  if (!memoryStore.collections[collectionPath]) {
    memoryStore.collections[collectionPath] = {};
  }
  return memoryStore.collections[collectionPath];
}

export const db = {
  async getDoc<T extends Record<string, unknown>>(
    collectionPath: string,
    docId: string
  ): Promise<T | null> {
    if (firestoreInstance) {
      const snap = await firestoreInstance.collection(collectionPath).doc(docId).get();
      return snap.exists ? (snap.data() as T) : null;
    }
    const col = getCollectionMap(collectionPath);
    return col[docId] ? (structuredClone(col[docId]) as T) : null;
  },

  async setDoc<T extends Record<string, unknown>>(
    collectionPath: string,
    docId: string,
    data: T,
    merge = false
  ): Promise<void> {
    if (firestoreInstance) {
      await firestoreInstance.collection(collectionPath).doc(docId).set(data, { merge });
      return;
    }
    const col = getCollectionMap(collectionPath);
    if (merge && col[docId]) {
      col[docId] = { ...col[docId], ...structuredClone(data) };
    } else {
      col[docId] = structuredClone(data);
    }
  },

  async updateDoc(
    collectionPath: string,
    docId: string,
    patch: Record<string, unknown>
  ): Promise<boolean> {
    if (firestoreInstance) {
      const ref = firestoreInstance.collection(collectionPath).doc(docId);
      const snap = await ref.get();
      if (!snap.exists) return false;
      await ref.update(patch);
      return true;
    }
    const col = getCollectionMap(collectionPath);
    if (!col[docId]) return false;
    col[docId] = { ...col[docId], ...structuredClone(patch) };
    return true;
  },

  async deleteDoc(collectionPath: string, docId: string): Promise<boolean> {
    if (firestoreInstance) {
      const ref = firestoreInstance.collection(collectionPath).doc(docId);
      const snap = await ref.get();
      if (!snap.exists) return false;
      await ref.delete();
      return true;
    }
    const col = getCollectionMap(collectionPath);
    if (!col[docId]) return false;
    delete col[docId];
    return true;
  },

  async listCollection<T extends Record<string, unknown>>(
    collectionPath: string,
    filter?: { field: string; value: unknown }
  ): Promise<T[]> {
    if (firestoreInstance) {
      let query: Query = firestoreInstance.collection(collectionPath);
      if (filter) {
        query = query.where(filter.field, '==', filter.value);
      }
      const snap = await query.get();
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as unknown as T);
    }
    const col = getCollectionMap(collectionPath);
    const items = Object.entries(col).map(([id, value]) => ({
      id,
      ...structuredClone(value),
    }));
    const filtered = filter ? items.filter((item) => (item as Record<string, unknown>)[filter.field] === filter.value) : items;
    return filtered as unknown as T[];
  },

  /**
   * High-throughput bulk writer supporting 500-row Firestore BulkWriter batches.
   */
  async bulkUpsert<T extends Record<string, unknown>>(
    collectionPath: string,
    entries: Array<{ id: string; data: T }>
  ): Promise<number> {
    if (firestoreInstance) {
      const bulkWriter = firestoreInstance.bulkWriter();
      for (const entry of entries) {
        const ref = firestoreInstance.collection(collectionPath).doc(entry.id);
        void bulkWriter.set(ref, entry.data, { merge: true });
      }
      await bulkWriter.close();
      return entries.length;
    }
    const col = getCollectionMap(collectionPath);
    for (const entry of entries) {
      col[entry.id] = { ...(col[entry.id] || {}), ...structuredClone(entry.data) };
    }
    return entries.length;
  },

  /**
   * Executes an idempotency-guarded transaction against tenants/{tenantId}/sync_idempotency/{key}.
   * Uses real Firestore runTransaction() when connected to Firebase Cloud/Emulator,
   * and an atomic check-and-claim in zero-config local fallback mode.
   */
  async claimIdempotencyKey(
    tenantId: string,
    idempotencyKey: string,
    meta: Record<string, unknown>
  ): Promise<{ alreadyProcessed: boolean; existingRecord?: Record<string, unknown> }> {
    const colPath = `tenants/${tenantId}/sync_idempotency`;
    const safeKey = idempotencyKey.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 128);

    if (firestoreInstance) {
      const docRef = firestoreInstance.collection(colPath).doc(safeKey);
      return firestoreInstance.runTransaction(async (tx) => {
        const snap = await tx.get(docRef);
        if (snap.exists) {
          return {
            alreadyProcessed: true,
            existingRecord: snap.data() as Record<string, unknown>,
          };
        }
        tx.set(docRef, {
          idempotencyKey: safeKey,
          status: 'processing',
          claimedAt: new Date().toISOString(),
          ...meta,
        });
        return { alreadyProcessed: false };
      });
    }

    const col = getCollectionMap(colPath);
    if (col[safeKey]) {
      return {
        alreadyProcessed: true,
        existingRecord: structuredClone(col[safeKey]),
      };
    }
    col[safeKey] = {
      idempotencyKey: safeKey,
      status: 'processing',
      claimedAt: new Date().toISOString(),
      ...structuredClone(meta),
    };
    return { alreadyProcessed: false };
  },
};

/**
 * Uploads binary assets (Lab PDFs, DICOM/X-Rays, Expense receipts, Rx scans)
 * to Firebase Cloud Storage / Emulator, or safely into confined backend/uploads/.
 */
export async function uploadVaultFile(
  relativeFolder: string,
  originalFilename: string,
  buffer: Buffer,
  contentType: string
): Promise<{ storagePath: string; publicUrl: string }> {
  const safeFolder = relativeFolder.replace(/[^a-zA-Z0-9/_-]/g, '');
  const safeBase = path
    .basename(originalFilename)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80);
  const fileName = `${Date.now()}_${safeBase || 'upload.bin'}`;
  const storagePath = `${safeFolder}/${fileName}`;

  if (storageInstance && activeMode !== 'local-emulator-fallback') {
    const bucket = storageInstance.bucket();
    const file = bucket.file(storagePath);
    await file.save(buffer, {
      metadata: { contentType },
      resumable: false,
    });
    const emulatorHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
    const publicUrl = emulatorHost
      ? `http://${emulatorHost}/v0/b/${bucket.name}/o/${encodeURIComponent(storagePath)}?alt=media`
      : `https://storage.googleapis.com/${bucket.name}/${storagePath}`;
    return { storagePath, publicUrl };
  }

  // Confined local storage fallback with strict path-traversal guard
  const targetDir = path.resolve(LOCAL_UPLOADS_DIR, safeFolder);
  if (targetDir !== LOCAL_UPLOADS_DIR && !targetDir.startsWith(LOCAL_UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload folder path');
  }
  fs.mkdirSync(targetDir, { recursive: true });
  const targetFile = path.resolve(targetDir, fileName);
  if (!targetFile.startsWith(LOCAL_UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload target file path');
  }
  fs.writeFileSync(targetFile, buffer);

  return {
    storagePath,
    publicUrl: `/api/v1/uploads/${storagePath}`,
  };
}

export function getLocalUploadsDir(): string {
  fs.mkdirSync(LOCAL_UPLOADS_DIR, { recursive: true });
  return LOCAL_UPLOADS_DIR;
}
