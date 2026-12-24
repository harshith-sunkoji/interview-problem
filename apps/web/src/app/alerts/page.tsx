'use client';

import { useEffect, useState, useCallback, FormEvent } from 'react';
import { Bell, CheckCircle2, ShieldCheck, Info } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Overlay';
import { AlertItem, api } from '@/lib/api';
import { cn, formatCurrency, formatDateTime } from '@/lib/utils';

const QUICK_NOTES = [
  'Case manager assigned',
  'Reviewed with broker team',
  'Large-claim notice sent to underwriting',
];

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
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FEEBEF] to-[#FBD5DC] text-[#C81E3A] shadow-sm ring-1 ring-[#F8C8D2]">
              <Bell className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-[26px] font-bold leading-tight tracking-tight text-[#1A133A]">
                Deductible Alerts
              </h1>
              <p className="mt-0.5 text-[13px] text-[#6A628A]">
                Raised once per threshold (50%, 75%, 100%) per member and policy year,
                newest first.
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-full border border-[#E2DFF5] bg-white p-1 shadow-sm">
            {(['open', 'acknowledged'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setStatusTab(tab)}
                className={cn(
                  'rounded-full px-4 py-1.5 text-xs font-semibold capitalize transition-all',
                  statusTab === tab
                    ? 'bg-gradient-to-r from-[#4C28D6] to-[#6B3BF0] text-white shadow-sm'
                    : 'text-[#5A527A] hover:text-[#1A133A]',
                )}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {user?.role === 'broker' && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-[#DDD5FC] bg-[#F4F1FF] px-4 py-3 text-xs text-[#4C28D6]">
            <Info className="h-4 w-4 shrink-0 text-[#5B2DE0]" />
            <span>
              <strong>Read-only broker view:</strong> You are seeing alerts scoped to{' '}
              <strong>{user.groupIds.join(', ')}</strong>. Only stop-loss analysts can
              acknowledge alerts.
            </span>
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-[#F8D0D8] bg-[#FFF4F6] px-4 py-3 text-sm font-medium text-[#BE123C]">
            {error}
          </div>
        )}

        <div className="space-y-3">
          {loading ? (
            Array.from({ length: 3 }).map((_, idx) => (
              <Card key={idx} className="animate-pulse p-5">
                <div className="h-4 w-48 rounded bg-slate-200" />
                <div className="mt-2 h-3 w-72 rounded bg-slate-100" />
              </Card>
            ))
          ) : alerts.length === 0 ? (
            <Card>
              <EmptyState
                icon={
                  statusTab === 'open' ? (
                    <ShieldCheck className="h-6 w-6 text-emerald-500" />
                  ) : (
                    <Bell className="h-6 w-6" />
                  )
                }
                title={`No ${statusTab} alerts`}
                description={
                  statusTab === 'open'
                    ? 'All caught up. New alerts appear automatically when uploaded claims cross deductible thresholds.'
                    : 'Acknowledged alerts and analyst notes will appear here.'
                }
              />
            </Card>
          ) : (
            alerts.map((a) => {
              const borderAccent =
                a.thresholdPct >= 100
                  ? 'border-l-red-500'
                  : a.thresholdPct >= 75
                    ? 'border-l-orange-500'
                    : 'border-l-amber-400';

              const badgeTone =
                a.thresholdPct >= 100
                  ? 'red'
                  : a.thresholdPct >= 75
                    ? 'orange'
                    : 'amber';

              return (
                <Card
                  key={a.id}
                  className={cn(
                    'border-l-4 p-5 transition-shadow hover:shadow-md',
                    borderAccent,
                  )}
                >
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={badgeTone}>{a.thresholdPct}% Threshold</Badge>
                        <span className="text-sm font-semibold text-slate-900">
                          {a.memberName}
                        </span>
                        <span className="font-mono text-xs text-slate-500">
                          ({a.memberId})
                        </span>
                        <Badge tone="slate">
                          {a.groupId} — {a.groupName}
                        </Badge>
                      </div>

                      <div className="text-xs text-slate-600">
                        Spend at trigger:{' '}
                        <strong className="font-mono text-slate-900">
                          {formatCurrency(a.spendAtTrigger)}
                        </strong>{' '}
                        of{' '}
                        <strong className="font-mono text-slate-900">
                          {formatCurrency(a.deductibleAtTrigger)}
                        </strong>{' '}
                        deductible · Policy {a.policyStart} → {a.policyEnd}
                      </div>

                      <div className="text-[11px] text-slate-400">
                        Triggered {formatDateTime(a.createdAt)}
                        {a.triggeredByFilename ? ` by ${a.triggeredByFilename}` : ''}
                      </div>

                      {a.status === 'acknowledged' && (
                        <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
                          <div className="flex items-center gap-1.5 font-semibold">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            Acknowledged by {a.acknowledgedBy?.name ?? 'Analyst'} ·{' '}
                            {a.acknowledgedAt ? formatDateTime(a.acknowledgedAt) : ''}
                          </div>
                          <div className="mt-1 text-emerald-800">
                            &ldquo;{a.ackNote}&rdquo;
                          </div>
                        </div>
                      )}
                    </div>

                    {a.status === 'open' && user?.role === 'analyst' && (
                      <Button
                        size="sm"
                        className="shrink-0"
                        onClick={() => {
                          setActiveAlert(a);
                          setNote('');
                        }}
                      >
                        Acknowledge
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })
          )}
        </div>
      </div>

      {/* Acknowledge Modal */}
      <Modal
        open={Boolean(activeAlert)}
        onClose={() => setActiveAlert(null)}
        title="Acknowledge Alert"
        subtitle={
          activeAlert
            ? `${activeAlert.memberName} (${activeAlert.memberId}) — ${activeAlert.thresholdPct}% threshold`
            : undefined
        }
      >
        <form onSubmit={handleAcknowledge} className="space-y-4">
          <div>
            <div className="mb-1.5 text-[11px] font-medium text-slate-500">
              Quick note templates
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_NOTES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNote(preset)}
                  className="rounded-full border border-[#E2DFF5] bg-[#F7F6FC] px-2.5 py-1 text-[11px] font-medium text-[#5A527A] transition-colors hover:border-[#C5B8F5] hover:bg-[#EFEAFE] hover:text-[#5B2DE0]"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="ack-note"
              className="mb-1.5 block text-xs font-semibold text-[#3C3460]"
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
              className="w-full rounded-xl border border-[#DFDBF2] px-3 py-2 text-sm text-[#1A133A] outline-none focus:border-[#6B3BF0] focus:ring-2 focus:ring-[#EDE9FE]"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setActiveAlert(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={ackSubmitting || !note.trim()}
            >
              {ackSubmitting ? 'Saving...' : 'Confirm Acknowledge'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
