'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Search,
  Layers,
  AlertTriangle,
  CheckCircle2,
  Users,
  ShieldAlert,
  ChevronRight,
  BarChart3,
  Calendar,
  Building2,
  Bell,
  Coins,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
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

const AVATAR_PALETTES = [
  'bg-[#EFE9FE] text-[#6D28D9]',
  'bg-[#E6F0FF] text-[#2563EB]',
  'bg-[#E3F9EE] text-[#15804A]',
  'bg-[#E8ECFF] text-[#4338CA]',
  'bg-[#FEEBEF] text-[#C81E3A]',
  'bg-[#FFF3E0] text-[#C2410C]',
  'bg-[#E6F7F7] text-[#0F766E]',
];

function getAvatarPalette(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTES[Math.abs(hash) % AVATAR_PALETTES.length];
}

function getInitials(firstName: string, lastName: string) {
  return `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase() || 'M';
}

export default function SpendDashboardPage() {
  const { user } = useAuth();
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
  const totalOpenAlerts = useMemo(
    () => groups.reduce((acc, g) => acc + g.openAlertCount, 0),
    [groups],
  );

  const filterCounts = useMemo(() => {
    const members = spendData?.members ?? [];
    return {
      all: members.length,
      over50: members.filter((m) => m.pctUsed >= 50).length,
      over75: members.filter((m) => m.pctUsed >= 75).length,
      over100: members.filter((m) => m.pctUsed >= 100).length,
      lasered: members.filter((m) => m.isLasered).length,
    };
  }, [spendData]);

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

  const userInitials = user
    ? user.name
        .split(' ')
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'U';

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Page Header */}
        <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EDE9FE] to-[#E2DAFD] text-[#5B2DE0] shadow-sm ring-1 ring-[#DDD5FC]">
              <BarChart3 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-[26px] font-bold leading-tight tracking-tight text-[#1A133A]">
                Member Spend
              </h1>
              <p className="mt-0.5 text-[13px] text-[#6A628A]">
                Track cumulative claims spend, deductibles, and stop-loss exposure per member.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Employer Group Selector */}
            <div className="flex flex-col">
              <label className="mb-1 flex items-center gap-1 pl-1 text-[10px] font-semibold uppercase tracking-wider text-[#6A628A]">
                <Building2 className="h-3 w-3 text-[#7E74A6]" />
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
                className="h-10 rounded-xl border border-[#DFDBF2] bg-white px-3.5 pr-8 text-[13px] font-semibold text-[#1A133A] shadow-sm transition focus:border-[#6B3BF0] focus:outline-none focus:ring-2 focus:ring-[#EDE9FE]"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.id} — {g.name}
                    {g.openAlertCount > 0 ? ` (${g.openAlertCount} open)` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Policy Year Selector */}
            {currentGroup && currentGroup.policies.length > 0 && (
              <div className="flex flex-col">
                <label className="mb-1 flex items-center gap-1 pl-1 text-[10px] font-semibold uppercase tracking-wider text-[#6A628A]">
                  <Calendar className="h-3 w-3 text-[#7E74A6]" />
                  Policy Year
                </label>
                <select
                  value={selectedPolicyId ?? ''}
                  onChange={(e) => setSelectedPolicyId(Number(e.target.value))}
                  className="h-10 rounded-xl border border-[#DFDBF2] bg-white px-3.5 pr-8 text-[13px] font-semibold text-[#1A133A] shadow-sm transition focus:border-[#6B3BF0] focus:outline-none focus:ring-2 focus:ring-[#EDE9FE]"
                >
                  {currentGroup.policies.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.policyStart} → {p.policyEnd}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Quick Notification & User Avatar */}
            <div className="hidden items-center gap-2 self-end pb-0.5 sm:flex">
              <Link
                href="/alerts"
                className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[#E4E0F5] bg-white text-[#4B4270] shadow-sm transition hover:bg-[#F7F5FF] hover:text-[#1A133A]"
                aria-label="View alerts"
              >
                <Bell className="h-[18px] w-[18px]" />
                {totalOpenAlerts > 0 && (
                  <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#E63956] ring-2 ring-white" />
                )}
              </Link>
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#DCD5FA] bg-gradient-to-br from-[#EDE9FE] to-[#E0E7FF] text-xs font-bold text-[#4C28D6] shadow-sm">
                {userInitials}
              </div>
            </div>
          </div>
        </div>

        {/* KPI Cards */}
        {spendData && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Total Policy Spend"
              value={formatCurrency(spendData.summary.totalSpend)}
              subtext={`${spendData.summary.memberCount} covered members`}
              icon={<Coins className="h-5 w-5" />}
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
              icon={<AlertTriangle className="h-5 w-5" />}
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
              tone={spendData.summary.membersOver100 > 0 ? 'violet' : 'default'}
            />
          </div>
        )}

        {/* Filters + Search + Sort Toolbar */}
        <Card className="p-3.5">
          <div className="flex flex-col justify-between gap-3 xl:flex-row xl:items-center">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: `All Members (${filterCounts.all})` },
                  { id: 'over50', label: `≥ 50% Used (${filterCounts.over50})` },
                  { id: 'over75', label: `≥ 75% Used (${filterCounts.over75})` },
                  { id: 'over100', label: `≥ 100% Excess (${filterCounts.over100})` },
                  { id: 'lasered', label: `Lasered (${filterCounts.lasered})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setQuickFilter(f.id)}
                  className={cn(
                    'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all',
                    quickFilter === f.id
                      ? 'bg-gradient-to-r from-[#4C28D6] to-[#6B3BF0] text-white shadow-sm'
                      : 'border border-[#E5E2F5] bg-[#F7F6FC] text-[#4C456B] hover:border-[#D4CEF0] hover:bg-[#EFECFA]',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="relative flex-1 sm:w-72">
                <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[#8E84B5]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by member ID, name, or relationship..."
                  className="w-full rounded-full border border-[#E2DFF5] bg-[#FAF9FE] py-2 pl-10 pr-4 text-xs font-medium text-[#1A133A] placeholder-[#948BB8] transition focus:border-[#6B3BF0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EDE9FE]"
                />
              </div>

              <select
                value={sort}
                onChange={(e) =>
                  setSort(e.target.value as 'pct_used' | 'spend' | 'excess' | 'member_id')
                }
                className="rounded-full border border-[#E2DFF5] bg-white px-4 py-2 text-xs font-semibold text-[#3C3460] shadow-sm transition focus:border-[#6B3BF0] focus:outline-none focus:ring-2 focus:ring-[#EDE9FE]"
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
          <div className="rounded-2xl border border-[#F8D0D8] bg-[#FFF4F6] px-4 py-3 text-sm font-medium text-[#BE123C]">
            {error}
          </div>
        )}

        {/* Member Table */}
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EAE7F7] bg-[#F8F7FC] text-[11px] font-semibold uppercase tracking-wider text-[#625B80]">
                <tr>
                  <th className="px-5 py-3.5">Member</th>
                  <th className="px-4 py-3.5">Deductible</th>
                  <th className="px-4 py-3.5 text-right">Policy Spend</th>
                  <th className="px-4 py-3.5">Deductible Progress</th>
                  <th className="px-4 py-3.5 text-right">Excess</th>
                  <th className="px-4 py-3.5 text-center">Claims</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EFF9]">
                {loading ? (
                  Array.from({ length: 6 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-full bg-[#ECEAF5]" />
                          <div>
                            <div className="h-4 w-32 rounded bg-[#ECEAF5]" />
                            <div className="mt-1.5 h-3 w-24 rounded bg-[#F3F1FA]" />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="h-4 w-20 rounded bg-[#ECEAF5]" />
                      </td>
                      <td className="px-4 py-4 text-right">
                        <div className="ml-auto h-4 w-20 rounded bg-[#ECEAF5]" />
                      </td>
                      <td className="px-4 py-4">
                        <div className="h-2.5 w-36 rounded-full bg-[#ECEAF5]" />
                      </td>
                      <td className="px-4 py-4 text-right">
                        <div className="ml-auto h-4 w-16 rounded bg-[#ECEAF5]" />
                      </td>
                      <td className="px-4 py-4 text-center">
                        <div className="mx-auto h-4 w-6 rounded bg-[#ECEAF5]" />
                      </td>
                      <td className="px-4 py-4">
                        <div className="h-6 w-24 rounded-full bg-[#ECEAF5]" />
                      </td>
                      <td className="px-4 py-4" />
                    </tr>
                  ))
                ) : visibleMembers.length === 0 ? (
                  <tr>
                    <td colSpan={8}>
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
                  visibleMembers.map((m) => {
                    const isHit = m.pctUsed >= 100;
                    const isHigh = m.pctUsed >= 75 && m.pctUsed < 100;
                    const isWatch = m.pctUsed >= 50 && m.pctUsed < 100;

                    return (
                      <tr
                        key={m.memberId}
                        onClick={() => openMemberDrilldown(m.memberId)}
                        className="group cursor-pointer transition-colors hover:bg-[#F7F5FF]"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div
                              className={cn(
                                'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                                getAvatarPalette(m.memberId),
                              )}
                            >
                              {getInitials(m.firstName, m.lastName)}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-semibold text-[#1A133A]">
                                {m.firstName} {m.lastName}
                              </div>
                              <div className="text-[11px] text-[#766E96]">
                                <span className="font-mono">{m.memberId}</span> •{' '}
                                {m.relationship}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] font-medium tabular-nums text-[#352E56]">
                              {formatCurrency(m.deductible)}
                            </span>
                            {m.isLasered && (
                              <Badge tone="amber" className="px-2 py-0 text-[10px] uppercase">
                                Laser
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right text-[13px] font-bold tabular-nums text-[#1A133A]">
                          {formatCurrency(m.spend)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="relative h-2.5 w-36 overflow-hidden rounded-full bg-[#ECEAF6]">
                              <div
                                className={cn(
                                  'h-full rounded-full transition-all duration-300',
                                  isHit
                                    ? 'bg-gradient-to-r from-[#DC2646] to-[#F43F5E]'
                                    : isHigh
                                      ? 'bg-gradient-to-r from-[#EA580C] to-[#FB923C]'
                                      : isWatch
                                        ? 'bg-gradient-to-r from-[#F59E0B] to-[#FBBF24]'
                                        : 'bg-gradient-to-r from-[#2563EB] to-[#4F8DF7]',
                                )}
                                style={{ width: `${Math.min(100, m.pctUsed)}%` }}
                              />
                            </div>
                            {isHit ? (
                              <span className="rounded-full bg-[#FEEBEF] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#BE123C]">
                                {m.pctUsed.toFixed(1)}%
                              </span>
                            ) : (
                              <span className="w-12 text-xs font-semibold tabular-nums text-[#514973]">
                                {m.pctUsed.toFixed(1)}%
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right text-[13px] tabular-nums">
                          <span
                            className={cn(
                              Number(m.excess) > 0
                                ? 'font-bold text-[#C81E3A]'
                                : 'font-medium text-[#8E86AD]',
                            )}
                          >
                            {formatCurrency(m.excess)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-center text-[13px] font-semibold tabular-nums text-[#352E56]">
                          {m.claimCount}
                        </td>
                        <td className="px-4 py-3.5">
                          {isHit ? (
                            <Badge tone="red">
                              <ShieldAlert className="h-3 w-3" />
                              Stop-Loss Hit
                            </Badge>
                          ) : isWatch ? (
                            <Badge tone="amber">
                              <AlertTriangle className="h-3 w-3" />
                              Watch List
                            </Badge>
                          ) : (
                            <Badge tone="emerald">
                              <CheckCircle2 className="h-3 w-3" />
                              On Track
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#8A80B2] transition-colors group-hover:bg-[#EAE5FC] group-hover:text-[#5B2DE0]">
                            <ChevronRight className="h-4 w-4" />
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {!loading && visibleMembers.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECF9] bg-[#FAF9FE] px-5 py-3 text-xs text-[#6B638C]">
              <span>
                Showing <strong className="text-[#1A133A]">{visibleMembers.length}</strong>{' '}
                of <strong className="text-[#1A133A]">{spendData?.members.length ?? 0}</strong>{' '}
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
          <div className="flex items-center justify-center py-16 text-sm text-[#6B638C]">
            <div className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-[#D4CEF0] border-t-[#5B2DE0]" />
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
                className="overflow-hidden rounded-2xl border border-[#E6E3F6] bg-white shadow-soft"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECF9] bg-[#F8F7FC] px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Layers className="h-3.5 w-3.5 text-[#6B3BF0]" />
                    <span className="font-bold text-[#1A133A]">
                      Claim {claim.claimId}
                    </span>
                    <Badge tone="indigo">v{claim.currentVersion}</Badge>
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
                    <span className="text-[#6B638C]">{claim.policyLabel}</span>
                    <span className="font-mono text-sm font-bold text-[#1A133A]">
                      {formatCurrency(claim.effectiveAmount)}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-[#F1EFF9] text-xs">
                  {claim.versions.map((v) => {
                    const isCurrent = v.version === claim.currentVersion;
                    return (
                      <div
                        key={v.version}
                        className={cn(
                          'flex flex-wrap items-center justify-between gap-2 px-4 py-2.5',
                          isCurrent ? 'bg-[#F6F3FF]' : 'bg-white text-[#6B638C]',
                        )}
                      >
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span
                            className={cn(
                              'rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold',
                              isCurrent
                                ? 'bg-[#EAE3FE] text-[#5B2DE0]'
                                : 'bg-[#F2F0FA] text-[#6B638C]',
                            )}
                          >
                            v{v.version}
                          </span>
                          <span>DOS {v.serviceDate}</span>
                          <span>Paid {v.paidDate}</span>
                          <span className="font-mono text-[11px] text-[#9289B5]">
                            {v.uploadFilename}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 font-mono">
                          <span className="text-[#7A729B]">{v.status}</span>
                          <span>
                            Raw {formatCurrency(v.paidAmount)} →{' '}
                            <strong className={isCurrent ? 'text-[#1A133A]' : ''}>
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
