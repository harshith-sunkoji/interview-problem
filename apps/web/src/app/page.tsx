'use client';

import { useEffect, useState, useCallback } from 'react';
import { Search, X, Layers, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  api,
  GroupSummary,
  MemberDrilldownResponse,
  SpendResponse,
} from '@/lib/api';
import { cn, formatCurrency } from '@/lib/utils';

export default function SpendDashboardPage() {
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [selectedPolicyId, setSelectedPolicyId] = useState<number | undefined>();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'pct_used' | 'spend' | 'excess' | 'member_id'>('pct_used');
  const [spendData, setSpendData] = useState<SpendResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Drill-down modal state
  const [drilldown, setDrilldown] = useState<MemberDrilldownResponse | null>(null);
  const [drilldownLoading, setDrilldownLoading] = useState(false);

  useEffect(() => {
    api
      .getGroups()
      .then((res) => {
        setGroups(res.groups);
        if (res.groups.length > 0) {
          const first = res.groups[0];
          setSelectedGroupId(first.id);
          setSelectedPolicyId(first.policies[0]?.id);
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load groups.');
        setLoading(false);
      });
  }, []);

  const loadSpend = useCallback(async () => {
    if (!selectedGroupId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getSpend(selectedGroupId, selectedPolicyId, search, sort);
      setSpendData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load member spend.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroupId, selectedPolicyId, search, sort]);

  useEffect(() => {
    loadSpend();
  }, [loadSpend]);

  const currentGroup = groups.find((g) => g.id === selectedGroupId);

  async function openMemberDrilldown(memberId: string) {
    setDrilldownLoading(true);
    setDrilldown(null);
    try {
      const detail = await api.getMemberClaims(selectedGroupId, memberId);
      setDrilldown(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load member claims.');
    } finally {
      setDrilldownLoading(false);
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header & Filters */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Member Spend</h1>
            <p className="text-sm text-slate-500">
              Ranked by proximity to each member&apos;s specific stop-loss deductible.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Group
              </label>
              <select
                value={selectedGroupId}
                onChange={(e) => {
                  const newId = e.target.value;
                  setSelectedGroupId(newId);
                  const grp = groups.find((g) => g.id === newId);
                  setSelectedPolicyId(grp?.policies[0]?.id);
                }}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.id} — {g.name} ({g.openAlertCount} open)
                  </option>
                ))}
              </select>
            </div>

            {currentGroup && currentGroup.policies.length > 0 && (
              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
                  Policy Year
                </label>
                <select
                  value={selectedPolicyId ?? ''}
                  onChange={(e) => setSelectedPolicyId(Number(e.target.value))}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
                >
                  {currentGroup.policies.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.policyStart} to {p.policyEnd} (
                      {formatCurrency(p.specificDeductible)})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Summary Cards */}
        {spendData && (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <SummaryCard
              label="Total Policy Spend"
              value={formatCurrency(spendData.summary.totalSpend)}
              subtext={`${spendData.summary.memberCount} members`}
            />
            <SummaryCard
              label="Total Excess Above Deductible"
              value={formatCurrency(spendData.summary.totalExcess)}
              subtext={
                spendData.policy
                  ? `Base deductible ${formatCurrency(spendData.policy.specificDeductible)}`
                  : ''
              }
              highlight={Number(spendData.summary.totalExcess) > 0}
            />
            <SummaryCard
              label="Members ≥ 50% Used"
              value={String(spendData.summary.membersOver50)}
              subtext="Watch list"
            />
            <SummaryCard
              label="Members ≥ 100% Used"
              value={String(spendData.summary.membersOver100)}
              subtext="Specific stop-loss hit"
              highlight={spendData.summary.membersOver100 > 0}
            />
          </div>
        )}

        {/* Search & Sort Bar */}
        <div className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search member ID or name..."
              className="w-full rounded-md border border-slate-200 py-1.5 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span>Sort by:</span>
            <select
              value={sort}
              onChange={(e) =>
                setSort(e.target.value as 'pct_used' | 'spend' | 'excess' | 'member_id')
              }
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
            >
              <option value="pct_used">% Deductible Used</option>
              <option value="spend">Total Spend</option>
              <option value="excess">Excess</option>
              <option value="member_id">Member ID</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Spend Table */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Deductible</th>
                  <th className="px-4 py-3 text-right">Spend</th>
                  <th className="px-4 py-3">% Used</th>
                  <th className="px-4 py-3 text-right">Excess</th>
                  <th className="px-4 py-3 text-right">Claims</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      Loading spend data...
                    </td>
                  </tr>
                ) : !spendData || spendData.members.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No members found.
                    </td>
                  </tr>
                ) : (
                  spendData.members.map((m) => (
                    <tr
                      key={m.memberId}
                      className="transition-colors hover:bg-slate-50"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {m.firstName} {m.lastName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {m.memberId} · {m.relationship}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-800">
                            {formatCurrency(m.deductible)}
                          </span>
                          {m.isLasered && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-800">
                              Laser
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-medium text-slate-900">
                        {formatCurrency(m.spend)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={cn(
                                'h-full rounded-full transition-all',
                                m.pctUsed >= 100
                                  ? 'bg-red-500'
                                  : m.pctUsed >= 75
                                    ? 'bg-orange-500'
                                    : m.pctUsed >= 50
                                      ? 'bg-amber-400'
                                      : 'bg-blue-500',
                              )}
                              style={{ width: `${Math.min(100, m.pctUsed)}%` }}
                            />
                          </div>
                          <span className="w-14 text-xs font-medium text-slate-700">
                            {m.pctUsed.toFixed(1)}%
                          </span>
                          {m.highestAlertThreshold && (
                            <span
                              className={cn(
                                'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                m.highestAlertThreshold >= 100
                                  ? 'bg-red-100 text-red-700'
                                  : m.highestAlertThreshold >= 75
                                    ? 'bg-orange-100 text-orange-700'
                                    : 'bg-amber-100 text-amber-700',
                              )}
                            >
                              {m.highestAlertThreshold}% alert
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        <span
                          className={cn(
                            Number(m.excess) > 0
                              ? 'font-semibold text-red-600'
                              : 'text-slate-400',
                          )}
                        >
                          {formatCurrency(m.excess)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600">
                        {m.claimCount}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => openMemberDrilldown(m.memberId)}
                          className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Claims
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Member Claim & Version Drill-Down Modal */}
      {(drilldownLoading || drilldown) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  {drilldown
                    ? `${drilldown.member.firstName} ${drilldown.member.lastName} (${drilldown.member.memberId})`
                    : 'Loading member claims...'}
                </h2>
                {drilldown && (
                  <p className="text-xs text-slate-500">
                    Group {drilldown.member.groupId} · {drilldown.member.relationship} ·
                    DOB {drilldown.member.dateOfBirth}
                  </p>
                )}
              </div>
              <button
                onClick={() => {
                  setDrilldown(null);
                  setDrilldownLoading(false);
                }}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {drilldownLoading ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Loading claims and version history...
                </div>
              ) : drilldown && drilldown.claims.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  No claims loaded for this member yet.
                </div>
              ) : (
                <div className="space-y-4">
                  {drilldown?.claims.map((claim) => (
                    <div
                      key={claim.claimId}
                      className="overflow-hidden rounded-lg border border-slate-200"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-2.5 text-xs">
                        <div className="flex items-center gap-2">
                          <Layers className="h-3.5 w-3.5 text-slate-500" />
                          <span className="font-semibold text-slate-900">
                            Claim {claim.claimId}
                          </span>
                          <span className="text-slate-500">
                            Current v{claim.currentVersion}
                          </span>
                          {claim.status === 'REVERSED' ? (
                            <span className="inline-flex items-center gap-1 rounded bg-slate-200 px-1.5 py-0.5 font-medium text-slate-700">
                              <AlertTriangle className="h-3 w-3" /> REVERSED ($0.00)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 font-medium text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" /> PAID
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="text-slate-500">{claim.policyLabel}</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {formatCurrency(claim.effectiveAmount)}
                          </span>
                        </div>
                      </div>

                      <div className="divide-y divide-slate-100 text-xs">
                        {claim.versions.map((v) => (
                          <div
                            key={v.version}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
                          >
                            <div className="flex items-center gap-3">
                              <span
                                className={cn(
                                  'rounded px-1.5 py-0.5 font-mono font-semibold',
                                  v.version === claim.currentVersion
                                    ? 'bg-blue-100 text-blue-700'
                                    : 'bg-slate-100 text-slate-500',
                                )}
                              >
                                v{v.version}
                              </span>
                              <span className="text-slate-600">
                                Service: {v.serviceDate}
                              </span>
                              <span className="text-slate-600">Paid: {v.paidDate}</span>
                              <span className="text-slate-500">{v.uploadFilename}</span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="text-slate-500">{v.status}</span>
                              <span className="font-mono text-slate-700">
                                Raw {formatCurrency(v.paidAmount)} → Eff{' '}
                                {formatCurrency(v.effectiveAmount)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

function SummaryCard({
  label,
  value,
  subtext,
  highlight,
}: {
  label: string;
  value: string;
  subtext: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div
        className={cn(
          'mt-1 text-2xl font-bold tracking-tight',
          highlight ? 'text-red-600' : 'text-slate-900',
        )}
      >
        {value}
      </div>
      {subtext && <div className="mt-1 text-xs text-slate-400">{subtext}</div>}
    </div>
  );
}
