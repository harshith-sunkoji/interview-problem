'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  Users,
  Search,
  Building2,
  UserCheck,
  HeartHandshake,
  Zap,
  ChevronRight,
  Layers,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { Badge } from '@/components/ui/Badge';
import { Card, KpiCard } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Drawer } from '@/components/ui/Overlay';
import {
  api,
  GroupSummary,
  MemberDrilldownResponse,
  MembersDirectoryResponse,
} from '@/lib/api';
import { cn, formatCurrency } from '@/lib/utils';

type MemberFilter = 'all' | 'Employee' | 'Spouse' | 'Child' | 'lasered';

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

export default function MembersDirectoryPage() {
  const { user } = useAuth();
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [filter, setFilter] = useState<MemberFilter>('all');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<MembersDirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Slide-over drawer for inspecting member claims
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

  const loadMembers = useCallback(async () => {
    if (user?.role !== 'analyst') return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getMembers({
        groupId: selectedGroupId || undefined,
        relationship:
          filter === 'Employee' || filter === 'Spouse' || filter === 'Child'
            ? filter
            : undefined,
        laseredOnly: filter === 'lasered',
        search: search.trim() || undefined,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load members.');
    } finally {
      setLoading(false);
    }
  }, [user, selectedGroupId, filter, search]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  async function openMemberClaims(groupId: string, memberId: string) {
    setDrawerOpen(true);
    setDrilldownLoading(true);
    setDrilldown(null);
    try {
      const detail = await api.getMemberClaims(groupId, memberId);
      setDrilldown(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load member claims.');
      setDrawerOpen(false);
    } finally {
      setDrilldownLoading(false);
    }
  }

  if (user?.role !== 'analyst') {
    return (
      <AppShell>
        <div className="rounded-2xl border border-[#F8E5B8] bg-[#FFFBF2] p-6 text-sm text-[#B45309]">
          Only stop-loss analysts can view the cross-group Members directory.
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
              <Users className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-[26px] font-bold leading-tight tracking-tight text-[#1A133A]">
                Members
              </h1>
              <p className="mt-0.5 text-[13px] text-[#6A628A]">
                Browse covered employees and dependents, laser status, and cumulative claims across groups.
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
              label="Total Covered Members"
              value={String(data.summary.totalMembers)}
              subtext={selectedGroupId ? `In group ${selectedGroupId}` : 'Across all employer groups'}
              icon={<Users className="h-5 w-5" />}
              tone="primary"
            />
            <KpiCard
              label="Employees"
              value={String(data.summary.employeeCount)}
              subtext="Primary subscribers"
              icon={<UserCheck className="h-5 w-5" />}
              tone="violet"
            />
            <KpiCard
              label="Dependents"
              value={String(data.summary.dependentCount)}
              subtext="Spouses & children"
              icon={<HeartHandshake className="h-5 w-5" />}
              tone="default"
            />
            <KpiCard
              label="Lasered Members"
              value={String(data.summary.laseredCount)}
              subtext="Custom specific deductible"
              icon={<Zap className="h-5 w-5" />}
              tone={data.summary.laseredCount > 0 ? 'warning' : 'default'}
            />
          </div>
        )}

        {/* Toolbar */}
        <Card className="p-3.5">
          <div className="flex flex-col justify-between gap-3 xl:flex-row xl:items-center">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: 'All Members' },
                  { id: 'Employee', label: 'Employees' },
                  { id: 'Spouse', label: 'Spouses' },
                  { id: 'Child', label: 'Children' },
                  { id: 'lasered', label: 'Lasered' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all',
                    filter === f.id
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
                placeholder="Search member ID, name, or relationship..."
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

        {/* Members Table */}
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EAE7F7] bg-[#F8F7FC] text-[11px] font-semibold uppercase tracking-wider text-[#625B80]">
                <tr>
                  <th className="px-5 py-3.5">Member</th>
                  <th className="px-4 py-3.5">Group</th>
                  <th className="px-4 py-3.5">Relationship</th>
                  <th className="px-4 py-3.5">Date of Birth</th>
                  <th className="px-4 py-3.5 text-center">Laser</th>
                  <th className="px-4 py-3.5 text-center">Claims</th>
                  <th className="px-4 py-3.5 text-right">Paid Spend</th>
                  <th className="px-4 py-3.5 text-center">Alerts</th>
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
                            <div className="mt-1.5 h-3 w-20 rounded bg-[#F3F1FA]" />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4"><div className="h-5 w-12 rounded-full bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4"><div className="h-5 w-20 rounded-full bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4"><div className="h-4 w-20 rounded bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4"><div className="mx-auto h-5 w-14 rounded-full bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4"><div className="mx-auto h-4 w-6 rounded bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4 text-right"><div className="ml-auto h-4 w-20 rounded bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4"><div className="mx-auto h-5 w-10 rounded-full bg-[#ECEAF5]" /></td>
                      <td className="px-4 py-4" />
                    </tr>
                  ))
                ) : !data || data.members.length === 0 ? (
                  <tr>
                    <td colSpan={9}>
                      <EmptyState
                        icon={<Users className="h-6 w-6" />}
                        title="No matching members"
                        description="Try adjusting the relationship filter, group selection, or search query."
                      />
                    </td>
                  </tr>
                ) : (
                  data.members.map((m) => (
                    <tr
                      key={`${m.groupId}::${m.memberId}`}
                      onClick={() => openMemberClaims(m.groupId, m.memberId)}
                      className="group cursor-pointer transition-colors hover:bg-[#F7F5FF]"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className={cn(
                              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                              getAvatarPalette(`${m.groupId}-${m.memberId}`),
                            )}
                          >
                            {getInitials(m.firstName, m.lastName)}
                          </div>
                          <div>
                            <div className="text-[13px] font-semibold text-[#1A133A]">
                              {m.firstName} {m.lastName}
                            </div>
                            <div className="font-mono text-[11px] text-[#766E96]">
                              {m.memberId}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone="indigo">{m.groupId}</Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge
                          tone={
                            m.relationship.toLowerCase() === 'employee'
                              ? 'blue'
                              : m.relationship.toLowerCase() === 'spouse'
                                ? 'violet'
                                : 'slate'
                          }
                        >
                          {m.relationship}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-[#514973]">
                        {m.dateOfBirth}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        {m.isLasered ? (
                          <Badge tone="amber" className="tabular-nums">
                            {m.laserDeductible ? formatCurrency(m.laserDeductible) : 'Laser'}
                          </Badge>
                        ) : (
                          <span className="text-xs text-[#9C94BD]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-center text-[13px] font-semibold tabular-nums text-[#352E56]">
                        {m.claimCount}
                      </td>
                      <td className="px-4 py-3.5 text-right text-[13px] font-bold tabular-nums text-[#1A133A]">
                        {formatCurrency(m.totalPaidSpend)}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        {m.openAlertCount > 0 ? (
                          <Badge tone="red">{m.openAlertCount} open</Badge>
                        ) : (
                          <Badge tone="emerald">Clear</Badge>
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
          {data && data.members.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECF9] bg-[#FAF9FE] px-5 py-3 text-xs text-[#6B638C]">
              <span>
                Showing <strong className="text-[#1A133A]">{data.members.length}</strong> of{' '}
                <strong className="text-[#1A133A]">{data.summary.totalMembers}</strong> members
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
                    <span className="font-bold text-[#1A133A]">Claim {claim.claimId}</span>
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
