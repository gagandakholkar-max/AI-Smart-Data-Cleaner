import type {
  CleaningExecutionResult,
  CleaningOperationRequest,
  ColumnDataType,
  ColumnSchema,
  CellIssue,
  DataRow,
  QualityMetrics,
} from '../types/cleaner.ts';

const MISSING_TOKENS = new Set([
  '',
  'null',
  'none',
  'na',
  'n/a',
  'nan',
  'undefined',
  '-',
  '--',
  'nil',
]);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[+]?[\d\s().-]{7,20}$/;

export function isMissingValue(value: string | undefined | null): boolean {
  if (value === undefined || value === null) return true;
  return MISSING_TOKENS.has(value.trim().toLowerCase());
}

export function isValidEmail(val: string): boolean {
  return EMAIL_REGEX.test(val.trim());
}

export function isValidPhone(val: string): boolean {
  const trimmed = val.trim();
  if (!PHONE_REGEX.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function parseFlexibleDate(val: string): Date | null {
  const trimmed = val.trim();
  if (!trimmed) return null;

  // ISO YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const d = new Date(Date.UTC(year, month - 1, day));
      if (d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day) {
        return d;
      }
    }
    return null;
  }

  // MM/DD/YYYY or DD/MM/YYYY or MM-DD-YYYY
  const slashMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/.exec(trimmed);
  if (slashMatch) {
    const p1 = Number(slashMatch[1]);
    const p2 = Number(slashMatch[2]);
    let year = Number(slashMatch[3]);
    if (year < 100) year += year >= 50 ? 1900 : 2000;

    let month = p1;
    let day = p2;
    if (p1 > 12 && p2 <= 12) {
      day = p1;
      month = p2;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const d = new Date(Date.UTC(year, month - 1, day));
      if (d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day) {
        return d;
      }
    }
    return null;
  }

  // Named month formats e.g. "Jan 15, 2024" or "15 Jan 2024"
  if (/[a-zA-Z]{3,}/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 1900 && parsed.getFullYear() <= 2100) {
      return new Date(Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()));
    }
  }

  return null;
}

export function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatPhoneStandard(val: string): string | null {
  const digits = val.replace(/\D/g, '');
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  if (digits.length >= 7 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

export function inferColumnType(columnName: string, values: string[]): ColumnDataType {
  const lowerName = columnName.toLowerCase();
  const nonMissing = values.map((v) => v.trim()).filter((v) => !isMissingValue(v));
  if (nonMissing.length === 0) {
    if (lowerName.includes('email')) return 'email';
    if (lowerName.includes('phone') || lowerName.includes('mobile') || lowerName.includes('tel')) return 'phone';
    if (lowerName.includes('date') || lowerName.includes('dob') || lowerName.endsWith('_at')) return 'date';
    return 'string';
  }

  const sample = nonMissing.slice(0, 200);
  const total = sample.length;

  const emailHits = sample.filter((v) => v.includes('@')).length;
  if (lowerName.includes('email') || emailHits / total >= 0.5) return 'email';

  const phoneHits = sample.filter((v) => isValidPhone(v) && !/^\d+(\.\d+)?$/.test(v.replace(/,/g, ''))).length;
  if (lowerName.includes('phone') || lowerName.includes('mobile') || lowerName.includes('contact') || phoneHits / total >= 0.5) {
    return 'phone';
  }

  const dateHits = sample.filter((v) => parseFlexibleDate(v) !== null).length;
  if (lowerName.includes('date') || lowerName.includes('hired') || lowerName.includes('joined') || lowerName.includes('created') || dateHits / total >= 0.6) {
    return 'date';
  }

  const boolHits = sample.filter((v) => ['true', 'false', 'yes', 'no', '0', '1'].includes(v.toLowerCase())).length;
  if (boolHits / total >= 0.85 && !lowerName.includes('id') && !lowerName.includes('age') && !lowerName.includes('qty')) {
    return 'boolean';
  }

  const numericHits = sample.filter((v) => {
    const cleaned = v.replace(/[$,%\s]/g, '');
    return cleaned !== '' && !Number.isNaN(Number(cleaned));
  }).length;
  if (numericHits / total >= 0.7) return 'number';

  return 'string';
}

export function validateCellValue(value: string, type: ColumnDataType): string | null {
  if (isMissingValue(value)) return null;
  const trimmed = value.trim();

  switch (type) {
    case 'email':
      return isValidEmail(trimmed) ? null : 'Invalid email format';
    case 'phone':
      return isValidPhone(trimmed) ? null : 'Invalid phone number (expected 7–15 digits)';
    case 'date':
      return parseFlexibleDate(trimmed) ? null : 'Unrecognized date format';
    case 'number': {
      const cleaned = trimmed.replace(/[$,%\s]/g, '');
      return cleaned !== '' && !Number.isNaN(Number(cleaned)) ? null : 'Expected numeric value';
    }
    case 'boolean':
      return ['true', 'false', 'yes', 'no', '1', '0'].includes(trimmed.toLowerCase())
        ? null
        : 'Expected boolean value';
    default:
      return null;
  }
}

export function analyzeDataset(
  rows: DataRow[],
  existingColumnTypes?: Record<string, ColumnDataType>
): QualityMetrics {
  const columnNames = rows.length > 0 ? Object.keys(rows[0]) : [];
  const totalRows = rows.length;
  const totalColumns = columnNames.length;

  const columns: ColumnSchema[] = columnNames.map((col) => {
    const colValues = rows.map((r) => r[col] ?? '');
    const type = existingColumnTypes?.[col] ?? inferColumnType(col, colValues);
    return {
      name: col,
      originalName: col,
      type,
      missingCount: 0,
      invalidCount: 0,
      uniqueCount: new Set(colValues.map((v) => v.trim()).filter((v) => !isMissingValue(v))).size,
    };
  });

  const issues: CellIssue[] = [];
  let missingCount = 0;
  let invalidCount = 0;

  rows.forEach((row, rowIndex) => {
    columns.forEach((col) => {
      const val = row[col.name] ?? '';
      if (isMissingValue(val)) {
        col.missingCount += 1;
        missingCount += 1;
        issues.push({
          rowIndex,
          column: col.name,
          kind: 'missing',
          reason: 'Missing or empty value',
        });
      } else {
        const invalidReason = validateCellValue(val, col.type);
        if (invalidReason) {
          col.invalidCount += 1;
          invalidCount += 1;
          issues.push({
            rowIndex,
            column: col.name,
            kind: 'invalid',
            reason: invalidReason,
          });
        }
      }
    });
  });

  // Duplicate detection (normalized exact row match)
  const seenSignatures = new Set<string>();
  const duplicateRowIndices: number[] = [];
  rows.forEach((row, idx) => {
    const sig = columnNames
      .map((col) => (row[col] ?? '').trim().toLowerCase())
      .join('\u0001');
    if (seenSignatures.has(sig)) {
      duplicateRowIndices.push(idx);
    } else {
      seenSignatures.add(sig);
    }
  });

  const duplicateCount = duplicateRowIndices.length;
  const totalCells = Math.max(1, totalRows * Math.max(1, totalColumns));
  const penaltyCells = missingCount + invalidCount * 1.25 + duplicateCount * Math.max(1, totalColumns * 0.5);
  const rawScore = Math.max(0, Math.min(100, Math.round((1 - penaltyCells / totalCells) * 1000) / 10));

  return {
    totalRows,
    totalColumns,
    missingCount,
    duplicateCount,
    invalidCount,
    qualityScore: totalRows === 0 ? 100 : rawScore,
    duplicateRowIndices,
    issues,
    columns,
  };
}

export function findColumnDuplicateRowIndices(rows: DataRow[], column: string): number[] {
  const seen = new Set<string>();
  const duplicates: number[] = [];
  rows.forEach((row, idx) => {
    const val = (row[column] ?? '').trim().toLowerCase();
    if (isMissingValue(val)) return;
    if (seen.has(val)) {
      duplicates.push(idx);
    } else {
      seen.add(val);
    }
  });
  return duplicates;
}

function toTitleCase(input: string): string {
  return input
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

function toSnakeCase(input: string): string {
  return input
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase() || 'column';
}

export function executeCleaningOperation(
  currentRows: DataRow[],
  currentColumns: ColumnSchema[],
  request: CleaningOperationRequest
): CleaningExecutionResult {
  const rows = currentRows.map((r) => ({ ...r }));
  let columns = currentColumns.map((c) => ({ ...c }));
  const modifiedCellKeys: string[] = [];
  let cellsModified = 0;
  let rowsRemoved = 0;
  let operationLabel = '';

  const targetCol = request.targetColumn;

  switch (request.operationType) {
    case 'trim_whitespace': {
      const targetCols = targetCol ? [targetCol] : columns.map((c) => c.name);
      rows.forEach((row, rIdx) => {
        targetCols.forEach((col) => {
          const orig = row[col] ?? '';
          const cleaned = orig.trim().replace(/\s+/g, ' ');
          if (cleaned !== orig) {
            row[col] = cleaned;
            cellsModified += 1;
            modifiedCellKeys.push(`${rIdx}:${col}`);
          }
        });
      });
      operationLabel = targetCol
        ? `Trimmed whitespace in "${targetCol}"`
        : 'Trimmed whitespace across all columns';
      break;
    }

    case 'remove_exact_duplicates': {
      const colNames = columns.map((c) => c.name);
      const seen = new Set<string>();
      const kept: DataRow[] = [];
      rows.forEach((row) => {
        const sig = colNames.map((c) => (row[c] ?? '').trim().toLowerCase()).join('\u0001');
        if (seen.has(sig)) {
          rowsRemoved += 1;
        } else {
          seen.add(sig);
          kept.push(row);
        }
      });
      rows.splice(0, rows.length, ...kept);
      operationLabel = `Removed ${rowsRemoved} exact duplicate row${rowsRemoved === 1 ? '' : 's'}`;
      break;
    }

    case 'remove_column_duplicates': {
      if (!targetCol) break;
      const seen = new Set<string>();
      const kept: DataRow[] = [];
      rows.forEach((row) => {
        const val = (row[targetCol] ?? '').trim().toLowerCase();
        if (!isMissingValue(val) && seen.has(val)) {
          rowsRemoved += 1;
        } else {
          if (!isMissingValue(val)) seen.add(val);
          kept.push(row);
        }
      });
      rows.splice(0, rows.length, ...kept);
      operationLabel = `Deduplicated rows by "${targetCol}" (${rowsRemoved} removed)`;
      break;
    }

    case 'impute_mean':
    case 'impute_median':
    case 'impute_mode':
    case 'impute_constant': {
      if (!targetCol) break;
      let fillValue = request.params?.constantValue ?? '';
      const validValues = rows
        .map((r) => (r[targetCol] ?? '').trim())
        .filter((v) => !isMissingValue(v));

      if (request.operationType === 'impute_mean') {
        const nums = validValues
          .map((v) => Number(v.replace(/[$,%\s]/g, '')))
          .filter((n) => !Number.isNaN(n));
        if (nums.length > 0) {
          const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
          fillValue = String(Math.round(avg * 100) / 100);
        }
      } else if (request.operationType === 'impute_median') {
        const nums = validValues
          .map((v) => Number(v.replace(/[$,%\s]/g, '')))
          .filter((n) => !Number.isNaN(n))
          .sort((a, b) => a - b);
        if (nums.length > 0) {
          const mid = Math.floor(nums.length / 2);
          const med = nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid];
          fillValue = String(Math.round(med * 100) / 100);
        }
      } else if (request.operationType === 'impute_mode') {
        const counts = new Map<string, number>();
        validValues.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
        let topVal = '';
        let topCount = 0;
        counts.forEach((cnt, val) => {
          if (cnt > topCount) {
            topCount = cnt;
            topVal = val;
          }
        });
        fillValue = topVal;
      }

      if (fillValue !== '' || request.operationType === 'impute_constant') {
        rows.forEach((row, rIdx) => {
          if (isMissingValue(row[targetCol])) {
            row[targetCol] = fillValue;
            cellsModified += 1;
            modifiedCellKeys.push(`${rIdx}:${targetCol}`);
          }
        });
      }
      const methodLabel =
        request.operationType === 'impute_mean'
          ? 'mean'
          : request.operationType === 'impute_median'
            ? 'median'
            : request.operationType === 'impute_mode'
              ? 'mode'
              : `"${fillValue}"`;
      operationLabel = `Filled missing values in "${targetCol}" using ${methodLabel}`;
      break;
    }

    case 'drop_missing_rows': {
      const targetCols = targetCol ? [targetCol] : columns.map((c) => c.name);
      const kept = rows.filter((row) => {
        const hasMissing = targetCols.some((c) => isMissingValue(row[c]));
        if (hasMissing) rowsRemoved += 1;
        return !hasMissing;
      });
      rows.splice(0, rows.length, ...kept);
      operationLabel = targetCol
        ? `Removed ${rowsRemoved} rows missing "${targetCol}"`
        : `Removed ${rowsRemoved} rows with missing values`;
      break;
    }

    case 'standardize_dates': {
      const targetCols = targetCol
        ? [targetCol]
        : columns.filter((c) => c.type === 'date').map((c) => c.name);
      rows.forEach((row, rIdx) => {
        targetCols.forEach((col) => {
          const orig = row[col] ?? '';
          if (isMissingValue(orig)) return;
          const parsed = parseFlexibleDate(orig);
          if (parsed) {
            const iso = formatIsoDate(parsed);
            if (iso !== orig) {
              row[col] = iso;
              cellsModified += 1;
              modifiedCellKeys.push(`${rIdx}:${col}`);
            }
          }
        });
      });
      operationLabel = targetCol
        ? `Standardized dates in "${targetCol}" to YYYY-MM-DD`
        : 'Standardized all date columns to YYYY-MM-DD';
      break;
    }

    case 'standardize_phones': {
      const targetCols = targetCol
        ? [targetCol]
        : columns.filter((c) => c.type === 'phone').map((c) => c.name);
      rows.forEach((row, rIdx) => {
        targetCols.forEach((col) => {
          const orig = row[col] ?? '';
          if (isMissingValue(orig)) return;
          const formatted = formatPhoneStandard(orig);
          if (formatted && formatted !== orig) {
            row[col] = formatted;
            cellsModified += 1;
            modifiedCellKeys.push(`${rIdx}:${col}`);
          }
        });
      });
      operationLabel = targetCol
        ? `Standardized phone numbers in "${targetCol}"`
        : 'Standardized phone number formats';
      break;
    }

    case 'normalize_case_lower':
    case 'normalize_case_upper':
    case 'normalize_case_title': {
      if (!targetCol) break;
      rows.forEach((row, rIdx) => {
        const orig = row[targetCol] ?? '';
        if (isMissingValue(orig)) return;
        const next =
          request.operationType === 'normalize_case_lower'
            ? orig.trim().toLowerCase()
            : request.operationType === 'normalize_case_upper'
              ? orig.trim().toUpperCase()
              : toTitleCase(orig);
        if (next !== orig) {
          row[targetCol] = next;
          cellsModified += 1;
          modifiedCellKeys.push(`${rIdx}:${targetCol}`);
        }
      });
      const labelMap = {
        normalize_case_lower: 'lowercase',
        normalize_case_upper: 'UPPERCASE',
        normalize_case_title: 'Title Case',
      };
      operationLabel = `Converted "${targetCol}" to ${labelMap[request.operationType]}`;
      break;
    }

    case 'normalize_column_names': {
      const used = new Set<string>();
      const renameMap = new Map<string, string>();
      columns = columns.map((col) => {
        let candidate = toSnakeCase(col.name);
        let suffix = 2;
        while (used.has(candidate)) {
          candidate = `${toSnakeCase(col.name)}_${suffix++}`;
        }
        used.add(candidate);
        renameMap.set(col.name, candidate);
        return { ...col, name: candidate };
      });
      rows.forEach((row, rIdx) => {
        const updated: DataRow = {};
        renameMap.forEach((newName, oldName) => {
          updated[newName] = row[oldName] ?? '';
          if (newName !== oldName) {
            modifiedCellKeys.push(`${rIdx}:${newName}`);
          }
        });
        Object.keys(row).forEach((k) => delete row[k]);
        Object.assign(row, updated);
      });
      cellsModified += renameMap.size;
      operationLabel = 'Normalized all column headers to snake_case';
      break;
    }

    case 'remove_invalid_emails': {
      const targetCols = targetCol
        ? [targetCol]
        : columns.filter((c) => c.type === 'email').map((c) => c.name);
      const kept = rows.filter((row) => {
        const hasInvalid = targetCols.some((c) => {
          const val = row[c] ?? '';
          return !isMissingValue(val) && !isValidEmail(val);
        });
        if (hasInvalid) rowsRemoved += 1;
        return !hasInvalid;
      });
      rows.splice(0, rows.length, ...kept);
      operationLabel = `Removed ${rowsRemoved} row${rowsRemoved === 1 ? '' : 's'} with invalid email addresses`;
      break;
    }

    case 'rename_column': {
      const newName = request.params?.newName?.trim();
      if (!targetCol || !newName || newName === targetCol) break;
      if (columns.some((c) => c.name === newName)) break;
      columns = columns.map((c) => (c.name === targetCol ? { ...c, name: newName } : c));
      rows.forEach((row) => {
        const updated: DataRow = {};
        columns.forEach((c) => {
          updated[c.name] = c.name === newName ? (row[targetCol] ?? '') : (row[c.name] ?? '');
        });
        Object.keys(row).forEach((k) => delete row[k]);
        Object.assign(row, updated);
      });
      cellsModified += 1;
      operationLabel = `Renamed column "${targetCol}" to "${newName}"`;
      break;
    }

    case 'drop_column': {
      if (!targetCol || columns.length <= 1) break;
      columns = columns.filter((c) => c.name !== targetCol);
      rows.forEach((row) => {
        delete row[targetCol];
      });
      cellsModified += rows.length;
      operationLabel = `Deleted column "${targetCol}"`;
      break;
    }

    case 'change_column_type': {
      const newType = request.params?.newType;
      if (!targetCol || !newType) break;
      columns = columns.map((c) => (c.name === targetCol ? { ...c, type: newType } : c));
      operationLabel = `Changed "${targetCol}" type to ${newType}`;
      break;
    }

    case 'sort_rows': {
      if (!targetCol) break;
      const dir = request.params?.sortDirection === 'desc' ? -1 : 1;
      const colSchema = columns.find((c) => c.name === targetCol);
      rows.sort((a, b) => {
        const av = (a[targetCol] ?? '').trim();
        const bv = (b[targetCol] ?? '').trim();
        if (isMissingValue(av) && isMissingValue(bv)) return 0;
        if (isMissingValue(av)) return 1;
        if (isMissingValue(bv)) return -1;
        if (colSchema?.type === 'number') {
          const an = Number(av.replace(/[$,%\s]/g, ''));
          const bn = Number(bv.replace(/[$,%\s]/g, ''));
          if (!Number.isNaN(an) && !Number.isNaN(bn)) return (an - bn) * dir;
        }
        return av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' }) * dir;
      });
      operationLabel = `Sorted dataset by "${targetCol}" (${dir === 1 ? 'ascending' : 'descending'})`;
      break;
    }

    case 'find_replace': {
      const findVal = request.params?.findValue ?? '';
      const replaceVal = request.params?.replaceValue ?? '';
      if (!findVal) break;
      const targetCols = targetCol ? [targetCol] : columns.map((c) => c.name);
      rows.forEach((row, rIdx) => {
        targetCols.forEach((col) => {
          const orig = row[col] ?? '';
          if (request.params?.useRegex) {
            try {
              const regex = new RegExp(findVal, 'gi');
              const next = orig.replace(regex, replaceVal);
              if (next !== orig) {
                row[col] = next;
                cellsModified += 1;
                modifiedCellKeys.push(`${rIdx}:${col}`);
              }
            } catch {
              // Ignore invalid regex safely
            }
          } else if (orig.includes(findVal)) {
            const next = orig.split(findVal).join(replaceVal);
            row[col] = next;
            cellsModified += 1;
            modifiedCellKeys.push(`${rIdx}:${col}`);
          }
        });
      });
      operationLabel = `Replaced "${findVal}" with "${replaceVal}"${targetCol ? ` in "${targetCol}"` : ''}`;
      break;
    }
  }

  const typeMap: Record<string, ColumnDataType> = {};
  columns.forEach((c) => {
    typeMap[c.name] = c.type;
  });
  const updatedMetrics = analyzeDataset(rows, typeMap);

  return {
    rows,
    columns: updatedMetrics.columns,
    cellsModified,
    rowsRemoved,
    modifiedCellKeys,
    operationLabel,
  };
}

/**
 * Masks sensitive PII fields (emails, phone numbers) before sending sample rows to AI models.
 */
export function buildMaskedAiContext(
  datasetName: string,
  rows: DataRow[],
  metrics: QualityMetrics
) {
  const maskedSamples = rows.slice(0, 8).map((row) => {
    const out: Record<string, string> = {};
    metrics.columns.forEach((col) => {
      const raw = row[col.name] ?? '';
      if (isMissingValue(raw)) {
        out[col.name] = '<MISSING>';
      } else if (col.type === 'email') {
        const parts = raw.trim().split('@');
        if (parts.length === 2 && parts[1]) {
          out[col.name] = `${parts[0].slice(0, 2)}***@${parts[1]}`;
        } else {
          out[col.name] = '<INVALID_EMAIL_PATTERN>';
        }
      } else if (col.type === 'phone') {
        const digits = raw.replace(/\D/g, '');
        if (digits.length >= 4) {
          out[col.name] = raw.replace(/\d(?=\d{2})/g, '*');
        } else {
          out[col.name] = '<INVALID_PHONE>';
        }
      } else {
        out[col.name] = raw.length > 60 ? `${raw.slice(0, 57)}...` : raw;
      }
    });
    return out;
  });

  return {
    datasetName,
    totalRows: metrics.totalRows,
    totalColumns: metrics.totalColumns,
    qualityScore: metrics.qualityScore,
    missingCount: metrics.missingCount,
    duplicateCount: metrics.duplicateCount,
    invalidCount: metrics.invalidCount,
    columns: metrics.columns,
    sampleRows: maskedSamples,
  };
}
