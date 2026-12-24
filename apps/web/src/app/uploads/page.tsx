'use client';

import { Fragment, useEffect, useState, FormEvent, useRef, DragEvent } from 'react';
import {
  UploadCloud,
  FileText,
  AlertCircle,
  CheckCircle2,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { api, UploadErrorRow, UploadHistoryItem, UploadResult } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';

export default function UploadsPage() {
  const { user } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [history, setHistory] = useState<UploadHistoryItem[]>([]);
  const [expandedUploadId, setExpandedUploadId] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function loadHistory() {
    try {
      const res = await api.getUploads();
      setHistory(res.uploads);
    } catch {
      // ignore if broker
    }
  }

  useEffect(() => {
    if (user?.role === 'analyst') {
      loadHistory();
    }
  }, [user]);

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      setFile(dropped);
      setError(null);
    }
  }

  async function handleUpload(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.uploadClaims(file);
      setResult(res);
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  if (user?.role !== 'analyst') {
    return (
      <AppShell>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
          Only stop-loss analysts can upload claim files.
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EDE9FE] to-[#E2DAFD] text-[#5B2DE0] shadow-sm ring-1 ring-[#DDD5FC]">
            <UploadCloud className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-[26px] font-bold leading-tight tracking-tight text-[#1A133A]">
              Upload Claim Files
            </h1>
            <p className="mt-0.5 text-[13px] text-[#6A628A]">
              Auto-detects both TPA One (<span className="font-mono">GA</span>) and TPA
              Two (<span className="font-mono">GB</span>) CSV extracts. Re-uploading an
              identical file changes no totals.
            </p>
          </div>
        </div>

        {/* Upload Dropzone */}
        <Card className="p-6">
          <form onSubmit={handleUpload}>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                'flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-all',
                dragging
                  ? 'border-[#6B3BF0] bg-[#F3EFFE]'
                  : 'border-[#D4CEF0] bg-[#FAF9FE] hover:border-[#8B6AF0] hover:bg-[#F4F1FE]',
              )}
            >
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAE4FE] text-[#5B2DE0]">
                <UploadCloud className="h-6 w-6" />
              </div>
              {file ? (
                <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 shadow-sm">
                  <FileText className="h-4 w-4 text-blue-600" />
                  <span>{file.name}</span>
                  <span className="text-xs text-slate-400">
                    ({(file.size / 1024).toFixed(1)} KB)
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="ml-1 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label="Remove file"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="text-sm font-semibold text-slate-800">
                    Drag &amp; drop a claims CSV here, or click to browse
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    Filename prefix identifies the group (e.g.,{' '}
                    <span className="font-mono">GA_2026-01.csv</span>,{' '}
                    <span className="font-mono">GB_2026-04.csv</span>)
                  </div>
                </>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </div>

            {error && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {error}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2 text-[11px] text-slate-500">
                <Badge tone="slate">TPA One: MM/DD/YYYY · TRAILER skipped</Badge>
                <Badge tone="slate">TPA Two: # header · $ amounts · P/V</Badge>
              </div>
              <Button type="submit" disabled={!file || uploading}>
                {uploading ? 'Processing file...' : 'Upload & Process'}
              </Button>
            </div>
          </form>
        </Card>

        {/* Latest Upload Result */}
        {result && (
          <Card className="space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Processed {result.filename}
                </h2>
                <Badge tone="indigo">Group {result.groupId}</Badge>
                <Badge tone="slate">Layout: {result.layoutDetected}</Badge>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              <Stat label="Total Rows" value={result.rowsTotal} />
              <Stat label="Accepted" value={result.rowsAccepted} tone="green" />
              <Stat label="Duplicates" value={result.rowsSkippedDuplicate} />
              <Stat label="Older Skipped" value={result.rowsSkippedOlder} />
              <Stat
                label="Rejected"
                value={result.rowsRejected}
                tone={result.rowsRejected > 0 ? 'red' : undefined}
              />
              <Stat
                label="Alerts Raised"
                value={result.alertsCreated}
                tone={result.alertsCreated > 0 ? 'amber' : undefined}
              />
            </div>

            {result.errors.length > 0 && <ErrorsTable errors={result.errors} />}
          </Card>
        )}

        {/* Upload History */}
        <Card className="overflow-hidden">
          <div className="border-b border-[#EAE7F7] px-6 py-4">
            <h2 className="text-sm font-bold text-[#1A133A]">Upload History</h2>
          </div>
          {history.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" />}
              title="No claim files uploaded yet"
              description="Upload a monthly CSV file from data/claims/ to populate member spend and alerts."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EAE7F7] bg-[#F8F7FC] font-semibold uppercase tracking-wider text-[#625B80]">
                  <tr>
                    <th className="px-5 py-3">File</th>
                    <th className="px-4 py-3">Group / Layout</th>
                    <th className="px-4 py-3">Uploaded By</th>
                    <th className="px-4 py-3 text-right">Accepted</th>
                    <th className="px-4 py-3 text-right">Dupes</th>
                    <th className="px-4 py-3 text-right">Older</th>
                    <th className="px-5 py-3 text-right">Rejected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((u) => {
                    const isExpanded = expandedUploadId === u.id;
                    const hasErrors = u.errors.length > 0;
                    return (
                      <Fragment key={u.id}>
                        <tr
                          onClick={() =>
                            hasErrors &&
                            setExpandedUploadId(isExpanded ? null : u.id)
                          }
                          className={cn(
                            'transition-colors',
                            hasErrors ? 'cursor-pointer hover:bg-slate-50' : '',
                          )}
                        >
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-2 font-medium text-slate-900">
                              <FileText className="h-3.5 w-3.5 text-slate-400" />
                              {u.filename}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {formatDateTime(u.uploadedAt)}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {u.groupId} · {u.layoutDetected}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {u.uploadedBy.email}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-medium text-emerald-700">
                            {u.rowsAccepted}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-500">
                            {u.rowsSkippedDuplicate}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-500">
                            {u.rowsSkippedOlder}
                          </td>
                          <td className="px-5 py-3 text-right font-mono">
                            <span
                              className={cn(
                                'inline-flex items-center gap-1',
                                hasErrors
                                  ? 'font-semibold text-red-600'
                                  : 'text-slate-400',
                              )}
                            >
                              {u.rowsRejected}
                              {hasErrors &&
                                (isExpanded ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ))}
                            </span>
                          </td>
                        </tr>
                        {isExpanded && hasErrors && (
                          <tr>
                            <td colSpan={7} className="bg-slate-50 px-5 py-4">
                              <ErrorsTable errors={u.errors} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}

function ErrorsTable({ errors }: { errors: UploadErrorRow[] }) {
  return (
    <div className="overflow-hidden rounded-xl border border-[#F6C8D1] bg-white">
      <div className="bg-[#FFF2F4] px-4 py-2 text-xs font-semibold text-[#B41935]">
        Rejected Rows ({errors.length})
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#FBE3E8] bg-white text-[#6A628A]">
            <tr>
              <th className="w-20 whitespace-nowrap px-4 py-2.5 font-semibold">Row #</th>
              <th className="w-56 px-4 py-2.5 font-semibold">Reason</th>
              <th className="px-4 py-2.5 font-semibold">Raw Row</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#FBE3E8]">
            {errors.map((err, i) => {
              const entries = Object.entries(err.rawRow ?? {});
              return (
                <tr key={`${err.rowNumber}-${i}`} className="align-top">
                  <td className="whitespace-nowrap px-4 py-3 font-mono font-bold text-[#BE123C]">
                    {err.rowNumber}
                  </td>
                  <td className="px-4 py-3 font-medium text-[#1A133A]">
                    {err.reason}
                  </td>
                  <td className="px-4 py-3">
                    {entries.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {entries.map(([key, value]) => (
                          <span
                            key={key}
                            className="inline-flex items-baseline gap-1 rounded-md border border-[#E6E3F6] bg-[#F8F7FC] px-2 py-0.5 font-mono text-[11px] leading-snug"
                          >
                            <span className="font-semibold text-[#5B4F82]">{key}:</span>
                            <span className="break-all text-[#1A133A]">
                              {value === '' ? '""' : String(value)}
                            </span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <pre className="whitespace-pre-wrap break-all font-mono text-[11px] text-[#514973]">
                        {JSON.stringify(err.rawRow, null, 2)}
                      </pre>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: 'green' | 'red' | 'amber';
}) {
  const color =
    tone === 'green'
      ? 'text-emerald-700'
      : tone === 'red'
        ? 'text-red-600'
        : tone === 'amber'
          ? 'text-amber-600'
          : 'text-slate-900';
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
      <div className="text-[11px] font-medium text-slate-500">{label}</div>
      <div className={`mt-0.5 text-xl font-bold ${color}`}>{value}</div>
    </div>
  );
}
