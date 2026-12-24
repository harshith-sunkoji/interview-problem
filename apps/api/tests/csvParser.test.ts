import { describe, it, expect } from 'vitest';
import {
  extractGroupIdFromFilename,
  parseClaimsCsv,
  parseMoney,
  parseMmDdYyyy,
  parseIsoDate,
} from '../src/services/csvParser';

describe('csvParser helpers', () => {
  it('extracts group ID from filename prefix', () => {
    expect(extractGroupIdFromFilename('GA_2026-01.csv')).toBe('GA');
    expect(extractGroupIdFromFilename('gb_2026-04.csv')).toBe('GB');
    expect(extractGroupIdFromFilename('path/to/GA_2026-04_resend.csv')).toBe('GA');
    expect(extractGroupIdFromFilename('badfilename.csv')).toBeNull();
  });

  it('parses currency strings precisely without floating point loss', () => {
    expect(parseMoney('14,455.00')?.toFixed(2)).toBe('14455.00');
    expect(parseMoney('$4,969.26')?.toFixed(2)).toBe('4969.26');
    expect(parseMoney('0.00')?.toFixed(2)).toBe('0.00');
    expect(parseMoney('N/A')).toBeNull();
    expect(parseMoney('')).toBeNull();
  });

  it('strictly validates MM/DD/YYYY and YYYY-MM-DD dates', () => {
    expect(parseMmDdYyyy('01/26/2026')?.toISOString().slice(0, 10)).toBe('2026-01-26');
    expect(parseMmDdYyyy('02/30/2026')).toBeNull();
    expect(parseIsoDate('2026-04-19')?.toISOString().slice(0, 10)).toBe('2026-04-19');
    expect(parseIsoDate('2026-13-01')).toBeNull();
  });
});

describe('parseClaimsCsv', () => {
  it('parses TPA One (GA) layout, skips TRAILER, and reports bad rows with physical line numbers', () => {
    const csv = [
      'Claim ID,Adj Seq,Member ID,Service Date,Paid Date,Paid Amount,Status,Diagnosis Code',
      '100159,0,A-0077,01/07/2026,01/26/2026,"14,455.00",PAID,F41.1',
      '100160,1,A-0077,01/08/2026,01/27/2026,500.00,REVERSED,I10',
      '100161,0,A-0078,01/09/2026,01/28/2026,N/A,PAID,I10',
      'TRAILER,3,,,,"14,955.00",,',
    ].join('\n');

    const result = parseClaimsCsv(csv);
    expect(result.layout).toBe('tpa_one');
    expect(result.totalDataRows).toBe(3);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].paidAmount.toFixed(2)).toBe('14455.00');
    expect(result.rows[1].status).toBe('REVERSED');
    expect(result.rows[1].version).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].rowNumber).toBe(4);
    expect(result.errors[0].reason).toContain('Invalid Paid Amount');
  });

  it('parses TPA Two (GB) layout with comment header, $ amounts, whitespace trimming, and P/V statuses', () => {
    const csv = [
      '# TPA Two claims extract, generated 2026-05-02',
      'claim_number,version,member,dos,paid_dt,amount,claim_status',
      '7700076,1, B-0179 ,2026-03-15,2026-04-09,"$4,969.26",P',
      '7700076,2,B-0179,2026-03-15,2026-04-19,$376.49,V',
    ].join('\n');

    const result = parseClaimsCsv(csv);
    expect(result.layout).toBe('tpa_two');
    expect(result.totalDataRows).toBe(2);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].memberId).toBe('B-0179');
    expect(result.rows[0].paidAmount.toFixed(2)).toBe('4969.26');
    expect(result.rows[0].status).toBe('PAID');
    expect(result.rows[1].status).toBe('REVERSED');
    expect(result.rows[1].rowNumber).toBe(4);
  });
});
