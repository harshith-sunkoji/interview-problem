'use client';

import { useEffect, useState, useCallback, FormEvent } from 'react';
import { Bell, CheckCircle2, X } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { AlertItem, api } from '@/lib/api';
import { cn, formatCurrency, formatDateTime } from '@/lib/utils';

export default function AlertsPage() {
  const { user } = useAuth();
  const [statusTab, setStatusTab] = useState<'open' | 'acknowledged'>('open');
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Acknowledge modal
  const [activeAlert, setActiveAlert] = useState<AlertItem | null>(null);
  const [note, setNote] = useState('');
  const [ackSubmitting, setAckSubmitting] = useState(false);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAlerts(statusTab);
      setAlerts(res.alerts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load alerts.');
    } finally {
      setLoading(false);
    }
  }, [statusTab]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  async function handleAcknowledge(e: FormEvent) {
    e.preventDefault();
    if (!activeAlert || !note.trim()) return;
    setAckSubmitting(true);
    setError(null);
    try {
      await api.acknowledgeAlert(activeAlert.id, note.trim());
      setActiveAlert(null);
      setNote('');
      await loadAlerts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to acknowledge alert.');
    } finally {
      setAckSubmitting(false);
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Deductible Alerts</h1>
            <p className="text-sm text-slate-500">
              Raised once per threshold (50%, 75%, 100%) per member and policy year.
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            {(['open', 'acknowledged'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setStatusTab(tab)}
                className={cn(
                  'rounded-md px-4 py-1.5 text-xs font-medium capitalize transition-colors',
                  statusTab === tab
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="space-y-3">
          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500">
              Loading alerts...
            </div>
          ) : alerts.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white py-12 text-center">
              <Bell className="mx-auto mb-2 h-6 w-6 text-slate-300" />
              <div className="text-sm font-medium text-slate-700">
                No {statusTab} alerts
              </div>
              <div className="text-xs text-slate-500">
                Alerts appear automatically when uploaded claims cross deductible
                thresholds.
              </div>
            </div>
          ) : (
            alerts.map((a) => (
              <div
                key={a.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-xs font-bold',
                        a.thresholdPct >= 100
                          ? 'bg-red-100 text-red-700'
                          : a.thresholdPct >= 75
                            ? 'bg-orange-100 text-orange-700'
                            : 'bg-amber-100 text-amber-800',
                      )}
                    >
                      {a.thresholdPct}% Threshold
                    </span>
                    <span className="font-semibold text-slate-900">
                      {a.memberName} ({a.memberId})
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                      {a.groupId} — {a.groupName}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600">
                    Spend at trigger:{' '}
                    <span className="font-mono font-medium text-slate-900">
                      {formatCurrency(a.spendAtTrigger)}
                    </span>{' '}
                    of{' '}
                    <span className="font-mono font-medium text-slate-900">
                      {formatCurrency(a.deductibleAtTrigger)}
                    </span>{' '}
                    deductible · Policy {a.policyStart} to {a.policyEnd}
                  </div>

                  <div className="text-[11px] text-slate-400">
                    Triggered {formatDateTime(a.createdAt)}
                    {a.triggeredByFilename ? ` by ${a.triggeredByFilename}` : ''}
                  </div>

                  {a.status === 'acknowledged' && (
                    <div className="mt-2 rounded-md border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                      <div className="flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Acknowledged by {a.acknowledgedBy?.name ?? 'Analyst'} on{' '}
                        {a.acknowledgedAt ? formatDateTime(a.acknowledgedAt) : ''}
                      </div>
                      <div className="mt-0.5 text-emerald-800">&ldquo;{a.ackNote}&rdquo;</div>
                    </div>
                  )}
                </div>

                {a.status === 'open' && user?.role === 'analyst' && (
                  <button
                    onClick={() => {
                      setActiveAlert(a);
                      setNote('');
                    }}
                    className="shrink-0 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
                  >
                    Acknowledge
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Acknowledge Modal */}
      {activeAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleAcknowledge}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Acknowledge Alert
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {activeAlert.memberName} ({activeAlert.memberId}) —{' '}
                  {activeAlert.thresholdPct}% threshold
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveAlert(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4">
              <label
                htmlFor="ack-note"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Analyst note (required)
              </label>
              <textarea
                id="ack-note"
                required
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., Case manager assigned, watching next month's extract"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveAlert(null)}
                className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={ackSubmitting || !note.trim()}
                className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {ackSubmitting ? 'Saving...' : 'Confirm Acknowledge'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
