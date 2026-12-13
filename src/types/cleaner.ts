export type ColumnDataType = 'string' | 'number' | 'email' | 'phone' | 'date' | 'boolean';

export type DataRow = Record<string, string>;

export interface ColumnSchema {
  name: string;
  originalName: string;
  type: ColumnDataType;
  missingCount: number;
  invalidCount: number;
  uniqueCount: number;
}

export interface CellIssue {
  rowIndex: number;
  column: string;
  kind: 'missing' | 'invalid';
  reason: string;
}

export interface QualityMetrics {
  totalRows: number;
  totalColumns: number;
  missingCount: number;
  duplicateCount: number;
  invalidCount: number;
  qualityScore: number;
  duplicateRowIndices: number[];
  issues: CellIssue[];
  columns: ColumnSchema[];
}

export type CleaningOperationType =
  | 'trim_whitespace'
  | 'remove_exact_duplicates'
  | 'remove_column_duplicates'
  | 'impute_mean'
  | 'impute_median'
  | 'impute_mode'
  | 'impute_constant'
  | 'drop_missing_rows'
  | 'standardize_dates'
  | 'standardize_phones'
  | 'normalize_case_lower'
  | 'normalize_case_upper'
  | 'normalize_case_title'
  | 'normalize_column_names'
  | 'remove_invalid_emails'
  | 'rename_column'
  | 'drop_column'
  | 'change_column_type'
  | 'sort_rows'
  | 'find_replace';

export interface CleaningOperationRequest {
  operationType: CleaningOperationType;
  targetColumn?: string;
  params?: {
    newName?: string;
    newType?: ColumnDataType;
    constantValue?: string;
    findValue?: string;
    replaceValue?: string;
    sortDirection?: 'asc' | 'desc';
    useRegex?: boolean;
  };
}

export interface CleaningExecutionResult {
  rows: DataRow[];
  columns: ColumnSchema[];
  cellsModified: number;
  rowsRemoved: number;
  modifiedCellKeys: string[]; // "rowIndex:colName"
  operationLabel: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  totalFilesUploaded: number;
  totalRecordsProcessed: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface DatasetRecord {
  id: string;
  ownerId: string;
  ownerEmail: string;
  name: string;
  fileType: 'csv' | 'xlsx' | 'xls';
  fileSize: number;
  rowCount: number;
  cleanedRowCount: number;
  columnCount: number;
  columns: ColumnSchema[];
  qualityScoreBefore: number;
  qualityScoreAfter: number;
  missingCount: number;
  duplicateCount: number;
  invalidCount: number;
  cellsModified: number;
  status: 'uploaded' | 'analyzed' | 'cleaned';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface CleaningHistoryRecord {
  id: string;
  datasetId: string;
  datasetName: string;
  ownerId: string;
  ownerEmail: string;
  operations: string[];
  aiAssisted: boolean;
  originalRowCount: number;
  finalRowCount: number;
  cellsModified: number;
  qualityScoreBefore: number;
  qualityScoreAfter: number;
  status: 'completed' | 'reverted' | 'failed';
  createdAt: unknown;
}

export interface AiSuggestionRecord {
  id: string;
  datasetId: string;
  ownerId: string;
  title: string;
  description: string;
  operationType: string;
  targetColumn: string;
  impactSummary: string;
  confidence: number;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface DataQualityReportRecord {
  id: string;
  datasetId: string;
  datasetName: string;
  ownerId: string;
  qualityScoreBefore: number;
  qualityScoreAfter: number;
  totalRowsBefore: number;
  totalRowsAfter: number;
  missingValuesBefore: number;
  missingValuesAfter: number;
  duplicatesBefore: number;
  duplicatesAfter: number;
  invalidValuesBefore: number;
  invalidValuesAfter: number;
  operationsApplied: string[];
  summary: string;
  createdAt: unknown;
}

export interface AuditLogRecord {
  id: string;
  userId: string;
  userEmail: string;
  action: string;
  resourceId: string;
  details: string;
  createdAt: unknown;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  proposedActions?: Array<{
    title: string;
    description: string;
    operationType: CleaningOperationType;
    targetColumn: string;
    params?: CleaningOperationRequest['params'];
    impactSummary: string;
    confidence: number;
    applied?: boolean;
    rejected?: boolean;
  }>;
  timestamp: string;
}
