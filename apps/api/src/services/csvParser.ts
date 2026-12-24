import Decimal from 'decimal.js';

export type ClaimStatusValue = 'PAID' | 'REVERSED';

export interface ParsedClaimRow {
  rowNumber: number;
  claimId: string;
  version: number;
  memberId: string;
  serviceDate: Date;
  paidDate: Date;
  paidAmount: Decimal;
  status: ClaimStatusValue;
  diagnosisCode: string | null;
  rawRow: Record<string, string>;
}

export interface RowError {
  rowNumber: number;
  reason: string;
  rawRow: Record<string, string>;
}

export interface ParseFileResult {
  layout: 'tpa_one' | 'tpa_two';
  totalDataRows: number;
  rows: ParsedClaimRow[];
  errors: RowError[];
}

export function extractGroupIdFromFilename(filename: string): string | null {
  const base = filename.split('/').pop()?.split('\\').pop() ?? filename;
  const match = /^([A-Za-z0-9]+)_/.exec(base);
  return match ? match[1].toUpperCase() : null;
}

export function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Parse MM/DD/YYYY (strict calendar check).
 */
export function parseMmDdYyyy(raw: string): Date | null {
  const trimmed = raw.trim();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return d;
}

/**
 * Parse YYYY-MM-DD (strict calendar check).
 */
export function parseIsoDate(raw: string): Date | null {
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return d;
}

/**
 * Parse currency amount strings like `"14,455.00"`, `"$4,969.26"`, `"263.79"` into a Decimal.
 * Rejects non-numeric strings (e.g., `"N/A"`) and empty strings.
 */
export function parseMoney(raw: string): Decimal | null {
  const cleaned = raw.trim().replace(/[$,\s]/g, '');
  if (!cleaned || !/^-?\d+(\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  try {
    return new Decimal(cleaned).toDecimalPlaces(2);
  } catch {
    return null;
  }
}

export function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * Minimal RFC-4180 compliant single-CSV-file parser using `csv-parse/sync`
 * so we preserve exact 1-based physical line numbers (including comment lines).
 */
import { parse } from 'csv-parse/sync';

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/\s+/g, ' ');
}

function mapStatusTpaOne(raw: string): ClaimStatusValue | null {
  const s = raw.trim().toUpperCase();
  if (s === 'PAID') return 'PAID';
  if (s === 'REVERSED' || s === 'VOID' || s === 'VOIDED') return 'REVERSED';
  return null;
}

function mapStatusTpaTwo(raw: string): ClaimStatusValue | null {
  const s = raw.trim().toUpperCase();
  if (s === 'P' || s === 'PAID') return 'PAID';
  if (s === 'V' || s === 'R' || s === 'VOID' || s === 'VOIDED' || s === 'REVERSED') {
    return 'REVERSED';
  }
  return null;
}

export function parseClaimsCsv(content: string): ParseFileResult {
  const text = content.replace(/^\uFEFF/, '');
  const physicalLines = text.split(/\r?\n/);

  // Skip leading comment lines (e.g., `# TPA Two claims extract, ...`) and blank lines
  let headerLineIndex = 0;
  while (headerLineIndex < physicalLines.length) {
    const line = physicalLines[headerLineIndex].trim();
    if (!line || line.startsWith('#')) {
      headerLineIndex++;
      continue;
    }
    break;
  }

  if (headerLineIndex >= physicalLines.length) {
    throw new Error('CSV file is empty or contains only comments.');
  }

  const csvBody = physicalLines.slice(headerLineIndex).join('\n');
  const records = parse(csvBody, {
    columns: false,
    skip_empty_lines: false,
    relax_column_count: true,
    bom: true,
  }) as string[][];

  if (records.length === 0) {
    throw new Error('CSV file has no header row.');
  }

  const headers = records[0].map((h) => h.trim());
  const headerSet = new Set(headers.map(normalizeHeader));

  const isTpaOne =
    headerSet.has('claim id') &&
    headerSet.has('adj seq') &&
    headerSet.has('member id') &&
    headerSet.has('service date') &&
    headerSet.has('paid amount');

  const isTpaTwo =
    headerSet.has('claim_number') &&
    headerSet.has('version') &&
    headerSet.has('member') &&
    headerSet.has('dos') &&
    headerSet.has('amount');

  if (!isTpaOne && !isTpaTwo) {
    throw new Error(
      `Unrecognized claims CSV layout. Found headers: ${headers.join(', ')}`,
    );
  }

  const layout: 'tpa_one' | 'tpa_two' = isTpaOne ? 'tpa_one' : 'tpa_two';
  const rows: ParsedClaimRow[] = [];
  const errors: RowError[] = [];
  let totalDataRows = 0;

  for (let i = 1; i < records.length; i++) {
    const cols = records[i];
    // 1-based physical line number in the uploaded file
    const rowNumber = headerLineIndex + i + 1;

    // Skip blank trailing lines
    if (cols.length === 0 || cols.every((c) => c.trim() === '')) {
      continue;
    }

    const rawRow: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      rawRow[headers[c] || `col_${c + 1}`] = (cols[c] ?? '').trim();
    }

    // Build case-insensitive accessor
    const get = (key: string): string => {
      const idx = headers.findIndex((h) => normalizeHeader(h) === key);
      return idx >= 0 ? (cols[idx] ?? '').trim() : '';
    };

    if (layout === 'tpa_one') {
      const claimId = get('claim id');
      // Skip TPA One summary/trailer footer row (not a claim, not an error)
      if (claimId.toUpperCase() === 'TRAILER' || claimId.toUpperCase() === 'TOTAL') {
        continue;
      }
      totalDataRows++;

      const versionRaw = get('adj seq');
      const memberId = get('member id');
      const serviceDateRaw = get('service date');
      const paidDateRaw = get('paid date');
      const amountRaw = get('paid amount');
      const statusRaw = get('status');
      const diagnosisCode = get('diagnosis code') || null;

      if (!claimId) {
        errors.push({ rowNumber, reason: 'Missing Claim ID', rawRow });
        continue;
      }
      const version = parseNonNegativeInt(versionRaw);
      if (version === null) {
        errors.push({
          rowNumber,
          reason: `Invalid Adj Seq / version: "${versionRaw}"`,
          rawRow,
        });
        continue;
      }
      if (!memberId) {
        errors.push({ rowNumber, reason: 'Missing Member ID', rawRow });
        continue;
      }
      const serviceDate = parseMmDdYyyy(serviceDateRaw);
      if (!serviceDate) {
        errors.push({
          rowNumber,
          reason: `Invalid Service Date (expected MM/DD/YYYY): "${serviceDateRaw}"`,
          rawRow,
        });
        continue;
      }
      const paidDate = parseMmDdYyyy(paidDateRaw);
      if (!paidDate) {
        errors.push({
          rowNumber,
          reason: `Invalid Paid Date (expected MM/DD/YYYY): "${paidDateRaw}"`,
          rawRow,
        });
        continue;
      }
      const paidAmount = parseMoney(amountRaw);
      if (!paidAmount) {
        errors.push({
          rowNumber,
          reason: `Invalid Paid Amount: "${amountRaw}"`,
          rawRow,
        });
        continue;
      }
      const status = mapStatusTpaOne(statusRaw);
      if (!status) {
        errors.push({
          rowNumber,
          reason: `Unknown Status: "${statusRaw}"`,
          rawRow,
        });
        continue;
      }

      rows.push({
        rowNumber,
        claimId,
        version,
        memberId,
        serviceDate,
        paidDate,
        paidAmount,
        status,
        diagnosisCode,
        rawRow,
      });
    } else {
      const claimId = get('claim_number');
      if (claimId.toUpperCase() === 'TRAILER' || claimId.toUpperCase() === 'TOTAL') {
        continue;
      }
      totalDataRows++;

      const versionRaw = get('version');
      const memberId = get('member');
      const serviceDateRaw = get('dos');
      const paidDateRaw = get('paid_dt');
      const amountRaw = get('amount');
      const statusRaw = get('claim_status');

      if (!claimId) {
        errors.push({ rowNumber, reason: 'Missing claim_number', rawRow });
        continue;
      }
      const version = parseNonNegativeInt(versionRaw);
      if (version === null) {
        errors.push({
          rowNumber,
          reason: `Invalid version: "${versionRaw}"`,
          rawRow,
        });
        continue;
      }
      if (!memberId) {
        errors.push({ rowNumber, reason: 'Missing member', rawRow });
        continue;
      }
      const serviceDate = parseIsoDate(serviceDateRaw);
      if (!serviceDate) {
        errors.push({
          rowNumber,
          reason: `Invalid dos (expected YYYY-MM-DD): "${serviceDateRaw}"`,
          rawRow,
        });
        continue;
      }
      const paidDate = parseIsoDate(paidDateRaw);
      if (!paidDate) {
        errors.push({
          rowNumber,
          reason: `Invalid paid_dt (expected YYYY-MM-DD): "${paidDateRaw}"`,
          rawRow,
        });
        continue;
      }
      const paidAmount = parseMoney(amountRaw);
      if (!paidAmount) {
        errors.push({
          rowNumber,
          reason: `Invalid amount: "${amountRaw}"`,
          rawRow,
        });
        continue;
      }
      const status = mapStatusTpaTwo(statusRaw);
      if (!status) {
        errors.push({
          rowNumber,
          reason: `Unknown claim_status: "${statusRaw}"`,
          rawRow,
        });
        continue;
      }

      rows.push({
        rowNumber,
        claimId,
        version,
        memberId,
        serviceDate,
        paidDate,
        paidAmount,
        status,
        diagnosisCode: null,
        rawRow,
      });
    }
  }

  return { layout, totalDataRows, rows, errors };
}
