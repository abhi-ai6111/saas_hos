import type { RoleKey } from '../types/medos';

const DB_NAME = 'medos_offline_queue';
const DB_VERSION = 1;
const STORE_NAME = 'outbox';

export type OfflineMutationStatus = 'pending' | 'syncing' | 'conflict' | 'failed';

export interface OfflineMutation {
  id: string;
  idempotencyKey: string;
  endpoint: string;
  method: 'POST' | 'PATCH' | 'PUT';
  payload: Record<string, unknown>;
  tenantId: string;
  actorRole: RoleKey;
  createdAt: string;
  retryCount: number;
  status: OfflineMutationStatus;
  conflictReason?: string;
}

export interface OfflineQueueSnapshot {
  online: boolean;
  syncing: boolean;
  items: OfflineMutation[];
  pendingCount: number;
  conflictCount: number;
  lastSyncedAt: string | null;
}

export interface BatchSyncResponseItem {
  idempotencyKey: string;
  endpoint: string;
  status: 'synced' | 'deduplicated' | 'conflict' | 'forbidden' | 'error';
  httpStatus: number;
  message?: string;
  data?: Record<string, unknown>;
}

export interface BatchSyncResponse {
  syncedCount: number;
  deduplicatedCount: number;
  conflictCount: number;
  results: BatchSyncResponseItem[];
}

type QueueListener = (snapshot: OfflineQueueSnapshot) => void;
type SyncExecutor = (
  mutations: OfflineMutation[],
  tenantId: string,
  actorRole: RoleKey
) => Promise<BatchSyncResponse>;

const listeners = new Set<QueueListener>();
let memoryFallbackItems: OfflineMutation[] = [];
let isSyncing = false;
let lastSyncedAt: string | null = null;
let registeredExecutor: SyncExecutor | null = null;
let toastCallback: ((msg: string) => void) | null = null;
let onlineListenersBound = false;

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openOutboxDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB outbox'));
  });
}

export async function listOfflineMutations(): Promise<OfflineMutation[]> {
  if (!hasIndexedDb()) {
    return [...memoryFallbackItems].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  try {
    const db = await openOutboxDb();
    return await new Promise<OfflineMutation[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (req.result as OfflineMutation[]) || [];
        list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [...memoryFallbackItems].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
}

async function putOfflineMutation(item: OfflineMutation): Promise<void> {
  if (!hasIndexedDb()) {
    const idx = memoryFallbackItems.findIndex((x) => x.id === item.id);
    if (idx >= 0) memoryFallbackItems[idx] = item;
    else memoryFallbackItems.push(item);
    return;
  }
  try {
    const db = await openOutboxDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const idx = memoryFallbackItems.findIndex((x) => x.id === item.id);
    if (idx >= 0) memoryFallbackItems[idx] = item;
    else memoryFallbackItems.push(item);
  }
}

export async function removeOfflineMutation(id: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryFallbackItems = memoryFallbackItems.filter((x) => x.id !== id);
    await notifyListeners();
    return;
  }
  try {
    const db = await openOutboxDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    memoryFallbackItems = memoryFallbackItems.filter((x) => x.id !== id);
  }
  await notifyListeners();
}

export function isOfflineQueueableEndpoint(endpoint: string, method?: string): boolean {
  const normalizedMethod = (method || 'GET').toUpperCase();
  if (!['POST', 'PATCH', 'PUT'].includes(normalizedMethod)) return false;
  const clean = endpoint.replace(/^\/api\/v1/, '').split('?')[0];
  return (
    clean === '/opd/tokens' ||
    clean === '/opd/vitals' ||
    /^\/opd\/tokens\/\d+\/vitals$/.test(clean) ||
    clean === '/pharmacy/dispense' ||
    clean === '/pharmacy/checkout'
  );
}

export async function getOfflineQueueSnapshot(): Promise<OfflineQueueSnapshot> {
  const items = await listOfflineMutations();
  const online = typeof navigator === 'undefined' ? true : navigator.onLine;
  const conflictCount = items.filter((i) => i.status === 'conflict').length;
  return {
    online,
    syncing: isSyncing,
    items,
    pendingCount: items.length,
    conflictCount,
    lastSyncedAt,
  };
}

async function notifyListeners(): Promise<void> {
  const snapshot = await getOfflineQueueSnapshot();
  for (const listener of listeners) {
    listener(snapshot);
  }
}

export function subscribeOfflineQueue(listener: QueueListener): () => void {
  listeners.add(listener);
  void getOfflineQueueSnapshot().then((snap) => listener(snap));
  return () => {
    listeners.delete(listener);
  };
}

export function registerOfflineSyncHandlers(
  executor: SyncExecutor,
  onToast?: (msg: string) => void
): void {
  registeredExecutor = executor;
  if (onToast) toastCallback = onToast;

  if (typeof window !== 'undefined' && !onlineListenersBound) {
    onlineListenersBound = true;
    window.addEventListener('online', () => {
      void notifyListeners();
      void replayOfflineQueue();
    });
    window.addEventListener('offline', () => {
      void notifyListeners();
      toastCallback?.('You are offline. New tokens, vitals, and pharmacy bills will sync once reconnected.');
    });
  }
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `idem-${crypto.randomUUID()}`;
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function enqueueOfflineMutation(params: {
  endpoint: string;
  method: 'POST' | 'PATCH' | 'PUT';
  payload: Record<string, unknown>;
  tenantId: string;
  actorRole: RoleKey;
}): Promise<OfflineMutation> {
  const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const item: OfflineMutation = {
    id,
    idempotencyKey: generateIdempotencyKey(),
    endpoint: params.endpoint.startsWith('/api/v1')
      ? params.endpoint
      : `/api/v1${params.endpoint.startsWith('/') ? params.endpoint : `/${params.endpoint}`}`,
    method: params.method,
    payload: params.payload,
    tenantId: params.tenantId,
    actorRole: params.actorRole,
    createdAt: new Date().toISOString(),
    retryCount: 0,
    status: 'pending',
  };

  await putOfflineMutation(item);
  await notifyListeners();
  return item;
}

/**
 * Replays pending IndexedDB mutations strictly FIFO to POST /api/v1/sync/batch.
 * Removes synced & deduplicated items, and surfaces conflicts cleanly in the outbox & toast.
 */
export async function replayOfflineQueue(): Promise<BatchSyncResponse | null> {
  if (isSyncing || !registeredExecutor) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    toastCallback?.('Still offline — your pending updates are saved safely and will sync once connected.');
    return null;
  }

  const allItems = await listOfflineMutations();
  const playable = allItems.filter((i) => i.status === 'pending' || i.status === 'failed');
  if (playable.length === 0) {
    await notifyListeners();
    return { syncedCount: 0, deduplicatedCount: 0, conflictCount: 0, results: [] };
  }

  isSyncing = true;
  for (const item of playable) {
    await putOfflineMutation({ ...item, status: 'syncing' });
  }
  await notifyListeners();

  try {
    const first = playable[0];
    const response = await registeredExecutor(playable, first.tenantId, first.actorRole);

    const outcomeMap = new Map(response.results.map((r) => [r.idempotencyKey, r]));
    let conflicts = 0;
    let synced = 0;

    for (const item of playable) {
      const outcome = outcomeMap.get(item.idempotencyKey);
      if (!outcome) {
        await putOfflineMutation({ ...item, status: 'pending', retryCount: item.retryCount + 1 });
        continue;
      }

      if (outcome.status === 'synced' || outcome.status === 'deduplicated') {
        synced += 1;
        await removeOfflineMutation(item.id);
      } else if (outcome.status === 'conflict' || outcome.status === 'forbidden') {
        conflicts += 1;
        await putOfflineMutation({
          ...item,
          status: 'conflict',
          retryCount: item.retryCount + 1,
          conflictReason: outcome.message || 'Could not sync this item — please review.',
        });
      } else {
        await putOfflineMutation({
          ...item,
          status: 'failed',
          retryCount: item.retryCount + 1,
          conflictReason: outcome.message || 'Will retry automatically',
        });
      }
    }

    lastSyncedAt = new Date().toISOString();
    if (conflicts > 0) {
      toastCallback?.(
        `Sync completed with ${conflicts} item(s) needing review. Click the status badge in the top bar.`
      );
    } else if (synced > 0) {
      toastCallback?.(`Synced ${synced} pending update(s) successfully.`);
    }

    return response;
  } catch (err) {
    for (const item of playable) {
      await putOfflineMutation({
        ...item,
        status: 'pending',
        retryCount: item.retryCount + 1,
      });
    }
    toastCallback?.(
      err instanceof Error
        ? `Offline sync postponed: ${err.message}`
        : 'Offline sync postponed due to network error.'
    );
    return null;
  } finally {
    isSyncing = false;
    await notifyListeners();
  }
}

/**
 * Generates an optimistic local response payload when a critical front-desk write
 * is intercepted offline, preserving smooth clinician UX without breaking screen state.
 */
export function buildOptimisticOfflineResponse(
  endpoint: string,
  payload: Record<string, unknown>,
  queuedItem: OfflineMutation
): Record<string, unknown> {
  const clean = endpoint.replace(/^\/api\/v1/, '').split('?')[0];

  if (clean === '/opd/tokens') {
    const tempTokenNumber = 900 + Math.floor(Math.random() * 90);
    return {
      offlineQueued: true,
      tempLocalId: queuedItem.id,
      idempotencyKey: queuedItem.idempotencyKey,
      token: {
        tokenNumber: tempTokenNumber,
        uhid: String(payload.uhid || 'OFFLINE-UHID'),
        patientName: String(payload.patientName || 'Patient'),
        ageGender: String(payload.ageGender || ''),
        doctor: String(payload.doctor || 'Dr. Rajesh Sharma'),
        estMinutes: 24,
        alertStatus: 'Alert Queued',
      },
      receipt: {
        id: `OFFLINE-${queuedItem.id.slice(-5)}`,
        patientName: String(payload.patientName || 'Patient'),
        ageGender: String(payload.ageGender || ''),
        uhid: String(payload.uhid || ''),
        doctor: String(payload.doctor || 'Dr. Rajesh Sharma'),
        paymentMode: String(payload.paymentMode || 'UPI QR'),
        status: 'UPI Paid',
        amount: Number(payload.fee ?? 500),
      },
    };
  }

  if (clean === '/opd/vitals' || /^\/opd\/tokens\/\d+\/vitals$/.test(clean)) {
    return {
      offlineQueued: true,
      tempLocalId: queuedItem.id,
      idempotencyKey: queuedItem.idempotencyKey,
      token: {
        tokenNumber: Number(payload.tokenNumber || 0),
        bp: String(payload.bp || ''),
        temp: String(payload.temp || ''),
        spo2: String(payload.spo2 || ''),
      },
    };
  }

  return {
    offlineQueued: true,
    tempLocalId: queuedItem.id,
    idempotencyKey: queuedItem.idempotencyKey,
    mode: String(payload.mode || 'COLLECT_PAYMENT'),
    invoiceId: `OFFLINE-PHM-${queuedItem.id.slice(-5)}`,
    grandTotal: 0,
    pushedAmount: 0,
    scheduleHLogged: 0,
  };
}
