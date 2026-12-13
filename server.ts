import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_OPERATION_TYPES = new Set([
  'trim_whitespace',
  'remove_exact_duplicates',
  'remove_column_duplicates',
  'impute_mean',
  'impute_median',
  'impute_mode',
  'impute_constant',
  'drop_missing_rows',
  'standardize_dates',
  'standardize_phones',
  'normalize_case_lower',
  'normalize_case_upper',
  'normalize_case_title',
  'normalize_column_names',
  'remove_invalid_emails',
  'rename_column',
  'drop_column',
  'change_column_type',
  'sort_rows',
  'find_replace',
]);

interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Invalid authentication token' });
    return;
  }
  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Firebase token verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
  }
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // AI Data Analysis & Smart Recommendations
  app.post('/api/ai/analyze', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { datasetContext } = req.body ?? {};
      if (!datasetContext || !Array.isArray(datasetContext.columns)) {
        res.status(400).json({ error: 'Invalid dataset context payload' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'AI service key is not configured in environment secrets.' });
        return;
      }

      const prompt = `Analyze this tabular dataset summary (sensitive values are masked) and recommend concrete, high-impact data cleaning operations.

Dataset: ${String(datasetContext.datasetName).slice(0, 120)}
Rows: ${Number(datasetContext.totalRows)}
Columns: ${Number(datasetContext.totalColumns)}
Current Quality Score: ${Number(datasetContext.qualityScore)}%
Missing Cells: ${Number(datasetContext.missingCount)}
Duplicate Rows: ${Number(datasetContext.duplicateCount)}
Invalid Cells: ${Number(datasetContext.invalidCount)}

Column Schemas & Issue Counts:
${JSON.stringify(datasetContext.columns, null, 2)}

Masked Sample Rows:
${JSON.stringify(datasetContext.sampleRows ?? [], null, 2)}

Return a concise analysis summary, a list of detected anomalies/inconsistencies, and 3 to 6 prioritized cleaning suggestions using ONLY these exact operationType values:
trim_whitespace, remove_exact_duplicates, remove_column_duplicates, impute_mean, impute_median, impute_mode, impute_constant, drop_missing_rows, standardize_dates, standardize_phones, normalize_case_lower, normalize_case_upper, normalize_case_title, normalize_column_names, remove_invalid_emails, drop_column, find_replace.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a senior data quality engineer. Provide accurate, practical data cleaning recommendations. Only reference columns that exist in the provided dataset schema. Keep descriptions concise and actionable.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              detectedAnomalies: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              suggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    description: { type: Type.STRING },
                    operationType: { type: Type.STRING },
                    targetColumn: { type: Type.STRING },
                    impactSummary: { type: Type.STRING },
                    confidence: { type: Type.NUMBER },
                  },
                  required: [
                    'title',
                    'description',
                    'operationType',
                    'targetColumn',
                    'impactSummary',
                    'confidence',
                  ],
                },
              },
            },
            required: ['summary', 'detectedAnomalies', 'suggestions'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        summary?: string;
        detectedAnomalies?: string[];
        suggestions?: Array<{
          title: string;
          description: string;
          operationType: string;
          targetColumn: string;
          impactSummary: string;
          confidence: number;
        }>;
      };

      const validColNames = new Set(
        (datasetContext.columns as Array<{ name: string }>).map((c) => c.name)
      );

      const safeSuggestions = (parsed.suggestions ?? [])
        .filter((s) => ALLOWED_OPERATION_TYPES.has(s.operationType))
        .map((s) => ({
          ...s,
          targetColumn: validColNames.has(s.targetColumn) ? s.targetColumn : '',
          confidence: Math.max(50, Math.min(99, Math.round(Number(s.confidence) || 85))),
        }));

      res.json({
        summary: parsed.summary ?? 'Dataset quality profile analyzed.',
        detectedAnomalies: Array.isArray(parsed.detectedAnomalies)
          ? parsed.detectedAnomalies.slice(0, 8)
          : [],
        suggestions: safeSuggestions,
      });
    } catch (error) {
      console.error('AI analyze error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to analyze dataset with AI',
      });
    }
  });

  // Conversational Natural-Language Cleaning Assistant
  app.post('/api/ai/assistant', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { message, history, datasetContext } = req.body ?? {};
      if (!message || typeof message !== 'string') {
        res.status(400).json({ error: 'Message text is required' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'AI service key is not configured in environment secrets.' });
        return;
      }

      const conversationHistory = Array.isArray(history)
        ? history.slice(-6).map((m: { role: string; content: string }) => `${m.role}: ${m.content}`).join('\n')
        : '';

      const prompt = `Dataset Context (sensitive values masked):
${JSON.stringify(datasetContext ?? {}, null, 2)}

Recent Conversation:
${conversationHistory}

User Instruction:
"${message.slice(0, 1000)}"

Respond clearly in plain English explaining what you found in the dataset, what cleaning actions you recommend, and ask for the user's approval before applying them.
If the user instruction maps to deterministic cleaning actions, include them in proposedActions using ONLY these operationType values:
trim_whitespace, remove_exact_duplicates, remove_column_duplicates, impute_mean, impute_median, impute_mode, impute_constant, drop_missing_rows, standardize_dates, standardize_phones, normalize_case_lower, normalize_case_upper, normalize_case_title, normalize_column_names, remove_invalid_emails, rename_column, drop_column, sort_rows, find_replace.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are the AI Cleaning Assistant for AI Smart Data Cleaner. Never claim to have directly altered files—propose structured cleaning operations for user approval and explain their impact clearly.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              proposedActions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    description: { type: Type.STRING },
                    operationType: { type: Type.STRING },
                    targetColumn: { type: Type.STRING },
                    impactSummary: { type: Type.STRING },
                    confidence: { type: Type.NUMBER },
                    constantValue: { type: Type.STRING },
                    findValue: { type: Type.STRING },
                    replaceValue: { type: Type.STRING },
                    newName: { type: Type.STRING },
                    sortDirection: { type: Type.STRING },
                  },
                  required: [
                    'title',
                    'description',
                    'operationType',
                    'targetColumn',
                    'impactSummary',
                    'confidence',
                  ],
                },
              },
            },
            required: ['reply', 'proposedActions'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        reply?: string;
        proposedActions?: Array<{
          title: string;
          description: string;
          operationType: string;
          targetColumn: string;
          impactSummary: string;
          confidence: number;
          constantValue?: string;
          findValue?: string;
          replaceValue?: string;
          newName?: string;
          sortDirection?: string;
        }>;
      };

      const validColNames = new Set(
        ((datasetContext?.columns ?? []) as Array<{ name: string }>).map((c) => c.name)
      );

      const safeActions = (parsed.proposedActions ?? [])
        .filter((a) => ALLOWED_OPERATION_TYPES.has(a.operationType))
        .map((a) => ({
          title: a.title,
          description: a.description,
          operationType: a.operationType,
          targetColumn: validColNames.has(a.targetColumn) ? a.targetColumn : '',
          impactSummary: a.impactSummary,
          confidence: Math.max(50, Math.min(99, Math.round(Number(a.confidence) || 88))),
          params: {
            constantValue: a.constantValue,
            findValue: a.findValue,
            replaceValue: a.replaceValue,
            newName: a.newName,
            sortDirection: a.sortDirection === 'desc' ? 'desc' : 'asc',
          },
        }));

      res.json({
        reply:
          parsed.reply ??
          'I reviewed your dataset schema and prepared the recommended cleaning steps below for your approval.',
        proposedActions: safeActions,
      });
    } catch (error) {
      console.error('AI assistant error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'AI assistant request failed',
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI Smart Data Cleaner listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
