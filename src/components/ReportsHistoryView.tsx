import { useState } from 'react';
import { BarChart3, Download, FileCheck2 } from 'lucide-react';
import { downloadQualityReport } from '../lib/fileParser.ts';
import type {
  CleaningHistoryRecord,
  DataQualityReportRecord,
} from '../types/cleaner.ts';

interface ReportsHistoryViewProps {
  reports: DataQualityReportRecord[];
  history: CleaningHistoryRecord[];
  loading: boolean;
}

export function ReportsHistoryView({
  reports,
  history,
  loading,
}: ReportsHistoryViewProps) {
  const [selectedReportId, setSelectedReportId] = useState<string>('');
  const activeReport =
    reports.find((r) => r.id === selectedReportId) ?? reports[0] ?? null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Quality Reports &amp; Cleaning History</h1>
        <p className="text-sm text-slate-600 mt-1">
          Inspect before-and-after quality improvements, duplicate reductions, and complete cleaning job logs.
        </p>
      </div>

      {/* Data Quality Report Inspector */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-teal-700" />
            <h2 className="text-base font-semibold text-slate-900">Data Quality Comparison Report</h2>
          </div>

          {reports.length > 0 && (
            <div className="flex items-center gap-3">
              <select
                value={activeReport?.id ?? ''}
                onChange={(e) => setSelectedReportId(e.target.value)}
                className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {reports.map((rep) => (
                  <option key={rep.id} value={rep.id}>
                    {rep.datasetName} ({rep.qualityScoreBefore}% → {rep.qualityScoreAfter}%)
                  </option>
                ))}
              </select>

              {activeReport && (
                <button
                  type="button"
                  onClick={() => downloadQualityReport(activeReport)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Report
                </button>
              )}
            </div>
          )}
        </div>

        {loading ? (
          <div className="h-40 bg-slate-100 rounded-lg animate-pulse" />
        ) : !activeReport ? (
          <div className="py-10 text-center">
            <FileCheck2 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-slate-900">No quality reports generated yet</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Apply cleaning operations in the Workspace and click &ldquo;Save Cleaned Data&rdquo; to generate a before-and-after quality report.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500">Quality Score</p>
                <p className="text-xl font-semibold font-mono tabular-nums text-emerald-700 mt-1.5">
                  {activeReport.qualityScoreBefore}% → {activeReport.qualityScoreAfter}%
                </p>
              </div>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500">Total Records</p>
                <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1.5">
                  {activeReport.totalRowsBefore} → {activeReport.totalRowsAfter}
                </p>
              </div>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500">Missing Cells</p>
                <p className="text-xl font-semibold font-mono tabular-nums text-amber-700 mt-1.5">
                  {activeReport.missingValuesBefore} → {activeReport.missingValuesAfter}
                </p>
              </div>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500">Duplicate Rows</p>
                <p className="text-xl font-semibold font-mono tabular-nums text-rose-700 mt-1.5">
                  {activeReport.duplicatesBefore} → {activeReport.duplicatesAfter}
                </p>
              </div>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500">Invalid Cells</p>
                <p className="text-xl font-semibold font-mono tabular-nums text-rose-700 mt-1.5">
                  {activeReport.invalidValuesBefore} → {activeReport.invalidValuesAfter}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div>
                <h3 className="text-xs font-semibold text-slate-700 mb-2">Executive Summary</h3>
                <p className="text-sm text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-4">
                  {activeReport.summary}
                </p>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-700 mb-2">
                  Operations Applied ({activeReport.operationsApplied.length})
                </h3>
                <ul className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5 text-xs text-slate-700 max-h-40 overflow-y-auto">
                  {activeReport.operationsApplied.map((op, i) => (
                    <li key={i}>
                      <span className="font-mono text-slate-400 mr-2">{i + 1}.</span>
                      {op}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Cleaning History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Cleaning Activity History</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Chronological log of all saved cleaning jobs, record counts, and quality scores.
          </p>
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No cleaning jobs recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-3 px-4">Dataset</th>
                  <th className="py-3 px-4">Operations</th>
                  <th className="py-3 px-4 text-right">Rows (Before → After)</th>
                  <th className="py-3 px-4 text-right">Cells Modified</th>
                  <th className="py-3 px-4 text-right">Quality Delta</th>
                  <th className="py-3 px-4">Mode</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-medium text-slate-900">{item.datasetName}</td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                      {item.operations.join('; ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {item.originalRowCount} → {item.finalRowCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {item.cellsModified}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-700">
                      {item.qualityScoreBefore}% → {item.qualityScoreAfter}%
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {item.aiAssisted ? 'AI + Manual' : 'Manual Rules'}
                    </td>
                    <td className="py-3 px-4 capitalize text-emerald-700 font-medium">
                      {item.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
