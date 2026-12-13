import { ShieldCheck, Sparkles, Table2, FileSpreadsheet, ArrowRight } from 'lucide-react';

interface AuthScreenProps {
  onSignIn: () => Promise<void>;
  loading: boolean;
  error: string | null;
}

export function AuthScreen({ onSignIn, loading, error }: AuthScreenProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Narrative Column */}
      <div className="lg:w-1/2 bg-slate-900 text-white p-10 lg:p-16 flex flex-col justify-between">
        <div>
          <div className="text-lg font-bold tracking-tight font-display text-white">
            AI Smart Data Cleaner
          </div>
        </div>

        <div className="my-12 max-w-xl">
          <p className="text-xs font-medium tracking-wide text-teal-400 mb-3">
            Automated Data Preparation Workbench
          </p>
          <h1 className="text-3xl lg:text-4xl font-semibold tracking-tight text-white leading-tight mb-5 text-balance">
            Clean, validate, and standardize datasets with full audit control.
          </h1>
          <p className="text-base text-slate-300 leading-relaxed mb-10">
            Upload CSV or Excel spreadsheets, detect missing values and duplicate rows automatically,
            and review AI-recommended transformations before exporting production-ready files.
          </p>

          <div className="space-y-5 border-t border-slate-800 pt-8">
            <div className="flex items-start gap-3.5">
              <FileSpreadsheet className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-white">Spreadsheet Inspection &amp; Diff Preview</h2>
                <p className="text-sm text-slate-400 mt-0.5">
                  Cell-level highlighting for missing, invalid, and duplicate records while preserving your original file.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <Sparkles className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-white">Approval-Gated AI Assistant</h2>
                <p className="text-sm text-slate-400 mt-0.5">
                  Ask in plain language and approve or reject every proposed cleaning rule before execution.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <ShieldCheck className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-white">PII Masking &amp; Audit History</h2>
                <p className="text-sm text-slate-400 mt-0.5">
                  Sensitive email and phone patterns are masked before AI analysis, with complete cleaning reports.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-400 flex items-center gap-3">
          <span>CSV &amp; Excel Support</span>
          <span aria-hidden="true">·</span>
          <span>Role-Based Access</span>
          <span aria-hidden="true">·</span>
          <span>Quality Reports</span>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="lg:w-1/2 flex items-center justify-center p-8 lg:p-16">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-2.5 text-teal-700 mb-6">
            <Table2 className="w-5 h-5" />
            <span className="text-sm font-semibold">Workspace Sign In</span>
          </div>

          <h2 className="text-2xl font-semibold text-slate-900 mb-2">
            Sign in to your account
          </h2>
          <p className="text-sm text-slate-600 mb-8">
            Authenticate with your Google account to access private datasets, cleaning history, and quality reports.
          </p>

          {error && (
            <div className="mb-6 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={onSignIn}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
            {!loading && <ArrowRight className="w-4 h-4" />}
          </button>

          <div className="mt-8 pt-6 border-t border-slate-100 text-xs text-slate-500 space-y-2">
            <p>
              Your uploaded datasets are isolated to your authenticated account and never shared with other users.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
