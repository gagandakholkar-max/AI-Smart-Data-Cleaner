import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import type { DataQualityReportRecord, DataRow } from '../types/cleaner.ts';

export interface ParsedDatasetFile {
  name: string;
  fileType: 'csv' | 'xlsx' | 'xls';
  fileSize: number;
  rows: DataRow[];
}

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_ROWS = 25000;

export async function parseUploadedFile(file: File): Promise<ParsedDatasetFile> {
  if (file.size === 0) {
    throw new Error('The selected file is empty.');
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('File exceeds the 25 MB upload limit.');
  }

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!['csv', 'xlsx', 'xls'].includes(ext)) {
    throw new Error('Unsupported file format. Please upload a .csv, .xlsx, or .xls file.');
  }

  if (ext === 'csv') {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => h.trim() || 'Column',
    });

    if (parsed.errors.length > 0 && parsed.data.length === 0) {
      throw new Error(`CSV parsing failed: ${parsed.errors[0].message}`);
    }

    const rows: DataRow[] = parsed.data.slice(0, MAX_ROWS).map((record) => {
      const normalized: DataRow = {};
      Object.entries(record).forEach(([k, v]) => {
        normalized[k] = v === null || v === undefined ? '' : String(v);
      });
      return normalized;
    });

    if (rows.length === 0) {
      throw new Error('The CSV file contains no data rows.');
    }

    return {
      name: file.name,
      fileType: 'csv',
      fileSize: file.size,
      rows,
    };
  }

  // Excel (.xlsx or XML/text-based .xls)
  const buffer = await file.arrayBuffer();
  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet || worksheet.rowCount === 0) {
      throw new Error('The Excel workbook contains no readable rows.');
    }

    const headers: string[] = [];
    const headerRow = worksheet.getRow(1);
    headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const text = cellText(cell.value).trim();
      headers[colNumber - 1] = text || `Column_${colNumber}`;
    });

    if (headers.length === 0) {
      throw new Error('No header columns were found in the first row of the spreadsheet.');
    }

    // Ensure unique header names
    const seenHeaders = new Set<string>();
    const uniqueHeaders = headers.map((h, i) => {
      let base = h || `Column_${i + 1}`;
      let candidate = base;
      let count = 2;
      while (seenHeaders.has(candidate)) {
        candidate = `${base}_${count++}`;
      }
      seenHeaders.add(candidate);
      return candidate;
    });

    const rows: DataRow[] = [];
    for (let r = 2; r <= Math.min(worksheet.rowCount, MAX_ROWS + 1); r++) {
      const rowObj = worksheet.getRow(r);
      const record: DataRow = {};
      let hasAnyValue = false;
      uniqueHeaders.forEach((header, idx) => {
        const val = cellText(rowObj.getCell(idx + 1).value);
        if (val.trim() !== '') hasAnyValue = true;
        record[header] = val;
      });
      if (hasAnyValue) {
        rows.push(record);
      }
    }

    if (rows.length === 0) {
      throw new Error('The Excel file contains headers but no data rows.');
    }

    return {
      name: file.name,
      fileType: ext as 'xlsx' | 'xls',
      fileSize: file.size,
      rows,
    };
  } catch (err) {
    if (ext === 'xls') {
      // Fallback: many legacy .xls exports are tab-delimited or CSV text
      const text = await file.text();
      if (text.includes('\t') || text.includes(',')) {
        const parsed = Papa.parse<Record<string, unknown>>(text, {
          header: true,
          skipEmptyLines: 'greedy',
        });
        if (parsed.data.length > 0) {
          const rows: DataRow[] = parsed.data.slice(0, MAX_ROWS).map((record) => {
            const normalized: DataRow = {};
            Object.entries(record).forEach(([k, v]) => {
              normalized[k] = v === null || v === undefined ? '' : String(v);
            });
            return normalized;
          });
          return {
            name: file.name,
            fileType: 'xls',
            fileSize: file.size,
            rows,
          };
        }
      }
      throw new Error('Legacy binary .xls format could not be parsed directly. Please save as .xlsx or .csv and re-upload.');
    }
    throw err instanceof Error ? err : new Error('Failed to parse Excel workbook.');
  }
}

function cellText(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    return val.toISOString().split('T')[0];
  }
  if (typeof val === 'object') {
    if ('text' in val && typeof val.text === 'string') return val.text;
    if ('result' in val && val.result !== undefined) return String(val.result);
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((rt) => rt.text).join('');
    }
  }
  return String(val);
}

export function downloadSampleCsv(filename: string, rows: DataRow[]): void {
  const csv = Papa.unparse(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename);
}

export function downloadCleanedCsv(filename: string, rows: DataRow[]): void {
  const csv = Papa.unparse(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `${stripExtension(filename)}_cleaned.csv`);
}

export async function downloadCleanedExcel(filename: string, rows: DataRow[]): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Cleaned Data', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  if (headers.length > 0) {
    sheet.addRow(headers);
    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FF0F172A' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF1F5F9' },
    };
    rows.forEach((row) => {
      sheet.addRow(headers.map((h) => row[h] ?? ''));
    });

    headers.forEach((header, idx) => {
      const maxLen = Math.max(
        header.length,
        ...rows.slice(0, 200).map((r) => (r[header] ?? '').length)
      );
      sheet.getColumn(idx + 1).width = Math.min(45, Math.max(14, maxLen + 4));
    });
  }
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `${stripExtension(filename)}_cleaned.xlsx`);
}

export function downloadQualityReport(report: DataQualityReportRecord): void {
  const lines = [
    'AI SMART DATA CLEANER — DATA QUALITY REPORT',
    '==========================================',
    `Dataset: ${report.datasetName}`,
    `Generated: ${new Date().toISOString()}`,
    '',
    'QUALITY SCORE',
    `  Before Cleaning : ${report.qualityScoreBefore}%`,
    `  After Cleaning  : ${report.qualityScoreAfter}%`,
    '',
    'RECORD & ISSUE METRICS',
    `  Total Rows      : ${report.totalRowsBefore} -> ${report.totalRowsAfter}`,
    `  Missing Values  : ${report.missingValuesBefore} -> ${report.missingValuesAfter}`,
    `  Duplicate Rows  : ${report.duplicatesBefore} -> ${report.duplicatesAfter}`,
    `  Invalid Values  : ${report.invalidValuesBefore} -> ${report.invalidValuesAfter}`,
    '',
    'OPERATIONS APPLIED',
    ...(report.operationsApplied.length > 0
      ? report.operationsApplied.map((op, i) => `  ${i + 1}. ${op}`)
      : ['  None recorded']),
    '',
    'SUMMARY',
    `  ${report.summary}`,
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8;' });
  triggerDownload(blob, `${stripExtension(report.datasetName)}_quality_report.txt`);
}

function stripExtension(name: string): string {
  return name.replace(/\.(csv|xlsx|xls)$/i, '');
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const SAMPLE_DATASETS: Array<{
  id: string;
  name: string;
  description: string;
  fileType: 'csv';
  rows: DataRow[];
}> = [
  {
    id: 'sample_employees',
    name: 'Employee_Directory_Q4.csv',
    description: 'HR roster with duplicate employees, inconsistent date formats, missing salaries, and malformed emails.',
    fileType: 'csv',
    rows: [
      { 'Employee ID': 'EMP-101', 'Full Name': '  alice johnson ', 'Email Address': 'alice.johnson@acme.com', 'Phone Number': '4155550101', Department: 'engineering', 'Hire Date': '2022/03/15', Salary: '118000' },
      { 'Employee ID': 'EMP-102', 'Full Name': 'Bob Smith', 'Email Address': 'bob.smith@acme', 'Phone Number': '(415) 555-0102', Department: 'ENGINEERING', 'Hire Date': '04-12-2021', Salary: '125000' },
      { 'Employee ID': 'EMP-103', 'Full Name': 'Carol  Williams', 'Email Address': '', 'Phone Number': '415-555-0103', Department: 'Marketing', 'Hire Date': 'Jan 19, 2023', Salary: '94000' },
      { 'Employee ID': 'EMP-101', 'Full Name': '  alice johnson ', 'Email Address': 'alice.johnson@acme.com', 'Phone Number': '4155550101', Department: 'engineering', 'Hire Date': '2022/03/15', Salary: '118000' },
      { 'Employee ID': 'EMP-104', 'Full Name': 'david chen', 'Email Address': 'd.chen@acme.com', 'Phone Number': '12345', Department: 'Finance', 'Hire Date': '2020-11-08', Salary: 'N/A' },
      { 'Employee ID': 'EMP-105', 'Full Name': 'Elena Rostova', 'Email Address': 'elena.r@acme.com', 'Phone Number': '+1 650 555 0198', Department: 'Product', 'Hire Date': '2023-07-01', Salary: '132000' },
      { 'Employee ID': 'EMP-106', 'Full Name': 'Marcus Vance', 'Email Address': 'mvance@@acme.com', 'Phone Number': '650.555.0144', Department: 'sales', 'Hire Date': '15/09/2022', Salary: '' },
      { 'Employee ID': 'EMP-107', 'Full Name': 'Priya Nair', 'Email Address': 'priya.nair@acme.com', 'Phone Number': '4155550177', Department: 'Engineering', 'Hire Date': '2024-01-10', Salary: '129500' },
      { 'Employee ID': 'EMP-105', 'Full Name': 'Elena Rostova', 'Email Address': 'elena.r@acme.com', 'Phone Number': '+1 650 555 0198', Department: 'Product', 'Hire Date': '2023-07-01', Salary: '132000' },
      { 'Employee ID': 'EMP-108', 'Full Name': 'Liam OConnor', 'Email Address': 'liam.oconnor@acme.com', 'Phone Number': '', 'Department': 'Marketing', 'Hire Date': 'not_available', Salary: '89000' },
    ],
  },
  {
    id: 'sample_orders',
    name: 'Customer_Orders_Batch.csv',
    description: 'E-commerce ledger containing mixed currency strings, duplicate order IDs, blank regions, and unstandardized timestamps.',
    fileType: 'csv',
    rows: [
      { 'Order ID': 'ORD-8801', 'Customer Name': 'Sophia Martinez', 'Customer Email': 'sophia@retail.io', 'Order Date': '2026-01-05', Region: 'west ', 'Order Total': '249.50', Status: 'Completed' },
      { 'Order ID': 'ORD-8802', 'Customer Name': '  nathan brooks', 'Customer Email': 'nathan.brooks@mail.com', 'Order Date': '01/07/2026', Region: 'EAST', 'Order Total': '180.00', Status: 'completed' },
      { 'Order ID': 'ORD-8803', 'Customer Name': 'Hannah Kim', 'Customer Email': 'hannah_invalid', 'Order Date': '2026/01/09', Region: 'North', 'Order Total': 'N/A', Status: 'Pending' },
      { 'Order ID': 'ORD-8802', 'Customer Name': '  nathan brooks', 'Customer Email': 'nathan.brooks@mail.com', 'Order Date': '01/07/2026', Region: 'EAST', 'Order Total': '180.00', Status: 'completed' },
      { 'Order ID': 'ORD-8804', 'Customer Name': 'Oliver Grant', 'Customer Email': 'oliver@grant.co', 'Order Date': 'Jan 12, 2026', Region: '', 'Order Total': '415.75', Status: 'Completed' },
      { 'Order ID': 'ORD-8805', 'Customer Name': 'Maya Patel', 'Customer Email': 'maya.patel@studio.org', 'Order Date': '2026-01-14', Region: 'West', 'Order Total': '92.00', Status: 'Refunded' },
      { 'Order ID': 'ORD-8806', 'Customer Name': 'Lucas Meyer', 'Customer Email': '', 'Order Date': '16-01-2026', Region: 'South', 'Order Total': '310.20', Status: 'COMPLETED' },
      { 'Order ID': 'ORD-8807', 'Customer Name': 'Chloe Bennett', 'Customer Email': 'chloe.b@example.com', 'Order Date': '2026-01-18', Region: 'east', 'Order Total': '155.00', Status: 'Completed' },
    ],
  },
];
