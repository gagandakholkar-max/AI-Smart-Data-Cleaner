import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BarChart3,
  LayoutDashboard,
  LogOut,
  Menu,
  Shield,
  Sparkles,
  Table2,
  Upload,
  X,
} from 'lucide-react';
import { auth, logOut, signInWithGoogle, testFirestoreConnection } from './lib/firebase.ts';
import {
  createDatasetWithChunks,
  deleteDatasetCascade,
  ensureUserProfile,
  loadAiSuggestions,
  loadCleaningHistory,
  loadDatasetChunks,
  loadQualityReports,
  loadUserDatasets,
  saveAiSuggestions,
  saveCleanedDatasetState,
  updateAiSuggestionStatus,
} from './lib/firestoreService.ts';
import { analyzeDataset, executeCleaningOperation } from './lib/dataEngine.ts';
import type {
  AiSuggestionRecord,
  CleaningHistoryRecord,
  CleaningOperationRequest,
  CleaningOperationType,
  ColumnDataType,
  DataQualityReportRecord,
  DataRow,
  DatasetRecord,
  QualityMetrics,
  UserProfile,
} from './types/cleaner.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { UploadView } from './components/UploadView.tsx';
import { WorkspaceView } from './components/WorkspaceView.tsx';
import { AiAssistantView } from './components/AiAssistantView.tsx';
import { ReportsHistoryView } from './components/ReportsHistoryView.tsx';
import { AdminConsoleView } from './components/AdminConsoleView.tsx';

type NavSection =
  | 'dashboard'
  | 'upload'
  | 'workspace'
  | 'assistant'
  | 'reports'
  | 'admin';

interface UndoSnapshot {
  rows: DataRow[];
  columnTypes: Record<string, ColumnDataType>;
  modifiedKeys: Set<string>;
  operations: string[];
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [section, setSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [datasets, setDatasets] = useState<DatasetRecord[]>([]);
  const [history, setHistory] = useState<CleaningHistoryRecord[]>([]);
  const [reports, setReports] = useState<DataQualityReportRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  // Active Workspace State
  const [activeDataset, setActiveDataset] = useState<DatasetRecord | null>(null);
  const [originalRows, setOriginalRows] = useState<DataRow[]>([]);
  const [cleanedRows, setCleanedRows] = useState<DataRow[]>([]);
  const [columnTypes, setColumnTypes] = useState<Record<string, ColumnDataType>>({});
  const [appliedOperations, setAppliedOperations] = useState<string[]>([]);
  const [modifiedCellKeys, setModifiedCellKeys] = useState<Set<string>>(new Set());
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [aiAssisted, setAiAssisted] = useState(false);
  const [savingWorkspace, setSavingWorkspace] = useState(false);
  const [suggestions, setSuggestions] = useState<AiSuggestionRecord[]>([]);

  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const showNotice = useCallback((kind: 'success' | 'error', text: string) => {
    setNotice({ kind, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    void testFirestoreConnection();
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const profile = await ensureUserProfile();
          setUserProfile(profile);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Unable to load user profile.');
        }
      } else {
        setUserProfile(null);
        setDatasets([]);
        setHistory([]);
        setReports([]);
        setActiveDataset(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const refreshAppData = useCallback(async (isAdminUser: boolean) => {
    setDataLoading(true);
    try {
      const [ds, hist, reps] = await Promise.all([
        loadUserDatasets(isAdminUser),
        loadCleaningHistory(isAdminUser),
        loadQualityReports(isAdminUser),
      ]);
      setDatasets(ds);
      setHistory(hist);
      setReports(reps);
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && firebaseUser && userProfile) {
      void refreshAppData(userProfile.role === 'admin');
    }
  }, [authReady, firebaseUser, userProfile, refreshAppData]);

  const handleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setSection('dashboard');
  };

  const openDatasetInWorkspace = async (dataset: DatasetRecord) => {
    setDataLoading(true);
    try {
      const [orig, clean, sugs] = await Promise.all([
        loadDatasetChunks(dataset.id, dataset.ownerId, 'original'),
        loadDatasetChunks(dataset.id, dataset.ownerId, 'cleaned'),
        loadAiSuggestions(dataset.id, dataset.ownerId),
      ]);
      const typeMap: Record<string, ColumnDataType> = {};
      (dataset.columns ?? []).forEach((c) => {
        typeMap[c.name] = c.type;
      });

      setActiveDataset(dataset);
      setOriginalRows(orig);
      setCleanedRows(clean.length > 0 ? clean : orig.map((r) => ({ ...r })));
      setColumnTypes(typeMap);
      setAppliedOperations([]);
      setModifiedCellKeys(new Set());
      setUndoStack([]);
      setHasUnsavedChanges(false);
      setAiAssisted(false);
      setSuggestions(sugs);
      setSection('workspace');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to load dataset rows.');
    } finally {
      setDataLoading(false);
    }
  };

  const handleDatasetUploaded = async (params: {
    name: string;
    fileType: 'csv' | 'xlsx' | 'xls';
    fileSize: number;
    rows: DataRow[];
    metrics: QualityMetrics;
  }) => {
    const created = await createDatasetWithChunks({
      name: params.name,
      fileType: params.fileType,
      fileSize: params.fileSize,
      rows: params.rows,
      columns: params.metrics.columns,
      qualityScore: params.metrics.qualityScore,
      missingCount: params.metrics.missingCount,
      duplicateCount: params.metrics.duplicateCount,
      invalidCount: params.metrics.invalidCount,
    });

    const typeMap: Record<string, ColumnDataType> = {};
    params.metrics.columns.forEach((c) => {
      typeMap[c.name] = c.type;
    });

    setDatasets((prev) => [created, ...prev]);
    setActiveDataset(created);
    setOriginalRows(params.rows.map((r) => ({ ...r })));
    setCleanedRows(params.rows.map((r) => ({ ...r })));
    setColumnTypes(typeMap);
    setAppliedOperations([]);
    setModifiedCellKeys(new Set());
    setUndoStack([]);
    setHasUnsavedChanges(false);
    setAiAssisted(false);
    setSuggestions([]);
    setSection('workspace');
    showNotice('success', `Uploaded "${created.name}" (${created.rowCount.toLocaleString()} rows).`);
  };

  const handleDeleteDataset = async (dataset: DatasetRecord) => {
    await deleteDatasetCascade(dataset);
    setDatasets((prev) => prev.filter((d) => d.id !== dataset.id));
    if (activeDataset?.id === dataset.id) {
      setActiveDataset(null);
      setOriginalRows([]);
      setCleanedRows([]);
    }
    showNotice('success', `Deleted "${dataset.name}".`);
  };

  const handleApplyOperation = (req: CleaningOperationRequest, fromAi = false) => {
    const currentMetrics = analyzeDataset(cleanedRows, columnTypes);
    const result = executeCleaningOperation(cleanedRows, currentMetrics.columns, req);

    setUndoStack((prev) => [
      ...prev.slice(-14),
      {
        rows: cleanedRows.map((r) => ({ ...r })),
        columnTypes: { ...columnTypes },
        modifiedKeys: new Set(modifiedCellKeys),
        operations: [...appliedOperations],
      },
    ]);

    const nextTypes: Record<string, ColumnDataType> = {};
    result.columns.forEach((c) => {
      nextTypes[c.name] = c.type;
    });

    const nextModified = new Set(modifiedCellKeys);
    result.modifiedCellKeys.forEach((k) => nextModified.add(k));

    setCleanedRows(result.rows);
    setColumnTypes(nextTypes);
    setModifiedCellKeys(nextModified);
    if (result.operationLabel) {
      setAppliedOperations((prev) => [...prev, result.operationLabel]);
    }
    if (fromAi) setAiAssisted(true);
    setHasUnsavedChanges(true);
    showNotice('success', result.operationLabel || 'Cleaning rule applied.');
  };

  const handleInlineCellEdit = (rowIndex: number, column: string, newValue: string) => {
    const prevValue = cleanedRows[rowIndex]?.[column] ?? '';
    if (prevValue === newValue) return;

    setUndoStack((prev) => [
      ...prev.slice(-14),
      {
        rows: cleanedRows.map((r) => ({ ...r })),
        columnTypes: { ...columnTypes },
        modifiedKeys: new Set(modifiedCellKeys),
        operations: [...appliedOperations],
      },
    ]);

    setCleanedRows((prev) =>
      prev.map((row, idx) => (idx === rowIndex ? { ...row, [column]: newValue } : row))
    );
    const nextModified = new Set(modifiedCellKeys);
    nextModified.add(`${rowIndex}:${column}`);
    setModifiedCellKeys(nextModified);
    setAppliedOperations((prev) => [...prev, `Edited cell (${rowIndex + 1}, ${column})`]);
    setHasUnsavedChanges(true);
  };

  const handleUndoLast = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setCleanedRows(last.rows);
    setColumnTypes(last.columnTypes);
    setModifiedCellKeys(last.modifiedKeys);
    setAppliedOperations(last.operations);
    setUndoStack((prev) => prev.slice(0, -1));
    setHasUnsavedChanges(last.operations.length > 0);
  };

  const handleRevertToOriginal = () => {
    const origMetrics = analyzeDataset(originalRows);
    const origTypeMap: Record<string, ColumnDataType> = {};
    origMetrics.columns.forEach((c) => {
      origTypeMap[c.name] = c.type;
    });

    setCleanedRows(originalRows.map((r) => ({ ...r })));
    setColumnTypes(origTypeMap);
    setAppliedOperations([]);
    setModifiedCellKeys(new Set());
    setUndoStack([]);
    setHasUnsavedChanges(false);
    setAiAssisted(false);
    showNotice('success', 'Workspace reverted to original uploaded dataset.');
  };

  const handleSaveWorkspace = async () => {
    if (!activeDataset || !userProfile) return;
    setSavingWorkspace(true);
    try {
      const beforeMetrics = analyzeDataset(originalRows);
      const afterMetrics = analyzeDataset(cleanedRows, columnTypes);

      await saveCleanedDatasetState({
        dataset: activeDataset,
        cleanedRows,
        columns: afterMetrics.columns,
        qualityScoreAfter: afterMetrics.qualityScore,
        missingCount: afterMetrics.missingCount,
        duplicateCount: afterMetrics.duplicateCount,
        invalidCount: afterMetrics.invalidCount,
        cellsModified: modifiedCellKeys.size,
        operationsApplied:
          appliedOperations.length > 0 ? appliedOperations : ['Manual inspection & snapshot'],
        aiAssisted,
        beforeMetrics: {
          totalRows: beforeMetrics.totalRows,
          missing: beforeMetrics.missingCount,
          duplicates: beforeMetrics.duplicateCount,
          invalid: beforeMetrics.invalidCount,
          score: activeDataset.qualityScoreBefore,
        },
      });

      setHasUnsavedChanges(false);
      await refreshAppData(userProfile.role === 'admin');
      showNotice(
        'success',
        `Saved cleaned snapshot (${afterMetrics.qualityScore}% quality score) and generated report.`
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to save cleaned snapshot.');
    } finally {
      setSavingWorkspace(false);
    }
  };

  const handleSaveAiSuggestions = async (
    datasetId: string,
    items: Array<{
      title: string;
      description: string;
      operationType: string;
      targetColumn: string;
      impactSummary: string;
      confidence: number;
    }>
  ) => {
    const saved = await saveAiSuggestions(datasetId, items);
    setSuggestions(saved);
  };

  const handleApproveSuggestion = async (suggestion: AiSuggestionRecord) => {
    handleApplyOperation(
      {
        operationType: suggestion.operationType as CleaningOperationType,
        targetColumn: suggestion.targetColumn || undefined,
      },
      true
    );
    await updateAiSuggestionStatus(suggestion.id, 'approved');
    setSuggestions((prev) =>
      prev.map((s) => (s.id === suggestion.id ? { ...s, status: 'approved' } : s))
    );
  };

  const handleRejectSuggestion = async (suggestion: AiSuggestionRecord) => {
    await updateAiSuggestionStatus(suggestion.id, 'rejected');
    setSuggestions((prev) =>
      prev.map((s) => (s.id === suggestion.id ? { ...s, status: 'rejected' } : s))
    );
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Loading workspace...</div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <AuthScreen onSignIn={handleSignIn} loading={authLoading} error={authError} />;
  }

  if (userProfile?.status === 'suspended') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <h1 className="text-lg font-semibold text-slate-900">Account Suspended</h1>
          <p className="text-sm text-slate-600">
            Your workspace access has been suspended by an administrator. Contact your team lead to restore access.
          </p>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: typeof LayoutDashboard;
    adminOnly?: boolean;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'upload', label: 'Upload Dataset', icon: Upload },
    { id: 'workspace', label: 'Cleaning Workspace', icon: Table2 },
    { id: 'assistant', label: 'AI Assistant', icon: Sparkles },
    { id: 'reports', label: 'Reports & History', icon: BarChart3 },
    { id: 'admin', label: 'Admin Console', icon: Shield, adminOnly: true },
  ];

  const visibleNav = navItems.filter(
    (item) => !item.adminOnly || userProfile?.role === 'admin'
  );

  const sectionLabels: Record<NavSection, string> = {
    dashboard: 'Dashboard',
    upload: 'File Upload',
    workspace: 'Data Cleaning Workspace',
    assistant: 'AI Assistant',
    reports: 'Reports & History',
    admin: 'Administrator Console',
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white border-r border-slate-200 shrink-0">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="text-base font-bold tracking-tight font-display text-slate-900 whitespace-nowrap">
            AI Smart Data Cleaner
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-teal-700' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="px-2">
            <p className="text-sm font-medium text-slate-900 truncate">
              {userProfile?.displayName ?? firebaseUser.displayName ?? 'User'}
            </p>
            <p className="text-xs text-slate-500 truncate">
              {userProfile?.email ?? firebaseUser.email}
            </p>
            <p className="text-[11px] text-slate-400 capitalize mt-0.5">
              {userProfile?.role ?? 'user'} account
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-white h-full border-r border-slate-200 flex flex-col z-50">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-base font-bold font-display text-slate-900">
                AI Smart Data Cleaner
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                      active ? 'bg-teal-50 text-teal-800' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 truncate">
              <span className="hidden sm:inline">Workspace</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {sectionLabels[section]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setSection('upload')}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              New Dataset
            </button>
          </div>
        </header>

        {/* Inline Feedback Banner */}
        {notice && (
          <div
            className={`mx-4 lg:mx-8 mt-4 px-4 py-3 rounded-lg border text-xs font-medium flex items-center justify-between ${
              notice.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="ml-4 text-current opacity-70 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {section === 'dashboard' && (
            <DashboardView
              userProfile={userProfile}
              datasets={datasets}
              history={history}
              loading={dataLoading}
              onOpenUpload={() => setSection('upload')}
              onOpenDataset={(ds) => void openDatasetInWorkspace(ds)}
              onDeleteDataset={handleDeleteDataset}
              onOpenAiAssistant={() => setSection('assistant')}
              onOpenReports={() => setSection('reports')}
            />
          )}

          {section === 'upload' && <UploadView onDatasetReady={handleDatasetUploaded} />}

          {section === 'workspace' && (
            <WorkspaceView
              datasets={datasets}
              activeDataset={activeDataset}
              originalRows={originalRows}
              cleanedRows={cleanedRows}
              columnTypes={columnTypes}
              appliedOperations={appliedOperations}
              modifiedCellKeys={modifiedCellKeys}
              hasUnsavedChanges={hasUnsavedChanges}
              saving={savingWorkspace}
              onSelectDataset={(ds) => void openDatasetInWorkspace(ds)}
              onApplyOperation={(req) => handleApplyOperation(req, false)}
              onInlineCellEdit={handleInlineCellEdit}
              onUndoLast={handleUndoLast}
              canUndo={undoStack.length > 0}
              onRevertToOriginal={handleRevertToOriginal}
              onSaveChanges={handleSaveWorkspace}
              onOpenUpload={() => setSection('upload')}
              onOpenAiAssistant={() => setSection('assistant')}
            />
          )}

          {section === 'assistant' && (
            <AiAssistantView
              activeDataset={activeDataset}
              cleanedRows={cleanedRows}
              columnTypes={columnTypes}
              suggestions={suggestions}
              onSaveSuggestions={handleSaveAiSuggestions}
              onApproveSuggestion={handleApproveSuggestion}
              onRejectSuggestion={handleRejectSuggestion}
              onExecuteProposedAction={(req) => handleApplyOperation(req, true)}
              onOpenWorkspace={() => setSection('workspace')}
              onOpenUpload={() => setSection('upload')}
            />
          )}

          {section === 'reports' && (
            <ReportsHistoryView
              reports={reports}
              history={history}
              loading={dataLoading}
            />
          )}

          {section === 'admin' && userProfile?.role === 'admin' && (
            <AdminConsoleView
              currentUserUid={firebaseUser.uid}
              datasets={datasets}
              history={history}
            />
          )}
        </main>
      </div>
    </div>
  );
}
