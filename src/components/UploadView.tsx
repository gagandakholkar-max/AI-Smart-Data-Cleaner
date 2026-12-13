import React, { useRef, useState } from 'react';
import { Upload, FileSpreadsheet, CheckCircle2, AlertCircle, Sparkles, Download } from 'lucide-react';
import { downloadSampleCsv, parseUploadedFile, SAMPLE_DATASETS } from '../lib/fileParser.ts';
import { analyzeDataset } from '../lib/dataEngine.ts';
import type { DataRow, QualityMetrics } from '../types/cleaner.ts';

interface UploadViewProps {
  onDatasetReady: (params: {
    name: string;
    fileType: 'csv' | 'xlsx' | 'xls';
    fileSize: number;
    rows: DataRow[];
    metrics: QualityMetrics;
  }) => Promise<void>;
}

export function UploadView({ onDatasetReady }: UploadViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    name: string;
    fileType: 'csv' | 'xlsx' | 'xls';
    fileSize: number;
    rows: DataRow[];
    metrics: QualityMetrics;
  } | null>(null);

  const processFile = async (file: File) => {
    setError(null);
    setUploading(true);
    setProgress(25);
    try {
      const parsed = await parseUploadedFile(file);
      setProgress(65);
      const metrics = analyzeDataset(parsed.rows);
      setProgress(100);
      setPreview({
        ...parsed,
        metrics,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse the selected file.');
      setPreview(null);
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleLoadSample = (sampleId: string) => {
    const sample = SAMPLE_DATASETS.find((s) => s.id === sampleId);
    if (!sample) return;
    setError(null);
    const metrics = analyzeDataset(sample.rows);
    setPreview({
      name: sample.name,
      fileType: sample.fileType,
      fileSize: JSON.stringify(sample.rows).length,
      rows: sample.rows.map((r) => ({ ...r })),
      metrics,
    });
  };

  const handleConfirmImport = async () => {
    if (!preview) return;
    setUploading(true);
    setError(null);
    try {
      await onDatasetReady(preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save dataset.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Upload Dataset</h1>
        <p className="text-sm text-slate-600 mt-1">
          Import CSV or Excel spreadsheets up to 25 MB. Your original records are preserved intact for before-and-after comparison.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-sm text-rose-800">
          <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div>{error}</div>
        </div>
      )}

      {/* Drag & Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`bg-white border-2 border-dashed rounded-xl p-10 text-center transition-colors ${
          dragging ? 'border-teal-600 bg-teal-50/40' : 'border-slate-300 hover:border-slate-400'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void processFile(file);
            e.target.value = '';
          }}
        />
        <Upload className="w-10 h-10 text-teal-700 mx-auto mb-3" />
        <h2 className="text-base font-semibold text-slate-900">
          Drag and drop your CSV or Excel file here
        </h2>
        <p className="text-xs text-slate-500 mt-1 mb-5">
          Supported formats: .csv, .xlsx, .xls · Maximum file size 25 MB
        </p>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
        >
          Browse Files
        </button>

        {uploading && (
          <div className="mt-6 max-w-md mx-auto">
            <div className="flex justify-between text-xs text-slate-600 mb-1.5">
              <span>Validating and profiling columns...</span>
              <span className="font-mono tabular-nums">{progress}%</span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-teal-600 transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Preview Card when parsed */}
      {preview && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-semibold text-slate-900">{preview.name}</h3>
                <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                  <span className="uppercase">{preview.fileType}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{preview.metrics.totalRows.toLocaleString()} rows</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{preview.metrics.totalColumns} columns</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Initial Quality Score: {preview.metrics.qualityScore}%</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={uploading}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {uploading ? 'Saving Dataset...' : 'Open in Cleaning Workspace'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500">Quality Score</p>
              <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {preview.metrics.qualityScore}%
              </p>
            </div>
            <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500">Missing Values</p>
              <p className="text-lg font-semibold font-mono tabular-nums text-amber-700 mt-1">
                {preview.metrics.missingCount}
              </p>
            </div>
            <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500">Duplicate Rows</p>
              <p className="text-lg font-semibold font-mono tabular-nums text-rose-700 mt-1">
                {preview.metrics.duplicateCount}
              </p>
            </div>
            <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500">Invalid Cells</p>
              <p className="text-lg font-semibold font-mono tabular-nums text-rose-700 mt-1">
                {preview.metrics.invalidCount}
              </p>
            </div>
          </div>

          {/* Schema Preview Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-2.5 px-3">Column</th>
                  <th className="py-2.5 px-3">Detected Type</th>
                  <th className="py-2.5 px-3 text-right">Unique</th>
                  <th className="py-2.5 px-3 text-right">Missing</th>
                  <th className="py-2.5 px-3 text-right">Invalid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.metrics.columns.map((col) => (
                  <tr key={col.name}>
                    <td className="py-2 px-3 font-medium text-slate-900">{col.name}</td>
                    <td className="py-2 px-3 text-slate-600 capitalize">{col.type}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                      {col.uniqueCount}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-700">
                      {col.missingCount}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700">
                      {col.invalidCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Built-in Sample Datasets */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-teal-700" />
          <h2 className="text-base font-semibold text-slate-900">Sample Datasets for Testing</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SAMPLE_DATASETS.map((sample) => (
            <div
              key={sample.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                  <FileSpreadsheet className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>{sample.name}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  {sample.description}
                </p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 gap-2">
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {sample.rows.length} rows · CSV
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadSampleCsv(sample.name, sample.rows)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSample(sample.id)}
                    className="px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors cursor-pointer"
                  >
                    Load Sample
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
