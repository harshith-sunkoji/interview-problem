'use client';

import { useEffect, useState, FormEvent, useRef } from 'react';
import { UploadCloud, FileText, AlertCircle, CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { api, UploadHistoryItem, UploadResult } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

export default function UploadsPage() {
  const { user } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [history, setHistory] = useState<UploadHistoryItem[]>([]);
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
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Upload Claim Files</h1>
          <p className="text-sm text-slate-500">
            Supports both TPA One (GA layout) and TPA Two (GB layout) CSV extracts.
            Re-uploading an identical file is safe and changes no totals.
          </p>
        </div>

        {/* Upload Form */}
        <form
          onSubmit={handleUpload}
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <div
            onClick={() => fileInputRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center transition-colors hover:border-blue-400 hover:bg-blue-50/40"
          >
            <UploadCloud className="mb-3 h-8 w-8 text-blue-600" />
            <div className="text-sm font-medium text-slate-800">
              {file ? file.name : 'Click to select a monthly claims CSV'}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Filename prefix identifies the group (e.g., GA_2026-01.csv, GB_2026-04.csv)
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>

          {error && (
            <div className="mt-4 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={!file || uploading}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
            >
              {uploading ? 'Processing file...' : 'Upload & Process'}
            </button>
          </div>
        </form>

        {/* Latest Upload Result */}
        {result && (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Processed {result.filename}
                </h2>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                  Group {result.groupId} · Layout {result.layoutDetected}
                </span>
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

            {result.errors.length > 0 && (
              <div className="overflow-hidden rounded-lg border border-red-200">
                <div className="bg-red-50 px-4 py-2 text-xs font-semibold text-red-800">
                  Rejected Rows ({result.errors.length})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-red-100 bg-white text-slate-500">
                      <tr>
                        <th className="px-4 py-2">Row #</th>
                        <th className="px-4 py-2">Reason</th>
                        <th className="px-4 py-2">Raw Row</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-red-50">
                      {result.errors.map((err, i) => (
                        <tr key={`${err.rowNumber}-${i}`}>
                          <td className="px-4 py-2 font-mono font-medium text-red-700">
                            {err.rowNumber}
                          </td>
                          <td className="px-4 py-2 text-slate-800">{err.reason}</td>
                          <td className="max-w-md truncate px-4 py-2 font-mono text-slate-500">
                            {JSON.stringify(err.rawRow)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Upload History */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="text-sm font-semibold text-slate-900">Upload History</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">File</th>
                  <th className="px-4 py-3">Group / Layout</th>
                  <th className="px-4 py-3">Uploaded By</th>
                  <th className="px-4 py-3 text-right">Accepted</th>
                  <th className="px-4 py-3 text-right">Dupes</th>
                  <th className="px-4 py-3 text-right">Older</th>
                  <th className="px-4 py-3 text-right">Rejected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No claim files uploaded yet.
                    </td>
                  </tr>
                ) : (
                  history.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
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
                      <td className="px-4 py-3 text-slate-600">{u.uploadedBy.email}</td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-700">
                        {u.rowsAccepted}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-500">
                        {u.rowsSkippedDuplicate}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-500">
                        {u.rowsSkippedOlder}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        <span
                          className={
                            u.rowsRejected > 0
                              ? 'font-semibold text-red-600'
                              : 'text-slate-400'
                          }
                        >
                          {u.rowsRejected}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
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
    <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className={`mt-0.5 text-lg font-bold ${color}`}>{value}</div>
    </div>
  );
}
