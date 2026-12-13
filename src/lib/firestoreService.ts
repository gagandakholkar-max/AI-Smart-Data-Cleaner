import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase.ts';
import type {
  AiSuggestionRecord,
  AuditLogRecord,
  CleaningHistoryRecord,
  ColumnSchema,
  DataQualityReportRecord,
  DataRow,
  DatasetRecord,
  UserProfile,
} from '../types/cleaner.ts';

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
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function makeId(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now()}_${rand}`.slice(0, 64);
}

const CHUNK_SIZE = 150;
const BOOTSTRAP_ADMIN_EMAIL = 'gagandakholkar@gmail.com';

export async function ensureUserProfile(): Promise<UserProfile> {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Not authenticated');

  const uid = currentUser.uid;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    const isBootstrapAdmin =
      currentUser.email === BOOTSTRAP_ADMIN_EMAIL && currentUser.emailVerified;

    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      if (isBootstrapAdmin) {
        const adminRef = doc(db, 'admins', uid);
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid,
            email: (currentUser.email ?? '').slice(0, 254),
            grantedAt: serverTimestamp(),
          });
        }
      }
      return existing;
    }

    const displayName = (
      currentUser.displayName ||
      currentUser.email?.split('@')[0] ||
      'Analyst'
    ).slice(0, 100);

    const newProfile: Record<string, unknown> = {
      uid,
      email: (currentUser.email ?? 'unknown@example.com').slice(0, 254),
      displayName,
      role: isBootstrapAdmin ? 'admin' : 'user',
      status: 'active',
      totalFilesUploaded: 0,
      totalRecordsProcessed: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (currentUser.photoURL && currentUser.photoURL.length <= 500) {
      newProfile.photoURL = currentUser.photoURL;
    }

    await setDoc(userRef, newProfile);

    if (isBootstrapAdmin) {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email: (currentUser.email ?? '').slice(0, 254),
        grantedAt: serverTimestamp(),
      });
    }

    await writeAuditLog('LOGIN', uid, `Signed in as ${newProfile.email}`);
    const created = await getDoc(userRef);
    return created.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function writeAuditLog(
  action: string,
  resourceId: string,
  details: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const id = makeId('log');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      id,
      userId: user.uid,
      userEmail: (user.email ?? 'unknown@example.com').slice(0, 254),
      action: action.slice(0, 80),
      resourceId: resourceId.slice(0, 128),
      details: details.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function createDatasetWithChunks(params: {
  name: string;
  fileType: 'csv' | 'xlsx' | 'xls';
  fileSize: number;
  rows: DataRow[];
  columns: ColumnSchema[];
  qualityScore: number;
  missingCount: number;
  duplicateCount: number;
  invalidCount: number;
}): Promise<DatasetRecord> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const datasetId = makeId('ds');
  const datasetPath = `datasets/${datasetId}`;

  // Limit persisted rows to 3000 to keep storage snappy; full dataset stays active in workspace
  const rowsToPersist = params.rows.slice(0, 3000);

  const payload = {
    id: datasetId,
    ownerId: user.uid,
    ownerEmail: (user.email ?? 'unknown@example.com').slice(0, 254),
    name: params.name.slice(0, 200),
    fileType: params.fileType,
    fileSize: Math.max(0, Math.floor(params.fileSize)),
    rowCount: params.rows.length,
    cleanedRowCount: params.rows.length,
    columnCount: params.columns.length,
    columns: params.columns.slice(0, 100),
    qualityScoreBefore: params.qualityScore,
    qualityScoreAfter: params.qualityScore,
    missingCount: params.missingCount,
    duplicateCount: params.duplicateCount,
    invalidCount: params.invalidCount,
    cellsModified: 0,
    status: 'analyzed' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'datasets', datasetId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, datasetPath);
  }

  try {
    // Store both original and initial cleaned chunks
    const kinds: Array<'original' | 'cleaned'> = ['original', 'cleaned'];
    for (const kind of kinds) {
      for (let i = 0; i < rowsToPersist.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const chunkSlice = rowsToPersist.slice(i, i + CHUNK_SIZE);
        const chunkIndex = Math.floor(i / CHUNK_SIZE);
        const chunkId = `${kind}_${chunkIndex}`;
        batch.set(doc(db, 'datasets', datasetId, 'chunks', chunkId), {
          datasetId,
          ownerId: user.uid,
          kind,
          chunkIndex,
          rows: chunkSlice,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
      }
    }

    await updateDoc(doc(db, 'users', user.uid), {
      totalFilesUploaded: increment(1),
      totalRecordsProcessed: increment(params.rows.length),
      updatedAt: serverTimestamp(),
    });

    await writeAuditLog(
      'FILE_UPLOAD',
      datasetId,
      `Uploaded ${params.name.slice(0, 120)} (${params.rows.length} rows, ${params.columns.length} columns)`
    );

    const snap = await getDoc(doc(db, 'datasets', datasetId));
    return snap.data() as DatasetRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${datasetPath}/chunks`);
  }
}

export async function loadUserDatasets(isAdminUser = false): Promise<DatasetRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'datasets';
  try {
    const q = isAdminUser
      ? query(collection(db, path), orderBy('updatedAt', 'desc'), limit(50))
      : query(
          collection(db, path),
          where('ownerId', '==', user.uid),
          orderBy('updatedAt', 'desc'),
          limit(50)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DatasetRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadDatasetChunks(
  datasetId: string,
  ownerId: string,
  kind: 'original' | 'cleaned'
): Promise<DataRow[]> {
  const path = `datasets/${datasetId}/chunks`;
  try {
    const q = query(
      collection(db, 'datasets', datasetId, 'chunks'),
      where('ownerId', '==', ownerId),
      where('kind', '==', kind),
      limit(100)
    );
    const snap = await getDocs(q);
    const docs = snap.docs
      .map((d) => d.data() as { chunkIndex: number; rows: DataRow[] })
      .sort((a, b) => a.chunkIndex - b.chunkIndex);
    return docs.flatMap((d) => d.rows ?? []);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCleanedDatasetState(params: {
  dataset: DatasetRecord;
  cleanedRows: DataRow[];
  columns: ColumnSchema[];
  qualityScoreAfter: number;
  missingCount: number;
  duplicateCount: number;
  invalidCount: number;
  cellsModified: number;
  operationsApplied: string[];
  aiAssisted: boolean;
  beforeMetrics: {
    totalRows: number;
    missing: number;
    duplicates: number;
    invalid: number;
    score: number;
  };
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const { dataset } = params;
  const datasetRef = doc(db, 'datasets', dataset.id);

  try {
    await updateDoc(datasetRef, {
      cleanedRowCount: params.cleanedRows.length,
      columnCount: params.columns.length,
      columns: params.columns.slice(0, 100),
      qualityScoreAfter: params.qualityScoreAfter,
      missingCount: params.missingCount,
      duplicateCount: params.duplicateCount,
      invalidCount: params.invalidCount,
      cellsModified: params.cellsModified,
      status: 'cleaned',
      updatedAt: serverTimestamp(),
    });

    // Replace existing 'cleaned' chunks
    const oldCleanedQuery = query(
      collection(db, 'datasets', dataset.id, 'chunks'),
      where('ownerId', '==', dataset.ownerId),
      where('kind', '==', 'cleaned'),
      limit(100)
    );
    const oldSnap = await getDocs(oldCleanedQuery);
    if (!oldSnap.empty) {
      const delBatch = writeBatch(db);
      oldSnap.docs.forEach((d) => delBatch.delete(d.ref));
      await delBatch.commit();
    }

    const rowsToPersist = params.cleanedRows.slice(0, 3000);
    for (let i = 0; i < rowsToPersist.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunkSlice = rowsToPersist.slice(i, i + CHUNK_SIZE);
      const chunkIndex = Math.floor(i / CHUNK_SIZE);
      const chunkId = `cleaned_${Date.now()}_${chunkIndex}`;
      batch.set(doc(db, 'datasets', dataset.id, 'chunks', chunkId), {
        datasetId: dataset.id,
        ownerId: dataset.ownerId,
        kind: 'cleaned',
        chunkIndex,
        rows: chunkSlice,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    }

    const historyId = makeId('hist');
    await setDoc(doc(db, 'cleaningHistory', historyId), {
      id: historyId,
      datasetId: dataset.id,
      datasetName: dataset.name.slice(0, 200),
      ownerId: user.uid,
      ownerEmail: (user.email ?? 'unknown@example.com').slice(0, 254),
      operations: params.operationsApplied.slice(0, 50).map((s) => s.slice(0, 200)),
      aiAssisted: params.aiAssisted,
      originalRowCount: dataset.rowCount,
      finalRowCount: params.cleanedRows.length,
      cellsModified: params.cellsModified,
      qualityScoreBefore: dataset.qualityScoreBefore,
      qualityScoreAfter: params.qualityScoreAfter,
      status: 'completed',
      createdAt: serverTimestamp(),
    });

    const reportId = makeId('rep');
    const summaryText = `Cleaned "${dataset.name}" using ${params.operationsApplied.length} operation(s). Quality score improved from ${dataset.qualityScoreBefore}% to ${params.qualityScoreAfter}%. Missing cells: ${params.beforeMetrics.missing} -> ${params.missingCount}; Duplicates: ${params.beforeMetrics.duplicates} -> ${params.duplicateCount}; Invalid cells: ${params.beforeMetrics.invalid} -> ${params.invalidCount}.`.slice(0, 2000);

    await setDoc(doc(db, 'reports', reportId), {
      id: reportId,
      datasetId: dataset.id,
      datasetName: dataset.name.slice(0, 200),
      ownerId: user.uid,
      qualityScoreBefore: dataset.qualityScoreBefore,
      qualityScoreAfter: params.qualityScoreAfter,
      totalRowsBefore: dataset.rowCount,
      totalRowsAfter: params.cleanedRows.length,
      missingValuesBefore: params.beforeMetrics.missing,
      missingValuesAfter: params.missingCount,
      duplicatesBefore: params.beforeMetrics.duplicates,
      duplicatesAfter: params.duplicateCount,
      invalidValuesBefore: params.beforeMetrics.invalid,
      invalidValuesAfter: params.invalidCount,
      operationsApplied: params.operationsApplied.slice(0, 50).map((s) => s.slice(0, 200)),
      summary: summaryText,
      createdAt: serverTimestamp(),
    });

    await writeAuditLog(
      'CLEANING_APPLIED',
      dataset.id,
      `Applied ${params.operationsApplied.length} cleaning rule(s) to ${dataset.name}; score ${params.qualityScoreAfter}%`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `datasets/${dataset.id}`);
  }
}

export async function deleteDatasetCascade(dataset: DatasetRecord): Promise<void> {
  const path = `datasets/${dataset.id}`;
  try {
    const chunksSnap = await getDocs(
      query(
        collection(db, 'datasets', dataset.id, 'chunks'),
        where('ownerId', '==', dataset.ownerId),
        limit(100)
      )
    );
    if (!chunksSnap.empty) {
      const batch = writeBatch(db);
      chunksSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'datasets', dataset.id));
    await writeAuditLog('DATASET_DELETED', dataset.id, `Deleted dataset ${dataset.name}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAiSuggestions(
  datasetId: string,
  suggestions: Array<{
    title: string;
    description: string;
    operationType: string;
    targetColumn: string;
    impactSummary: string;
    confidence: number;
  }>
): Promise<AiSuggestionRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'aiSuggestions';
  try {
    const batch = writeBatch(db);
    const ids: string[] = [];
    suggestions.slice(0, 10).forEach((s) => {
      const id = makeId('sug');
      ids.push(id);
      batch.set(doc(db, path, id), {
        id,
        datasetId,
        ownerId: user.uid,
        title: s.title.slice(0, 200),
        description: s.description.slice(0, 1000),
        operationType: s.operationType.slice(0, 60),
        targetColumn: (s.targetColumn || '').slice(0, 120),
        impactSummary: (s.impactSummary || '').slice(0, 300),
        confidence: Math.max(0, Math.min(100, Math.round(s.confidence))),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();

    const snap = await getDocs(
      query(
        collection(db, path),
        where('ownerId', '==', user.uid),
        where('datasetId', '==', datasetId),
        limit(30)
      )
    );
    return snap.docs.map((d) => d.data() as AiSuggestionRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadAiSuggestions(datasetId: string, ownerId: string): Promise<AiSuggestionRecord[]> {
  const path = 'aiSuggestions';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', ownerId),
      where('datasetId', '==', datasetId),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AiSuggestionRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateAiSuggestionStatus(
  suggestionId: string,
  status: 'approved' | 'rejected'
): Promise<void> {
  const path = `aiSuggestions/${suggestionId}`;
  try {
    await updateDoc(doc(db, 'aiSuggestions', suggestionId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(
      status === 'approved' ? 'AI_SUGGESTION_APPROVED' : 'AI_SUGGESTION_REJECTED',
      suggestionId,
      `Marked AI suggestion as ${status}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadCleaningHistory(isAdminUser = false): Promise<CleaningHistoryRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'cleaningHistory';
  try {
    const q = isAdminUser
      ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(50))
      : query(
          collection(db, path),
          where('ownerId', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CleaningHistoryRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadQualityReports(isAdminUser = false): Promise<DataQualityReportRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'reports';
  try {
    const q = isAdminUser
      ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(50))
      : query(
          collection(db, path),
          where('ownerId', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DataQualityReportRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadAllUsersAdmin(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserRoleOrStatusAdmin(
  targetUser: UserProfile,
  updates: { role?: 'user' | 'admin'; status?: 'active' | 'suspended' }
): Promise<void> {
  const path = `users/${targetUser.uid}`;
  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
    if (updates.role === 'admin') {
      await setDoc(doc(db, 'admins', targetUser.uid), {
        uid: targetUser.uid,
        email: targetUser.email,
        grantedAt: serverTimestamp(),
      });
    } else if (updates.role === 'user') {
      const adminDoc = await getDoc(doc(db, 'admins', targetUser.uid));
      if (adminDoc.exists()) {
        await deleteDoc(doc(db, 'admins', targetUser.uid));
      }
    }
    await writeAuditLog(
      'ROLE_UPDATED',
      targetUser.uid,
      `Admin updated ${targetUser.email}: ${JSON.stringify(updates)}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadAuditLogs(isAdminUser = false): Promise<AuditLogRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'auditLogs';
  try {
    const q = isAdminUser
      ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(100))
      : query(
          collection(db, path),
          where('userId', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AuditLogRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
