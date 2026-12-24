'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  FileText,
  Search,
  Layers,
  CheckCircle2,
  AlertTriangle,
  Coins,
  RotateCcw,
  GitBranch,
  ChevronRight,
  Building2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { Badge } from '@/components/ui/Badge';
import { Card, KpiCard } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Drawer } from '@/components/ui/Overlay';
import {
  api,
  ClaimsExplorerResponse,
  GroupSummary,
  MemberDrilldownResponse,
} from '@/lib/api';
import { cn, formatCurrency } from '@/lib/utils';

type StatusFilter = 'all' | 'PAID' | 'REVERSED' | 'adjusted';

export default function ClaimsExplorerPage() {
  const { user } = useAuth();
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<ClaimsExplorerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Slide-over drawer for inspecting full claim version history
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drilldown, setDrilldown] = useState<MemberDrilldownResponse | null>(null);
  const [drilldownLoading, setDrilldownLoading] = useState(false);

  useEffect(() => {
    if (user?.role !== 'analyst') return;
    api
      .getGroups()
      .then((res) => setGroups(res.groups))
      .catch(() => {});
  }, [user]);

  const loadClaims = useCallback(async () => {
    if (user?.role !== 'analyst') return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getClaims({
        groupId: selectedGroupId || undefined,
        status:
          statusFilter === 'PAID' || statusFilter === 'REVERSED'
            ? statusFilter
            : undefined,
        adjustedOnly: statusFilter === 'adjusted',
        search: search.trim() || undefined,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load claims.');
    } finally {
      setLoading(false);
    }
  }, [user, selectedGroupId, statusFilter, search]);

  useEffect(() => {
    loadClaims();
  }, [loadClaims]);

  async function openMemberHistory(groupId: string, memberId: string) {
    setDrawerOpen(true);
    setDrilldownLoading(true);
    setDrilldown(null);
    try {
      const detail = await api.getMemberClaims(groupId, memberId);
      setDrilldown(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load claim history.');
      setDrawerOpen(false);
    } finally {
      setDrilldownLoading(false);
    }
  }

  if (user?.role !== 'analyst') {
    return (
      <AppShell>
        <div className="rounded-2xl border border-[#F8E5B8] bg-[#FFFBF2] p-6 text-sm text-[#B45309]">
          Only stop-loss analysts can access the cross-group Claims Explorer.
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EDE9FE] to-[#E2DAFD] text-[#5B2DE0] shadow-sm ring-1 ring-[#DDD5FC]">
              <FileText className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-[26px] font-bold leading-tight tracking-tight text-[#1A133A]">
                Claims Explorer
              </h1>
              <p className="mt-0.5 text-[13px] text-[#6A628A]">
                Audit current claims, reversals, diagnosis codes, and versioned adjustments across groups.
              </p>
            </div>
          </div>

          <div className="flex flex-col">
            <label className="mb-1 flex items-center gap-1 pl-1 text-[10px] font-semibold uppercase tracking-wider text-[#6A628A]">
              <Building2 className="h-3 w-3 text-[#7E74A6]" />
              Employer Group
            </label>
            <select
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
              className="h-10 rounded-xl border border-[#DFDBF2] bg-white px-3.5 pr-8 text-[13px] font-semibold text-[#1A133A] shadow-sm focus:border-[#6B3BF0] focus:outline-none focus:ring-2 focus:ring-[#EDE9FE]"
            >
              <option value="">All Groups</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.id} — {g.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* KPI Cards */}
        {data && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Effective Paid Spend"
              value={formatCurrency(data.summary.totalEffectiveSpend)}
              subtext={`${data.summary.paidCount} active paid claims`}
              icon={<Coins className="h-5 w-5" />}
              tone="primary"
            />
            <KpiCard
              label="Total Matching Claims"
              value={String(data.summary.totalCount)}
              subtext={data.summary.totalCount > 250 ? 'Showing top 250 rows' : 'All rows shown'}
              icon={<Layers className="h-5 w-5" />}
              tone="default"
            />
            <KpiCard
              label="Adjusted (v2+)"
              value={String(data.summary.adjustedCount)}
              subtext="Claims updated by newer extract"
              icon={<GitBranch className="h-5 w-5" />}
              tone="violet"
            />
            <KpiCard
              label="Reversed Claims"
              value={String(data.summary.reversedCount)}
              subtext="Zeroed out ($0.00 effective)"
              icon={<RotateCcw className="h-5 w-5" />}
              tone={data.summary.reversedCount > 0 ? 'danger' : 'default'}
            />
          </div>
        )}

        {/* Toolbar */}
        <Card className="p-3.5">
          <div className="flex flex-col justify-between gap-3 xl:flex-row xl:items-center">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: 'All Claims' },
                  { id: 'PAID', label: 'Paid' },
                  { id: 'REVERSED', label: 'Reversed' },
                  { id: 'adjusted', label: 'Adjusted (v2+)' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setStatusFilter(f.id)}
                  className={cn(
                    'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all',
                    statusFilter === f.id
                      ? 'bg-gradient-to-r from-[#4C28D6] to-[#6B3BF0] text-white shadow-sm'
                      : 'border border-[#E5E2F5] bg-[#F7F6FC] text-[#4C456B] hover:border-[#D4CEF0] hover:bg-[#EFECFA]',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative sm:w-80">
              <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[#8E84B5]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search claim ID, member, or diagnosis code..."
                className="w-full rounded-full border border-[#E2DFF5] bg-[#FAF9FE] py-2 pl-10 pr-4 text-xs font-medium text-[#1A133A] placeholder-[#948BB8] transition focus:border-[#6B3BF0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EDE9FE]"
              />
            </div>
          </div>
        </Card>

        {error && (
          <div className="rounded-2xl border border-[#F8D0D8] bg-[#FFF4F6] px-4 py-3 text-sm font-medium text-[#BE123C]">
            {error}
          </div>
        )}

        {/* Claims Table */}
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EAE7F7] bg-[#F8F7FC] text-[11px] font-semibold uppercase tracking-wider text-[#625B80]">
                <tr>
                  <th className="px-5 py-3.5">Claim</th>
                  <th className="px-4 py-3.5">Member</th>
                  <th className="px-4 py-3.5">Group</th>
                  <th className="px-4 py-3.5">Dates</th>
                  <th className="px-4 py-3.5">Diagnosis</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Effective Amount</th>
                  <th className="px-4 py-3.5 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EFF9]">
                {loading ? (
                  Array.from({ length: 6 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td className="px-5 py-4"><div className="h-4 w-28 rounded bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4"><div className="h-4 w-32 rounded bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4"><div className="h-4 w-16 rounded bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4"><div className="h-4 w-24 rounded bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4"><div className="h-4 w-16 rounded bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4"><div className="h-6 w-20 rounded-full bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4 text-right"><div className="ml-auto h-4 w-20 rounded bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4" />
                    </tr>
                  ))
                ) : !data || data.claims.length === 0 ? (
                  <tr>
                    <td colSpan={8}>
                      <EmptyState
                        icon={<FileText className="h-6 w-6" />}
                        title="No matching claims"
                        description="Try adjusting the status filter, group selection, or search query."
                      />
                    </td>
                  </tr>
                ) : (
                  data.claims.map((c) => (
                    <tr
                      key={`${c.groupId}::${c.claimId}`}
                      onClick={() => openMemberHistory(c.groupId, c.memberId)}
                      className="group cursor-pointer transition-colors hover:bg-[#F7F5FF]"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[13px] font-semibold text-[#1A133A]">
                            {c.claimId}
                          </span>
                          <Badge tone={c.version > 1 ? 'violet' : 'slate'} className="px-1.5 py-0 text-[10px]">
                            v{c.version}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="text-[13px] font-semibold text-[#1A133A]">
                          {c.memberName}
                        </div>
                        <div className="text-[11px] text-[#766E96]">
                          <span className="font-mono">{c.memberId}</span> • {c.relationship}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone="indigo">{c.groupId}</Badge>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#514973]">
                        <div>Paid {c.paidDate}</div>
                        <div className="text-[11px] text-[#8E86AD]">DOS {c.serviceDate}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        {c.diagnosisCode ? (
                          <span className="rounded-md bg-[#F2F0FA] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#4C456B]">
                            {c.diagnosisCode}
                          </span>
                        ) : (
                          <span className="text-xs text-[#9C94BD]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        {c.status === 'REVERSED' ? (
                          <Badge tone="red">
                            <AlertTriangle className="h-3 w-3" />
                            Reversed
                          </Badge>
                        ) : (
                          <Badge tone="emerald">
                            <CheckCircle2 className="h-3 w-3" />
                            Paid
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right text-[13px] font-bold tabular-nums">
                        <span className={c.status === 'REVERSED' ? 'text-[#8E86AD]' : 'text-[#1A133A]'}>
                          {formatCurrency(c.effectiveAmount)}
                        </span>
                        {c.status === 'REVERSED' && (
                          <div className="text-[11px] font-normal text-[#9C94BD]">
                            Raw {formatCurrency(c.paidAmount)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#8A80B2] transition-colors group-hover:bg-[#EAE5FC] group-hover:text-[#5B2DE0]">
                          <ChevronRight className="h-4 w-4" />
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {data && data.summary.totalCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECF9] bg-[#FAF9FE] px-5 py-3 text-xs text-[#6B638C]">
              <span>
                Showing <strong className="text-[#1A133A]">{data.claims.length}</strong> of{' '}
                <strong className="text-[#1A133A]">{data.summary.totalCount}</strong> claims
              </span>
              <span>Click any claim row to inspect the member&apos;s version history</span>
            </div>
          )}
        </Card>
      </div>

      {/* Member Claims History Drawer */}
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
            ? `${drilldown.member.memberId} · Group ${drilldown.member.groupId} · ${drilldown.member.relationship}`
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
                    <span className="font-bold text-[#1A133A]">Claim {claim.claimId}</span>
                    <Badge tone="indigo">v{claim.currentVersion}</Badge>
                    {claim.status === 'REVERSED' ? (
                      <Badge tone="slate">REVERSED ($0.00)</Badge>
                    ) : (
                      <Badge tone="emerald">PAID</Badge>
                    )}
                  </div>
                  <span className="font-mono text-sm font-bold text-[#1A133A]">
                    {formatCurrency(claim.effectiveAmount)}
                  </span>
                </div>
                <div className="divide-y divide-[#F1EFF9] text-xs">
                  {claim.versions.map((v) => (
                    <div
                      key={v.version}
                      className={cn(
                        'flex flex-wrap items-center justify-between gap-2 px-4 py-2.5',
                        v.version === claim.currentVersion ? 'bg-[#F6F3FF]' : 'bg-white text-[#6B638C]',
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="rounded-md bg-[#EAE3FE] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#5B2DE0]">
                          v{v.version}
                        </span>
                        <span>DOS {v.serviceDate}</span>
                        <span>Paid {v.paidDate}</span>
                        <span className="font-mono text-[11px] text-[#9289B5]">
                          {v.uploadFilename}
                        </span>
                      </div>
                      <span className="font-mono font-semibold text-[#1A133A]">
                        {formatCurrency(v.effectiveAmount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Drawer>
    </AppShell>
  );
}
