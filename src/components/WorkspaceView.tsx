import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Undo2,
} from 'lucide-react';
import {
  analyzeDataset,
  findColumnDuplicateRowIndices,
  isMissingValue,
} from '../lib/dataEngine.ts';
import { downloadCleanedCsv, downloadCleanedExcel } from '../lib/fileParser.ts';
import type {
  CleaningOperationRequest,
  ColumnDataType,
  DataRow,
  DatasetRecord,
} from '../types/cleaner.ts';

interface WorkspaceViewProps {
  datasets: DatasetRecord[];
  activeDataset: DatasetRecord | null;
  originalRows: DataRow[];
  cleanedRows: DataRow[];
  columnTypes: Record<string, ColumnDataType>;
  appliedOperations: string[];
  modifiedCellKeys: Set<string>;
  hasUnsavedChanges: boolean;
  saving: boolean;
  onSelectDataset: (dataset: DatasetRecord) => void;
  onApplyOperation: (req: CleaningOperationRequest) => void;
  onInlineCellEdit: (rowIndex: number, column: string, newValue: string) => void;
  onUndoLast: () => void;
  canUndo: boolean;
  onRevertToOriginal: () => void;
  onSaveChanges: () => Promise<void>;
  onOpenUpload: () => void;
  onOpenAiAssistant: () => void;
}

type ViewMode = 'cleaned' | 'original' | 'diff';
type RowFilter = 'all' | 'missing' | 'duplicates' | 'invalid' | 'modified';
type ToolTab = 'missing' | 'duplicates' | 'standardize' | 'transform';

const PAGE_SIZE = 50;

export function WorkspaceView({
  datasets,
  activeDataset,
  originalRows,
  cleanedRows,
  columnTypes,
  appliedOperations,
  modifiedCellKeys,
  hasUnsavedChanges,
  saving,
  onSelectDataset,
  onApplyOperation,
  onInlineCellEdit,
  onUndoLast,
  canUndo,
  onRevertToOriginal,
  onSaveChanges,
  onOpenUpload,
  onOpenAiAssistant,
}: WorkspaceViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('cleaned');
  const [rowFilter, setRowFilter] = useState<RowFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(0);
  const [toolTab, setToolTab] = useState<ToolTab>('missing');

  // Tool states
  const [selectedCol, setSelectedCol] = useState<string>('');
  const [customFillValue, setCustomFillValue] = useState('');
  const [renameTarget, setRenameTarget] = useState('');
  const [newColType, setNewColType] = useState<ColumnDataType>('string');
  const [findValue, setFindValue] = useState('');
  const [replaceValue, setReplaceValue] = useState('');
  const [useRegex, setUseRegex] = useState(false);

  // Inline cell editing
  const [editingCell, setEditingCell] = useState<{ rowIndex: number; column: string; value: string } | null>(null);

  const displayRows = viewMode === 'original' ? originalRows : cleanedRows;
  const metrics = useMemo(
    () => analyzeDataset(displayRows, viewMode === 'original' ? undefined : columnTypes),
    [displayRows, viewMode, columnTypes]
  );

  const effectiveCol = useMemo(() => {
    if (selectedCol && metrics.columns.some((c) => c.name === selectedCol)) {
      return selectedCol;
    }
    return metrics.columns[0]?.name ?? '';
  }, [selectedCol, metrics.columns]);

  const issueLookup = useMemo(() => {
    const map = new Map<string, { kind: 'missing' | 'invalid'; reason: string }>();
    metrics.issues.forEach((issue) => {
      map.set(`${issue.rowIndex}:${issue.column}`, { kind: issue.kind, reason: issue.reason });
    });
    return map;
  }, [metrics.issues]);

  const duplicateRowSet = useMemo(
    () => new Set(metrics.duplicateRowIndices),
    [metrics.duplicateRowIndices]
  );

  const columnDuplicateCount = useMemo(() => {
    if (!effectiveCol) return 0;
    return findColumnDuplicateRowIndices(cleanedRows, effectiveCol).length;
  }, [cleanedRows, effectiveCol]);

  const filteredRowIndices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const indices: number[] = [];

    displayRows.forEach((row, idx) => {
      if (rowFilter === 'duplicates' && !duplicateRowSet.has(idx)) return;
      if (rowFilter === 'missing') {
        const hasMissing = metrics.columns.some((c) => isMissingValue(row[c.name]));
        if (!hasMissing) return;
      }
      if (rowFilter === 'invalid') {
        const hasInvalid = metrics.columns.some(
          (c) => issueLookup.get(`${idx}:${c.name}`)?.kind === 'invalid'
        );
        if (!hasInvalid) return;
      }
      if (rowFilter === 'modified') {
        const hasMod = metrics.columns.some((c) => modifiedCellKeys.has(`${idx}:${c.name}`));
        if (!hasMod) return;
      }

      if (q) {
        const matches = Object.values(row).some((val) => val.toLowerCase().includes(q));
        if (!matches) return;
      }

      indices.push(idx);
    });

    return indices;
  }, [displayRows, rowFilter, duplicateRowSet, metrics.columns, issueLookup, modifiedCellKeys, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredRowIndices.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pagedIndices = filteredRowIndices.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  if (!activeDataset) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center max-w-2xl mx-auto mt-8">
        <FileSpreadsheet className="w-10 h-10 text-slate-300 mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-slate-900">No Active Dataset Selected</h2>
        <p className="text-sm text-slate-600 mt-1.5 mb-6">
          Upload a CSV or Excel dataset, or select an existing dataset from your library to inspect and clean records.
        </p>
        <button
          type="button"
          onClick={onOpenUpload}
          className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
        >
          Upload Dataset
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Dataset Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <label htmlFor="dataset-switcher" className="sr-only">
              Active Dataset
            </label>
            <select
              id="dataset-switcher"
              value={activeDataset.id}
              onChange={(e) => {
                const found = datasets.find((d) => d.id === e.target.value);
                if (found) onSelectDataset(found);
              }}
              className="text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2 font-mono tabular-nums">
            <span>{metrics.totalRows.toLocaleString()} rows</span>
            <span aria-hidden="true">·</span>
            <span>{metrics.totalColumns} cols</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-700">{metrics.missingCount} missing</span>
            <span aria-hidden="true">·</span>
            <span className="text-rose-700">{metrics.duplicateCount} duplicates</span>
            <span aria-hidden="true">·</span>
            <span className="text-rose-700">{metrics.invalidCount} invalid</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-emerald-700">
              Quality: {metrics.qualityScore}%
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenAiAssistant}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            AI Audit
          </button>

          <button
            type="button"
            onClick={onUndoLast}
            disabled={!canUndo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Undo
          </button>

          <button
            type="button"
            onClick={onRevertToOriginal}
            disabled={appliedOperations.length === 0 && !hasUnsavedChanges}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Revert
          </button>

          <button
            type="button"
            onClick={() => downloadCleanedCsv(activeDataset.name, cleanedRows)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>

          <button
            type="button"
            onClick={() => void downloadCleanedExcel(activeDataset.name, cleanedRows)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>

          <button
            type="button"
            onClick={() => void onSaveChanges()}
            disabled={saving || !hasUnsavedChanges}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : hasUnsavedChanges ? 'Save Cleaned Data' : 'Saved'}
          </button>
        </div>
      </div>

      {/* Main Split: Spreadsheet Grid + Cleaning Operations Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Data Grid (8 cols) */}
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Grid Controls Bar */}
          <div className="p-3.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'cleaned', label: 'Cleaned' },
                    { id: 'original', label: 'Original' },
                    { id: 'diff', label: 'Before / After' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setViewMode(mode.id);
                      setPage(0);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      viewMode === mode.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg overflow-x-auto">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'missing', label: 'Missing' },
                    { id: 'duplicates', label: 'Duplicates' },
                    { id: 'invalid', label: 'Invalid' },
                    { id: 'modified', label: 'Modified' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setRowFilter(f.id);
                      setPage(0);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      rowFilter === f.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full lg:w-56 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(0);
                }}
                placeholder="Search rows..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          {/* Spreadsheet Table */}
          <div className="overflow-x-auto max-h-[600px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-mono text-slate-500 border-r border-slate-200 w-16">
                    Row
                  </th>
                  {metrics.columns.map((col) => (
                    <th
                      key={col.name}
                      onClick={() => setSelectedCol(col.name)}
                      className={`py-2 px-3 border-r border-slate-200 min-w-[140px] cursor-pointer transition-colors ${
                        effectiveCol === col.name ? 'bg-teal-50/70' : 'hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 truncate">{col.name}</span>
                        <span className="text-[11px] font-normal text-slate-500 capitalize shrink-0">
                          {col.type}
                        </span>
                      </div>
                      {(col.missingCount > 0 || col.invalidCount > 0) && (
                        <div className="text-[11px] font-mono tabular-nums mt-0.5 flex items-center gap-2">
                          {col.missingCount > 0 && (
                            <span className="text-amber-700">{col.missingCount} empty</span>
                          )}
                          {col.invalidCount > 0 && (
                            <span className="text-rose-700">{col.invalidCount} invalid</span>
                          )}
                        </div>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {pagedIndices.length === 0 ? (
                  <tr>
                    <td
                      colSpan={metrics.columns.length + 1}
                      className="py-12 text-center text-slate-500"
                    >
                      No matching rows found for the active filter.
                    </td>
                  </tr>
                ) : (
                  pagedIndices.map((rowIndex) => {
                    const row = displayRows[rowIndex];
                    const isDup = duplicateRowSet.has(rowIndex);
                    const origRow = originalRows[rowIndex];

                    return (
                      <tr
                        key={rowIndex}
                        className={`h-10 transition-colors ${
                          isDup ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-500 border-r border-slate-200 whitespace-nowrap">
                          <span>{rowIndex + 1}</span>
                          {isDup && (
                            <span className="ml-1.5 text-[10px] font-semibold text-rose-700">
                              Dup
                            </span>
                          )}
                        </td>

                        {metrics.columns.map((col) => {
                          const val = row[col.name] ?? '';
                          const issue = issueLookup.get(`${rowIndex}:${col.name}`);
                          const isMod = viewMode !== 'original' && modifiedCellKeys.has(`${rowIndex}:${col.name}`);
                          const isEditing =
                            editingCell?.rowIndex === rowIndex && editingCell?.column === col.name;

                          let cellBg = '';
                          if (issue?.kind === 'missing') {
                            cellBg = 'bg-amber-50/80 text-amber-800';
                          } else if (issue?.kind === 'invalid') {
                            cellBg = 'bg-rose-50/80 text-rose-800';
                          } else if (isMod) {
                            cellBg = 'bg-emerald-50/70 text-emerald-900';
                          }

                          return (
                            <td
                              key={col.name}
                              title={issue?.reason ?? (isMod ? 'Modified during cleaning' : 'Double-click to edit')}
                              onDoubleClick={() => {
                                if (viewMode !== 'original') {
                                  setEditingCell({ rowIndex, column: col.name, value: val });
                                }
                              }}
                              className={`py-2 px-3 border-r border-slate-100 max-w-[240px] truncate ${cellBg} ${
                                col.type === 'number' ? 'font-mono tabular-nums text-right' : ''
                              }`}
                            >
                              {isEditing ? (
                                <input
                                  autoFocus
                                  type="text"
                                  value={editingCell.value}
                                  onChange={(e) =>
                                    setEditingCell({ ...editingCell, value: e.target.value })
                                  }
                                  onBlur={() => {
                                    onInlineCellEdit(rowIndex, col.name, editingCell.value);
                                    setEditingCell(null);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      onInlineCellEdit(rowIndex, col.name, editingCell.value);
                                      setEditingCell(null);
                                    } else if (e.key === 'Escape') {
                                      setEditingCell(null);
                                    }
                                  }}
                                  className="w-full px-1.5 py-0.5 text-xs bg-white border border-teal-600 rounded focus:outline-none text-slate-900"
                                />
                              ) : viewMode === 'diff' && isMod && origRow ? (
                                <div className="flex items-center gap-1.5 truncate">
                                  <span className="line-through text-slate-400 truncate">
                                    {origRow[col.originalName] || 'Empty'}
                                  </span>
                                  <span aria-hidden="true">→</span>
                                  <span className="font-medium text-emerald-800 truncate">
                                    {val || 'Empty'}
                                  </span>
                                </div>
                              ) : isMissingValue(val) ? (
                                <span className="italic text-amber-700">Missing</span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 truncate">
                                  {issue?.kind === 'invalid' && (
                                    <AlertTriangle className="w-3 h-3 text-rose-700 shrink-0" />
                                  )}
                                  <span className="truncate">{val}</span>
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              Showing {pagedIndices.length} of {filteredRowIndices.length} matching rows
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="px-2.5 py-1 bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <span className="font-mono tabular-nums">
                Page {safePage + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                className="px-2.5 py-1 bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        </div>

        {/* Right: Cleaning Operations Panel (4 cols) */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Cleaning Operations</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Target a column or run dataset-wide rules. Double-click any cell to edit manually.
            </p>
          </div>

          {/* Target Column Selector */}
          <div>
            <label htmlFor="target-col-select" className="block text-xs font-medium text-slate-700 mb-1.5">
              Target Column
            </label>
            <select
              id="target-col-select"
              value={effectiveCol}
              onChange={(e) => setSelectedCol(e.target.value)}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {metrics.columns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.type})
                </option>
              ))}
            </select>
          </div>

          {/* 4-Tab Operations Switcher */}
          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'missing', label: 'Missing' },
                { id: 'duplicates', label: 'Duplicates' },
                { id: 'standardize', label: 'Format' },
                { id: 'transform', label: 'Transform' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setToolTab(t.id)}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  toolTab === t.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          {toolTab === 'missing' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onApplyOperation({ operationType: 'impute_mean', targetColumn: effectiveCol })
                  }
                  className="px-2.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                >
                  Fill Mean
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onApplyOperation({ operationType: 'impute_median', targetColumn: effectiveCol })
                  }
                  className="px-2.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                >
                  Fill Median
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onApplyOperation({ operationType: 'impute_mode', targetColumn: effectiveCol })
                  }
                  className="px-2.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                >
                  Fill Mode
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={customFillValue}
                  onChange={(e) => setCustomFillValue(e.target.value)}
                  placeholder="Custom replacement value..."
                  className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <button
                  type="button"
                  onClick={() => {
                    onApplyOperation({
                      operationType: 'impute_constant',
                      targetColumn: effectiveCol,
                      params: { constantValue: customFillValue },
                    });
                    setCustomFillValue('');
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Fill
                </button>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    onApplyOperation({ operationType: 'drop_missing_rows', targetColumn: effectiveCol })
                  }
                  className="w-full px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg text-left transition-colors cursor-pointer"
                >
                  Remove rows missing &ldquo;{effectiveCol}&rdquo;
                </button>
                <button
                  type="button"
                  onClick={() => onApplyOperation({ operationType: 'drop_missing_rows' })}
                  className="w-full px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg text-left transition-colors cursor-pointer"
                >
                  Remove all rows with any missing cell
                </button>
              </div>
            </div>
          )}

          {toolTab === 'duplicates' && (
            <div className="space-y-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600">Exact duplicate rows:</span>
                  <span className="font-mono font-semibold tabular-nums text-rose-700">
                    {metrics.duplicateCount}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Duplicates in &ldquo;{effectiveCol}&rdquo;:</span>
                  <span className="font-mono font-semibold tabular-nums text-amber-700">
                    {columnDuplicateCount}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={metrics.duplicateCount === 0}
                onClick={() => onApplyOperation({ operationType: 'remove_exact_duplicates' })}
                className="w-full px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
              >
                Remove Exact Duplicate Rows
              </button>

              <button
                type="button"
                disabled={columnDuplicateCount === 0}
                onClick={() =>
                  onApplyOperation({
                    operationType: 'remove_column_duplicates',
                    targetColumn: effectiveCol,
                  })
                }
                className="w-full px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
              >
                Deduplicate by &ldquo;{effectiveCol}&rdquo;
              </button>
            </div>
          )}

          {toolTab === 'standardize' && (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => onApplyOperation({ operationType: 'trim_whitespace' })}
                className="w-full px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-left cursor-pointer"
              >
                Trim Extra Whitespace (All Columns)
              </button>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onApplyOperation({ operationType: 'normalize_case_title', targetColumn: effectiveCol })
                  }
                  className="px-2 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                >
                  Title Case
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onApplyOperation({ operationType: 'normalize_case_lower', targetColumn: effectiveCol })
                  }
                  className="px-2 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                >
                  lowercase
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onApplyOperation({ operationType: 'normalize_case_upper', targetColumn: effectiveCol })
                  }
                  className="px-2 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                >
                  UPPERCASE
                </button>
              </div>

              <button
                type="button"
                onClick={() => onApplyOperation({ operationType: 'standardize_dates' })}
                className="w-full px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-left cursor-pointer"
              >
                Standardize Date Columns (YYYY-MM-DD)
              </button>

              <button
                type="button"
                onClick={() => onApplyOperation({ operationType: 'standardize_phones' })}
                className="w-full px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-left cursor-pointer"
              >
                Standardize Phone Numbers
              </button>

              <button
                type="button"
                onClick={() => onApplyOperation({ operationType: 'normalize_column_names' })}
                className="w-full px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-left cursor-pointer"
              >
                Normalize Column Headers (snake_case)
              </button>
            </div>
          )}

          {toolTab === 'transform' && (
            <div className="space-y-3.5">
              {/* Rename Column */}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={renameTarget}
                  onChange={(e) => setRenameTarget(e.target.value)}
                  placeholder={`Rename "${effectiveCol}"...`}
                  className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <button
                  type="button"
                  disabled={!renameTarget.trim()}
                  onClick={() => {
                    onApplyOperation({
                      operationType: 'rename_column',
                      targetColumn: effectiveCol,
                      params: { newName: renameTarget },
                    });
                    setRenameTarget('');
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-40 rounded-lg cursor-pointer"
                >
                  Rename
                </button>
              </div>

              {/* Change Data Type */}
              <div className="flex gap-2">
                <select
                  value={newColType}
                  onChange={(e) => setNewColType(e.target.value as ColumnDataType)}
                  className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="string">Text (string)</option>
                  <option value="number">Number</option>
                  <option value="email">Email</option>
                  <option value="phone">Phone</option>
                  <option value="date">Date</option>
                  <option value="boolean">Boolean</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    onApplyOperation({
                      operationType: 'change_column_type',
                      targetColumn: effectiveCol,
                      params: { newType: newColType },
                    })
                  }
                  className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Set Type
                </button>
              </div>

              {/* Sort Rows */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onApplyOperation({
                      operationType: 'sort_rows',
                      targetColumn: effectiveCol,
                      params: { sortDirection: 'asc' },
                    })
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  Sort A → Z
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onApplyOperation({
                      operationType: 'sort_rows',
                      targetColumn: effectiveCol,
                      params: { sortDirection: 'desc' },
                    })
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  Sort Z → A
                </button>
              </div>

              {/* Find & Replace */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <p className="text-xs font-medium text-slate-800">Find &amp; Replace in Column</p>
                <input
                  type="text"
                  value={findValue}
                  onChange={(e) => setFindValue(e.target.value)}
                  placeholder="Find text or pattern..."
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                />
                <input
                  type="text"
                  value={replaceValue}
                  onChange={(e) => setReplaceValue(e.target.value)}
                  placeholder="Replace with..."
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                />
                <div className="flex items-center justify-between pt-1">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useRegex}
                      onChange={(e) => setUseRegex(e.target.checked)}
                    />
                    Use Regex
                  </label>
                  <button
                    type="button"
                    disabled={!findValue}
                    onClick={() => {
                      onApplyOperation({
                        operationType: 'find_replace',
                        targetColumn: effectiveCol,
                        params: { findValue, replaceValue, useRegex },
                      });
                      setFindValue('');
                      setReplaceValue('');
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-40 rounded cursor-pointer"
                  >
                    Replace All
                  </button>
                </div>
              </div>

              <div className="pt-1 space-y-2">
                <button
                  type="button"
                  onClick={() => onApplyOperation({ operationType: 'remove_invalid_emails' })}
                  className="w-full px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg text-left cursor-pointer"
                >
                  Remove Rows with Invalid Emails
                </button>
                <button
                  type="button"
                  disabled={metrics.columns.length <= 1}
                  onClick={() =>
                    onApplyOperation({ operationType: 'drop_column', targetColumn: effectiveCol })
                  }
                  className="w-full px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 disabled:opacity-40 rounded-lg text-left cursor-pointer"
                >
                  Delete Column &ldquo;{effectiveCol}&rdquo;
                </button>
              </div>
            </div>
          )}

          {/* Applied Operations Log */}
          {appliedOperations.length > 0 && (
            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-700 mb-2">
                Pending / Applied Operations ({appliedOperations.length})
              </h3>
              <ul className="space-y-1.5 max-h-36 overflow-y-auto text-xs text-slate-600">
                {appliedOperations.map((op, i) => (
                  <li key={`${op}-${i}`} className="flex items-start gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                    <span>{op}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
