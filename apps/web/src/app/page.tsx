'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Search,
  Layers,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  TrendingUp,
  Users,
  ShieldAlert,
  ChevronRight,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, KpiCard } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Drawer } from '@/components/ui/Overlay';
import {
  api,
  GroupSummary,
  MemberDrilldownResponse,
  SpendResponse,
} from '@/lib/api';
import { cn, formatCurrency } from '@/lib/utils';

type QuickFilter = 'all' | 'over50' | 'over75' | 'over100' | 'lasered';

export default function SpendDashboardPage() {
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [selectedPolicyId, setSelectedPolicyId] = useState<number | undefined>();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'pct_used' | 'spend' | 'excess' | 'member_id'>('pct_used');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [spendData, setSpendData] = useState<SpendResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Slide-over drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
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

  const visibleMembers = useMemo(() => {
    if (!spendData) return [];
    return spendData.members.filter((m) => {
      if (quickFilter === 'over50') return m.pctUsed >= 50;
      if (quickFilter === 'over75') return m.pctUsed >= 75;
      if (quickFilter === 'over100') return m.pctUsed >= 100;
      if (quickFilter === 'lasered') return m.isLasered;
      return true;
    });
  }, [spendData, quickFilter]);

  async function openMemberDrilldown(memberId: string) {
    setDrawerOpen(true);
    setDrilldownLoading(true);
    setDrilldown(null);
    try {
      const detail = await api.getMemberClaims(selectedGroupId, memberId);
      setDrilldown(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load member claims.');
      setDrawerOpen(false);
    } finally {
      setDrilldownLoading(false);
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Member Spend
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Track cumulative claims spend, laser deductibles, and excess liability per
              policy year.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Employer Group
              </label>
              <select
                value={selectedGroupId}
                onChange={(e) => {
                  const newId = e.target.value;
                  setSelectedGroupId(newId);
                  const grp = groups.find((g) => g.id === newId);
                  setSelectedPolicyId(grp?.policies[0]?.id);
                  setQuickFilter('all');
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.id} — {g.name} ({g.openAlertCount} open alerts)
                  </option>
                ))}
              </select>
            </div>

            {currentGroup && currentGroup.policies.length > 0 && (
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Policy Year
                </label>
                <select
                  value={selectedPolicyId ?? ''}
                  onChange={(e) => setSelectedPolicyId(Number(e.target.value))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                >
                  {currentGroup.policies.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.policyStart} → {p.policyEnd} (
                      {formatCurrency(p.specificDeductible)})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* KPI Cards */}
        {spendData && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Total Policy Spend"
              value={formatCurrency(spendData.summary.totalSpend)}
              subtext={`${spendData.summary.memberCount} covered members`}
              icon={<DollarSign className="h-5 w-5" />}
              tone="primary"
            />
            <KpiCard
              label="Total Excess"
              value={formatCurrency(spendData.summary.totalExcess)}
              subtext={
                spendData.policy
                  ? `Base deductible ${formatCurrency(spendData.policy.specificDeductible)}`
                  : ''
              }
              icon={<TrendingUp className="h-5 w-5" />}
              tone={Number(spendData.summary.totalExcess) > 0 ? 'danger' : 'default'}
            />
            <KpiCard
              label="Watch List (≥ 50%)"
              value={String(spendData.summary.membersOver50)}
              subtext="Members approaching deductible"
              icon={<Users className="h-5 w-5" />}
              tone={spendData.summary.membersOver50 > 0 ? 'warning' : 'default'}
            />
            <KpiCard
              label="Stop-Loss Hit (≥ 100%)"
              value={String(spendData.summary.membersOver100)}
              subtext="Eligible for insurer reimbursement"
              icon={<ShieldAlert className="h-5 w-5" />}
              tone={spendData.summary.membersOver100 > 0 ? 'danger' : 'default'}
            />
          </div>
        )}

        {/* Filters + Search + Sort Toolbar */}
        <Card className="p-3.5">
          <div className="flex flex-col justify-between gap-3 xl:flex-row xl:items-center">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All members' },
                  { id: 'over50', label: '≥ 50% used' },
                  { id: 'over75', label: '≥ 75% used' },
                  { id: 'over100', label: '≥ 100% excess' },
                  { id: 'lasered', label: 'Lasered' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setQuickFilter(f.id)}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                    quickFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1 sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search member ID or name..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-sm focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <select
                value={sort}
                onChange={(e) =>
                  setSort(e.target.value as 'pct_used' | 'spend' | 'excess' | 'member_id')
                }
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="pct_used">Sort: % Deductible Used</option>
                <option value="spend">Sort: Total Spend</option>
                <option value="excess">Sort: Excess Amount</option>
                <option value="member_id">Sort: Member ID</option>
              </select>
            </div>
          </div>
        </Card>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {/* Member Table */}
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Member</th>
                  <th className="px-4 py-3.5">Deductible</th>
                  <th className="px-4 py-3.5 text-right">Policy Spend</th>
                  <th className="px-4 py-3.5">Deductible Progress</th>
                  <th className="px-4 py-3.5 text-right">Excess</th>
                  <th className="px-4 py-3.5 text-right">Claims</th>
                  <th className="px-5 py-3.5 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  Array.from({ length: 6 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td className="px-5 py-4">
                        <div className="h-4 w-36 rounded bg-slate-200" />
                        <div className="mt-1.5 h-3 w-24 rounded bg-slate-100" />
                      </td>
                      <td className="px-4 py-4">
                        <div className="h-4 w-20 rounded bg-slate-200" />
                      </td>
                      <td className="px-4 py-4 text-right">
                        <div className="ml-auto h-4 w-20 rounded bg-slate-200" />
                      </td>
                      <td className="px-4 py-4">
                        <div className="h-2.5 w-32 rounded-full bg-slate-200" />
                      </td>
                      <td className="px-4 py-4 text-right">
                        <div className="ml-auto h-4 w-16 rounded bg-slate-200" />
                      </td>
                      <td className="px-4 py-4 text-right">
                        <div className="ml-auto h-4 w-8 rounded bg-slate-200" />
                      </td>
                      <td className="px-5 py-4" />
                    </tr>
                  ))
                ) : visibleMembers.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState
                        icon={<Users className="h-6 w-6" />}
                        title="No matching members"
                        description="Try clearing your search or switching the threshold filter."
                        action={
                          quickFilter !== 'all' || search ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setQuickFilter('all');
                                setSearch('');
                              }}
                            >
                              Clear filters
                            </Button>
                          ) : undefined
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  visibleMembers.map((m) => (
                    <tr
                      key={m.memberId}
                      onClick={() => openMemberDrilldown(m.memberId)}
                      className="cursor-pointer transition-colors hover:bg-blue-50/40"
                    >
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-slate-900">
                          {m.firstName} {m.lastName}
                        </div>
                        <div className="text-xs text-slate-500">
                          <span className="font-mono">{m.memberId}</span> ·{' '}
                          {m.relationship}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-medium text-slate-800">
                            {formatCurrency(m.deductible)}
                          </span>
                          {m.isLasered && (
                            <Badge tone="amber" className="px-2 py-0 text-[10px] uppercase">
                              Laser
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-slate-900">
                        {formatCurrency(m.spend)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          {/* Progress bar with 50% and 75% tick marks */}
                          <div className="relative h-2.5 w-32 overflow-hidden rounded-full bg-slate-100">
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
                            <div className="absolute inset-y-0 left-1/2 w-px bg-white/80" />
                            <div className="absolute inset-y-0 left-3/4 w-px bg-white/80" />
                          </div>
                          <span className="w-12 text-xs font-semibold text-slate-700">
                            {m.pctUsed.toFixed(1)}%
                          </span>
                          {m.highestAlertThreshold && (
                            <Badge
                              tone={
                                m.highestAlertThreshold >= 100
                                  ? 'red'
                                  : m.highestAlertThreshold >= 75
                                    ? 'orange'
                                    : 'amber'
                              }
                            >
                              {m.highestAlertThreshold}%
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono">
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
                      <td className="px-4 py-3.5 text-right text-slate-600">
                        {m.claimCount}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <span className="inline-flex items-center gap-0.5 text-xs font-medium text-blue-600">
                          Claims
                          <ChevronRight className="h-3.5 w-3.5" />
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {!loading && visibleMembers.length > 0 && (
            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/50 px-5 py-2.5 text-xs text-slate-500">
              <span>
                Showing <strong className="text-slate-700">{visibleMembers.length}</strong>{' '}
                of <strong className="text-slate-700">{spendData?.members.length ?? 0}</strong>{' '}
                members
              </span>
              <span>Click any row to inspect claims &amp; version history</span>
            </div>
          )}
        </Card>
      </div>

      {/* Member Claims Slide-Over Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setDrilldown(null);
        }}
        title={
          drilldown
            ? `${drilldown.member.firstName} ${drilldown.member.lastName}`
            : 'Member Claim History'
        }
        subtitle={
          drilldown
            ? `${drilldown.member.memberId} · Group ${drilldown.member.groupId} · ${drilldown.member.relationship} · DOB ${drilldown.member.dateOfBirth}`
            : 'Loading claim versions...'
        }
      >
        {drilldownLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500">
            <div className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600" />
            Loading claims and version history...
          </div>
        ) : drilldown && drilldown.claims.length === 0 ? (
          <EmptyState
            icon={<Layers className="h-6 w-6" />}
            title="No claims on record"
            description="No claim files containing this member have been uploaded yet."
          />
        ) : (
          <div className="space-y-4">
            {drilldown?.claims.map((claim) => (
              <div
                key={claim.claimId}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Layers className="h-3.5 w-3.5 text-slate-500" />
                    <span className="font-semibold text-slate-900">
                      Claim {claim.claimId}
                    </span>
                    <Badge tone="blue">v{claim.currentVersion}</Badge>
                    {claim.status === 'REVERSED' ? (
                      <Badge tone="slate">
                        <AlertTriangle className="h-3 w-3" /> REVERSED ($0.00)
                      </Badge>
                    ) : (
                      <Badge tone="emerald">
                        <CheckCircle2 className="h-3 w-3" /> PAID
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-500">{claim.policyLabel}</span>
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {formatCurrency(claim.effectiveAmount)}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 text-xs">
                  {claim.versions.map((v) => {
                    const isCurrent = v.version === claim.currentVersion;
                    return (
                      <div
                        key={v.version}
                        className={cn(
                          'flex flex-wrap items-center justify-between gap-2 px-4 py-2.5',
                          isCurrent ? 'bg-blue-50/30' : 'bg-white text-slate-500',
                        )}
                      >
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold',
                              isCurrent
                                ? 'bg-blue-100 text-blue-700'
                                : 'bg-slate-100 text-slate-500',
                            )}
                          >
                            v{v.version}
                          </span>
                          <span>DOS {v.serviceDate}</span>
                          <span>Paid {v.paidDate}</span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {v.uploadFilename}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 font-mono">
                          <span className="text-slate-500">{v.status}</span>
                          <span>
                            Raw {formatCurrency(v.paidAmount)} →{' '}
                            <strong className={isCurrent ? 'text-slate-900' : ''}>
                              {formatCurrency(v.effectiveAmount)}
                            </strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </Drawer>
    </AppShell>
  );
}
