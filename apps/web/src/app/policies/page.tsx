'use client';

import { useEffect, useState, FormEvent } from 'react';
import {
  Shield,
  Plus,
  Trash2,
  Building2,
  Users,
  AlertTriangle,
  Zap,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, KpiCard } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Overlay';
import { api, LaserItem, PolicyAdminItem } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';

export default function PoliciesAndLasersPage() {
  const { user } = useAuth();
  const [policies, setPolicies] = useState<PolicyAdminItem[]>([]);
  const [lasers, setLasers] = useState<LaserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add Laser Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [groupId, setGroupId] = useState('');
  const [policyStart, setPolicyStart] = useState('');
  const [memberId, setMemberId] = useState('');
  const [deductible, setDeductible] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPoliciesAndLasers();
      setPolicies(res.policies);
      setLasers(res.lasers);
      if (!groupId && res.policies.length > 0) {
        setGroupId(res.policies[0].groupId);
        setPolicyStart(res.policies[0].policyStart);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load policies and lasers.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user?.role === 'analyst') {
      loadData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const groupOptions = Array.from(
    new Map(policies.map((p) => [p.groupId, p.groupName])).entries(),
  );
  const matchingPolicies = policies.filter((p) => p.groupId === groupId);

  async function handleSaveLaser(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const numDed = Number(deductible);
    if (!Number.isFinite(numDed) || numDed <= 0) {
      setFormError('Enter a valid positive deductible amount.');
      return;
    }

    setSubmitting(true);
    try {
      await api.upsertLaser({
        groupId,
        memberId: memberId.trim(),
        policyStart,
        specificDeductible: numDed,
      });
      setModalOpen(false);
      setMemberId('');
      setDeductible('');
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save laser.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteLaser(laserId: number) {
    setError(null);
    try {
      await api.deleteLaser(laserId);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete laser.');
    }
  }

  if (user?.role !== 'analyst') {
    return (
      <AppShell>
        <div className="rounded-2xl border border-[#F8E5B8] bg-[#FFFBF2] p-6 text-sm text-[#B45309]">
          Only stop-loss analysts can manage policies and laser overrides.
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
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-[26px] font-bold leading-tight tracking-tight text-[#1A133A]">
                Policies &amp; Lasers
              </h1>
              <p className="mt-0.5 text-[13px] text-[#6A628A]">
                Review employer group stop-loss policy years and manage member-level laser deductibles.
              </p>
            </div>
          </div>

          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Laser Override
          </Button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Active Policies"
            value={String(policies.length)}
            subtext={`${groupOptions.length} employer groups`}
            icon={<Building2 className="h-5 w-5" />}
            tone="primary"
          />
          <KpiCard
            label="Laser Overrides"
            value={String(lasers.length)}
            subtext="Members with custom deductibles"
            icon={<Zap className="h-5 w-5" />}
            tone={lasers.length > 0 ? 'warning' : 'default'}
          />
          <KpiCard
            label="Covered Members"
            value={String(
              groupOptions.reduce((sum, [gId]) => {
                const p = policies.find((item) => item.groupId === gId);
                return sum + (p?.memberCount ?? 0);
              }, 0),
            )}
            subtext="Across all employer groups"
            icon={<Users className="h-5 w-5" />}
            tone="violet"
          />
          <KpiCard
            label="Total Policy Alerts"
            value={String(policies.reduce((sum, p) => sum + p.alertCount, 0))}
            subtext="Historical & open threshold alerts"
            icon={<AlertTriangle className="h-5 w-5" />}
            tone="danger"
          />
        </div>

        {error && (
          <div className="rounded-2xl border border-[#F8D0D8] bg-[#FFF4F6] px-4 py-3 text-sm font-medium text-[#BE123C]">
            {error}
          </div>
        )}

        {/* Policies Table */}
        <Card className="overflow-hidden">
          <div className="border-b border-[#EAE7F7] px-5 py-4">
            <h2 className="text-sm font-bold text-[#1A133A]">Group Stop-Loss Policies</h2>
            <p className="text-xs text-[#6B638C]">
              Base specific deductibles applied per policy year unless overridden by a laser.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EAE7F7] bg-[#F8F7FC] text-[11px] font-semibold uppercase tracking-wider text-[#625B80]">
                <tr>
                  <th className="px-5 py-3.5">Group</th>
                  <th className="px-4 py-3.5">Policy Year</th>
                  <th className="px-4 py-3.5 text-right">Base Deductible</th>
                  <th className="px-4 py-3.5 text-center">Members</th>
                  <th className="px-4 py-3.5 text-center">Claims</th>
                  <th className="px-4 py-3.5 text-center">Lasers</th>
                  <th className="px-5 py-3.5 text-center">Alerts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EFF9]">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-8 text-center text-xs text-[#6B638C]">
                      Loading policies...
                    </td>
                  </tr>
                ) : policies.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState
                        icon={<Shield className="h-6 w-6" />}
                        title="No policies configured"
                        description="Seed or import employer group policies to see them here."
                      />
                    </td>
                  </tr>
                ) : (
                  policies.map((p) => (
                    <tr key={p.id} className="transition-colors hover:bg-[#F7F5FF]">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <Badge tone="indigo">{p.groupId}</Badge>
                          <span className="text-[13px] font-semibold text-[#1A133A]">
                            {p.groupName}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-[#4C456B]">
                        {p.policyStart} → {p.policyEnd}
                      </td>
                      <td className="px-4 py-3.5 text-right text-[13px] font-bold tabular-nums text-[#1A133A]">
                        {formatCurrency(p.specificDeductible)}
                      </td>
                      <td className="px-4 py-3.5 text-center text-[13px] tabular-nums text-[#352E56]">
                        {p.memberCount}
                      </td>
                      <td className="px-4 py-3.5 text-center text-[13px] tabular-nums text-[#352E56]">
                        {p.claimCount}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <Badge tone={p.laserCount > 0 ? 'amber' : 'slate'}>
                          {p.laserCount}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        <Badge tone={p.alertCount > 0 ? 'red' : 'emerald'}>
                          {p.alertCount}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Lasers Table */}
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#EAE7F7] px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-[#1A133A]">Member Laser Overrides</h2>
              <p className="text-xs text-[#6B638C]">
                Higher individual deductibles assigned to specific members for a policy year.
              </p>
            </div>
            <Badge tone="amber">{lasers.length} active</Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EAE7F7] bg-[#F8F7FC] text-[11px] font-semibold uppercase tracking-wider text-[#625B80]">
                <tr>
                  <th className="px-5 py-3.5">Member</th>
                  <th className="px-4 py-3.5">Group</th>
                  <th className="px-4 py-3.5">Policy Start</th>
                  <th className="px-4 py-3.5 text-right">Base Deductible</th>
                  <th className="px-4 py-3.5 text-right">Laser Deductible</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EFF9]">
                {!loading && lasers.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <EmptyState
                        icon={<Zap className="h-6 w-6" />}
                        title="No laser overrides"
                        description="All members are currently evaluated against their group's base specific deductible."
                        action={
                          <Button variant="secondary" size="sm" onClick={() => setModalOpen(true)}>
                            <Plus className="h-3.5 w-3.5" />
                            Add Laser
                          </Button>
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  lasers.map((l) => (
                    <tr key={l.id} className="transition-colors hover:bg-[#F7F5FF]">
                      <td className="px-5 py-3.5">
                        <div className="text-[13px] font-semibold text-[#1A133A]">
                          {l.memberName}
                        </div>
                        <div className="text-[11px] text-[#766E96]">
                          <span className="font-mono">{l.memberId}</span> • {l.relationship}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone="indigo">{l.groupId}</Badge>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-[#4C456B]">
                        {l.policyStart}
                      </td>
                      <td className="px-4 py-3.5 text-right text-[13px] tabular-nums text-[#766E96]">
                        {l.baseDeductible ? formatCurrency(l.baseDeductible) : '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Badge tone="amber" className="text-xs font-bold tabular-nums">
                          {formatCurrency(l.specificDeductible)}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          onClick={() => handleDeleteLaser(l.id)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-[#BE123C] transition hover:bg-[#FEEBEF]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* Add Laser Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add / Update Laser Override"
        subtitle="Set a custom specific deductible for a member in a policy year."
      >
        <form onSubmit={handleSaveLaser} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3C3460]">
              Employer Group
            </label>
            <select
              value={groupId}
              onChange={(e) => {
                const nextGroup = e.target.value;
                setGroupId(nextGroup);
                const firstPolicy = policies.find((p) => p.groupId === nextGroup);
                setPolicyStart(firstPolicy?.policyStart ?? '');
              }}
              className="w-full rounded-xl border border-[#DFDBF2] bg-[#FAF9FE] px-3 py-2 text-sm text-[#1A133A] focus:border-[#6B3BF0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EDE9FE]"
            >
              {groupOptions.map(([gId, gName]) => (
                <option key={gId} value={gId}>
                  {gId} — {gName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3C3460]">
              Policy Year Start
            </label>
            <select
              value={policyStart}
              onChange={(e) => setPolicyStart(e.target.value)}
              className="w-full rounded-xl border border-[#DFDBF2] bg-[#FAF9FE] px-3 py-2 text-sm text-[#1A133A] focus:border-[#6B3BF0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EDE9FE]"
            >
              {matchingPolicies.map((p) => (
                <option key={p.id} value={p.policyStart}>
                  {p.policyStart} → {p.policyEnd} (Base {formatCurrency(p.specificDeductible)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3C3460]">
              Member ID
            </label>
            <input
              type="text"
              required
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
              placeholder="e.g., A-0011"
              className="w-full rounded-xl border border-[#DFDBF2] bg-[#FAF9FE] px-3 py-2 text-sm font-mono text-[#1A133A] focus:border-[#6B3BF0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EDE9FE]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3C3460]">
              Laser Specific Deductible (USD)
            </label>
            <input
              type="number"
              required
              min="1"
              step="0.01"
              value={deductible}
              onChange={(e) => setDeductible(e.target.value)}
              placeholder="e.g., 100000"
              className="w-full rounded-xl border border-[#DFDBF2] bg-[#FAF9FE] px-3 py-2 text-sm tabular-nums text-[#1A133A] focus:border-[#6B3BF0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EDE9FE]"
            />
          </div>

          {formError && (
            <div className="rounded-xl border border-[#F8D0D8] bg-[#FFF4F6] px-3 py-2 text-xs font-medium text-[#BE123C]">
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Laser'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
