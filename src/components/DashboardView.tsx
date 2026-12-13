import {
  ArrowUpRight,
  FileSpreadsheet,
  FolderOpen,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  CleaningHistoryRecord,
  DatasetRecord,
  UserProfile,
} from '../types/cleaner.ts';

interface DashboardViewProps {
  userProfile: UserProfile | null;
  datasets: DatasetRecord[];
  history: CleaningHistoryRecord[];
  loading: boolean;
  onOpenUpload: () => void;
  onOpenDataset: (dataset: DatasetRecord) => void;
  onDeleteDataset: (dataset: DatasetRecord) => Promise<void>;
  onOpenAiAssistant: () => void;
  onOpenReports: () => void;
}

export function DashboardView({
  userProfile,
  datasets,
  history,
  loading,
  onOpenUpload,
  onOpenDataset,
  onDeleteDataset,
  onOpenAiAssistant,
  onOpenReports,
}: DashboardViewProps) {
  const totalFiles = datasets.length;
  const totalRecords = datasets.reduce((sum, d) => sum + d.rowCount, 0);
  const avgScore =
    datasets.length > 0
      ? Math.round(
          (datasets.reduce((sum, d) => sum + d.qualityScoreAfter, 0) / datasets.length) * 10
        ) / 10
      : 0;
  const issuesDetected = datasets.reduce(
    (sum, d) => sum + d.missingCount + d.duplicateCount + d.invalidCount,
    0
  );

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Welcome back, {userProfile?.displayName ?? 'Analyst'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Monitor dataset quality scores, inspect detected anomalies, and resume cleaning workflows.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenUpload}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Upload Dataset
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Uploaded Datasets</p>
          <p className="text-2xl font-semibold text-slate-900 mt-2 font-mono tabular-nums">
            {totalFiles}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">CSV and Excel workbooks</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Records</p>
          <p className="text-2xl font-semibold text-slate-900 mt-2 font-mono tabular-nums">
            {totalRecords.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">Analyzed across workspaces</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Average Quality Score</p>
          <p className="text-2xl font-semibold text-emerald-700 mt-2 font-mono tabular-nums">
            {datasets.length > 0 ? `${avgScore}%` : '--'}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">Weighted completeness &amp; validity</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Active Issues</p>
          <p className="text-2xl font-semibold text-amber-700 mt-2 font-mono tabular-nums">
            {issuesDetected.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">Missing, duplicate, or invalid cells</p>
        </div>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Recent Datasets Table */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Your Datasets</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Select a dataset to open the spreadsheet cleaning workspace.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenUpload}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Add New File
            </button>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : datasets.length === 0 ? (
            <div className="p-12 text-center">
              <FileSpreadsheet className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-semibold text-slate-900">No datasets uploaded yet</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                Upload a CSV or Excel file, or load one of the built-in sample datasets to explore cleaning and AI recommendations.
              </p>
              <button
                type="button"
                onClick={onOpenUpload}
                className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Go to File Upload
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Dataset Name</th>
                    <th className="py-3 px-4 text-right">Rows</th>
                    <th className="py-3 px-4 text-right">Issues</th>
                    <th className="py-3 px-4 text-right">Quality</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {datasets.map((ds) => {
                    const totalIssues = ds.missingCount + ds.duplicateCount + ds.invalidCount;
                    return (
                      <tr key={ds.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => onOpenDataset(ds)}
                            className="font-medium text-slate-900 hover:text-teal-700 text-left cursor-pointer"
                          >
                            {ds.name}
                          </button>
                          <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                            <span className="uppercase">{ds.fileType}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{ds.columnCount} columns</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {ds.cleanedRowCount.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <span className={totalIssues > 0 ? 'text-amber-700 font-medium' : 'text-slate-500'}>
                            {totalIssues}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                          <span
                            className={
                              ds.qualityScoreAfter >= 90
                                ? 'text-emerald-700'
                                : ds.qualityScoreAfter >= 70
                                  ? 'text-amber-700'
                                  : 'text-rose-700'
                            }
                          >
                            {ds.qualityScoreAfter}%
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 capitalize">
                          {ds.status}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenDataset(ds)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              Open
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteDataset(ds)}
                              aria-label={`Delete ${ds.name}`}
                              className="p-1.5 text-slate-400 hover:text-rose-700 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent Cleaning Activity & Quick Actions */}
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-900">Recent Activity</h2>
              <button
                type="button"
                onClick={onOpenReports}
                className="text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
              >
                View All
              </button>
            </div>

            {history.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                Completed cleaning jobs and quality score improvements will appear here.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {history.slice(0, 5).map((item) => (
                  <div key={item.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {item.datasetName}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-emerald-700 shrink-0">
                        {item.qualityScoreBefore}% → {item.qualityScoreAfter}%
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                      <span>{item.operations.length} operation(s)</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{item.cellsModified} cells updated</span>
                      {item.aiAssisted && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>AI-assisted</span>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900 mb-2">
              Quick Cleaning Workflows
            </h2>
            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Jump directly into natural-language dataset auditing or inspect before-and-after reports.
            </p>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onOpenAiAssistant}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <span>Launch AI Cleaning Assistant</span>
                <ArrowUpRight className="w-4 h-4 text-slate-500" />
              </button>
              <button
                type="button"
                onClick={onOpenReports}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <span>View Data Quality Reports</span>
                <ArrowUpRight className="w-4 h-4 text-slate-500" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
