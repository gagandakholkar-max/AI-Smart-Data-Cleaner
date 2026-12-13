import { useState } from 'react';
import { Check, Send, Sparkles, X, AlertCircle, ShieldCheck } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { analyzeDataset, buildMaskedAiContext } from '../lib/dataEngine.ts';
import type {
  AiChatMessage,
  AiSuggestionRecord,
  CleaningOperationRequest,
  CleaningOperationType,
  ColumnDataType,
  DataRow,
  DatasetRecord,
} from '../types/cleaner.ts';

interface AiAssistantViewProps {
  activeDataset: DatasetRecord | null;
  cleanedRows: DataRow[];
  columnTypes: Record<string, ColumnDataType>;
  suggestions: AiSuggestionRecord[];
  onSaveSuggestions: (
    datasetId: string,
    items: Array<{
      title: string;
      description: string;
      operationType: string;
      targetColumn: string;
      impactSummary: string;
      confidence: number;
    }>
  ) => Promise<void>;
  onApproveSuggestion: (suggestion: AiSuggestionRecord) => Promise<void>;
  onRejectSuggestion: (suggestion: AiSuggestionRecord) => Promise<void>;
  onExecuteProposedAction: (req: CleaningOperationRequest) => void;
  onOpenWorkspace: () => void;
  onOpenUpload: () => void;
}

const QUICK_PROMPTS = [
  'Remove duplicate records and identify missing email addresses.',
  'Standardize date formats and clean phone numbers.',
  'Suggest the best imputation strategy for missing numeric values.',
  'Trim extra whitespace and normalize column names.',
];

export function AiAssistantView({
  activeDataset,
  cleanedRows,
  columnTypes,
  suggestions,
  onSaveSuggestions,
  onApproveSuggestion,
  onRejectSuggestion,
  onExecuteProposedAction,
  onOpenWorkspace,
  onOpenUpload,
}: AiAssistantViewProps) {
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisSummary, setAnalysisSummary] = useState<string | null>(null);
  const [anomalies, setAnomalies] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  if (!activeDataset) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center max-w-2xl mx-auto mt-8">
        <Sparkles className="w-10 h-10 text-slate-300 mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-slate-900">Select or Upload a Dataset First</h2>
        <p className="text-sm text-slate-600 mt-1.5 mb-6">
          The AI Cleaning Assistant analyzes your active dataset schema and masked samples to suggest safe cleaning rules.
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

  const runSmartAudit = async () => {
    setError(null);
    setAnalyzing(true);
    try {
      const metrics = analyzeDataset(cleanedRows, columnTypes);
      const datasetContext = buildMaskedAiContext(activeDataset.name, cleanedRows, metrics);
      const res = await authFetch('/api/ai/analyze', {
        method: 'POST',
        body: JSON.stringify({ datasetContext }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI analysis failed');
      }
      setAnalysisSummary(data.summary);
      setAnomalies(data.detectedAnomalies ?? []);
      if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
        await onSaveSuggestions(activeDataset.id, data.suggestions);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete AI dataset audit.');
    } finally {
      setAnalyzing(false);
    }
  };

  const sendMessage = async (textToSend?: string) => {
    const promptText = (textToSend ?? input).trim();
    if (!promptText || sending) return;

    const userMsg: AiChatMessage = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      content: promptText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textToSend) setInput('');
    setSending(true);
    setError(null);

    try {
      const metrics = analyzeDataset(cleanedRows, columnTypes);
      const datasetContext = buildMaskedAiContext(activeDataset.name, cleanedRows, metrics);
      const res = await authFetch('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({
          message: promptText,
          history: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          datasetContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI assistant failed');
      }

      const assistantMsg: AiChatMessage = {
        id: `msg_${Date.now()}_a`,
        role: 'assistant',
        content: data.reply,
        proposedActions: data.proposedActions ?? [],
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to communicate with AI assistant.');
    } finally {
      setSending(false);
    }
  };

  const markChatAction = (msgId: string, actionIdx: number, status: 'applied' | 'rejected') => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.proposedActions) return m;
        return {
          ...m,
          proposedActions: m.proposedActions.map((act, idx) =>
            idx === actionIdx
              ? { ...act, applied: status === 'applied', rejected: status === 'rejected' }
              : act
          ),
        };
      })
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">AI Cleaning Assistant</h1>
          <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-2">
            <span>Active Dataset: {activeDataset.name}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <ShieldCheck className="w-3.5 h-3.5" />
              PII Masked Before Analysis
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenWorkspace}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Back to Workspace
          </button>
          <button
            type="button"
            onClick={() => void runSmartAudit()}
            disabled={analyzing}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            {analyzing ? 'Analyzing Dataset...' : 'Run Smart AI Audit'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-sm text-rose-800">
          <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Smart Recommendations & Analysis (5 cols) */}
        <div className="xl:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Smart Recommendations</h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {suggestions.filter((s) => s.status === 'pending').length} pending
              </span>
            </div>

            {analysisSummary && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <p className="text-xs font-semibold text-slate-800">Structural Summary</p>
                <p className="text-xs text-slate-600 leading-relaxed">{analysisSummary}</p>
                {anomalies.length > 0 && (
                  <ul className="pt-2 border-t border-slate-200 space-y-1 text-xs text-amber-800">
                    {anomalies.map((a, i) => (
                      <li key={i}>• {a}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {suggestions.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  Click &ldquo;Run Smart AI Audit&rdquo; to inspect column types, anomalies, and generate approval-gated recommendations.
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                {suggestions.map((sug) => (
                  <div
                    key={sug.id}
                    className="p-4 border border-slate-200 rounded-lg space-y-2.5 bg-white"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">{sug.title}</h3>
                      <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                        {sug.confidence}% conf.
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{sug.description}</p>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span>{sug.targetColumn ? `Column: ${sug.targetColumn}` : 'All Columns'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{sug.impactSummary}</span>
                    </div>

                    {sug.status === 'pending' ? (
                      <div className="flex items-center gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => void onApproveSuggestion(sug)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve &amp; Apply
                        </button>
                        <button
                          type="button"
                          onClick={() => void onRejectSuggestion(sug)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </div>
                    ) : (
                      <div
                        className={`text-xs font-medium pt-1 ${
                          sug.status === 'approved' ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {sug.status === 'approved' ? 'Approved and applied' : 'Rejected by user'}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Conversational Natural-Language Assistant (7 cols) */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col h-[640px]">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Natural-Language Cleaning Chat</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Describe what you want to clean in plain English. Changes execute only after your explicit approval.
            </p>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.length === 0 && (
              <div className="space-y-4 py-6">
                <p className="text-sm text-slate-600">
                  Try asking a question or issuing a cleaning instruction for <span className="font-medium text-slate-900">{activeDataset.name}</span>:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendMessage(q)}
                      className="p-3 text-left text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                    >
                      &ldquo;{q}&rdquo;
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-800'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                </div>

                {msg.proposedActions && msg.proposedActions.length > 0 && (
                  <div className="mt-2.5 w-full max-w-[85%] space-y-2">
                    {msg.proposedActions.map((act, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">{act.title}</span>
                          <span className="text-xs font-mono tabular-nums text-slate-500">
                            {act.targetColumn || 'All columns'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">{act.description}</p>
                        <p className="text-xs text-slate-500">Impact: {act.impactSummary}</p>

                        {!act.applied && !act.rejected ? (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                onExecuteProposedAction({
                                  operationType: act.operationType as CleaningOperationType,
                                  targetColumn: act.targetColumn || undefined,
                                  params: act.params,
                                });
                                markChatAction(msg.id, idx, 'applied');
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Approve &amp; Apply
                            </button>
                            <button
                              type="button"
                              onClick={() => markChatAction(msg.id, idx, 'rejected')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <div
                            className={`text-xs font-medium ${
                              act.applied ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {act.applied ? 'Applied to workspace' : 'Skipped'}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <span className="text-[11px] text-slate-400 mt-1 font-mono">{msg.timestamp}</span>
              </div>
            ))}

            {sending && (
              <div className="text-xs text-slate-500 italic">
                Analyzing dataset structure and preparing recommendations...
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="p-4 border-t border-slate-200 flex items-center gap-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="e.g., Remove duplicate employees and find missing email addresses..."
              className="flex-1 px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
