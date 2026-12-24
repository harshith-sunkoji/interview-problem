'use client';

import { useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  ShieldAlert,
  Lock,
  CheckCircle2,
  ArrowRight,
  Layers,
  BellRing,
  ShieldCheck,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/components/AuthProvider';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

const DEMO_ACCOUNTS = [
  {
    email: 'analyst@example.test',
    label: 'Alex Analyst',
    scope: 'All groups · Upload & Acknowledge',
    role: 'analyst' as const,
  },
  {
    email: 'broker.a@example.test',
    label: 'Morgan Broker',
    scope: 'Group A only · Read-only',
    role: 'broker' as const,
  },
  {
    email: 'broker.b@example.test',
    label: 'Taylor Broker',
    scope: 'Group B only · Read-only',
    role: 'broker' as const,
  },
];

export default function LoginPage() {
  const [email, setEmail] = useState('analyst@example.test');
  const [password, setPassword] = useState('Password123!');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { refreshUser } = useAuth();
  const router = useRouter();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.login(email, password);
      await refreshUser();
      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Left Brand / Value Prop Panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-b from-[#1A133B] via-[#1C1440] to-[#140E2E] p-12 text-white lg:flex">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute -left-24 top-16 h-80 w-80 rounded-full bg-[#6D28D9]/20 blur-3xl" />
          <div className="absolute -bottom-20 right-0 h-96 w-96 rounded-full bg-[#7C3AED]/20 blur-3xl" />
        </div>
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#8B5CF6] via-[#6D28D9] to-[#4C1D95] text-white shadow-glow ring-1 ring-white/20">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight">Stop-Loss Monitor</div>
            <div className="text-xs text-[#BFB6E2]">Self-Funded Claims Intelligence</div>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            Spot high-cost claimants before they breach deductible.
          </h1>
          <p className="text-sm leading-relaxed text-[#CFC8EA]">
            Ingest multi-TPA monthly extracts with strict claim versioning, exact decimal
            spend rollups, laser overrides, and automated 50 / 75 / 100% alerts.
          </p>

          <div className="space-y-4 pt-2">
            <FeatureRow
              icon={<Layers className="h-4 w-4 text-[#A78BFA]" />}
              title="Immutable claim versioning"
              text="Higher versions replace earlier ones; reversals zero out spend without losing history."
            />
            <FeatureRow
              icon={<BellRing className="h-4 w-4 text-amber-300" />}
              title="Idempotent threshold alerts"
              text="Database-guaranteed once-per-threshold alerts with analyst acknowledgement notes."
            />
            <FeatureRow
              icon={<ShieldCheck className="h-4 w-4 text-emerald-300" />}
              title="Server-enforced RBAC"
              text="Brokers are strictly isolated to their own employer groups at the API and DB query layer."
            />
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-[#B3A9D8]">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
          Synthetic demo environment · All amounts in USD
        </div>
      </div>

      {/* Right Sign-in Panel */}
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#8B5CF6] to-[#5B2DE0] text-white shadow-glow">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#1A133A]">
              Stop-Loss Monitor
            </h1>
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#1A133A]">
              Sign in to your workspace
            </h2>
            <p className="mt-1 text-sm text-[#6A628A]">
              Use your analyst or broker credentials to continue.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-[#E6E3F6] bg-white p-6 shadow-soft"
          >
            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-xs font-semibold text-[#3C3460]"
              >
                Work email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-[#DFDBF2] bg-[#FAF9FE] px-3.5 py-2.5 text-sm text-[#1A133A] outline-none transition focus:border-[#6B3BF0] focus:bg-white focus:ring-2 focus:ring-[#EDE9FE]"
                placeholder="analyst@example.test"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-xs font-semibold text-[#3C3460]"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-[#DFDBF2] bg-[#FAF9FE] px-3.5 py-2.5 text-sm text-[#1A133A] outline-none transition focus:border-[#6B3BF0] focus:bg-white focus:ring-2 focus:ring-[#EDE9FE]"
                placeholder="••••••••"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-[#F8D0D8] bg-[#FFF4F6] px-3 py-2 text-xs font-medium text-[#BE123C]">
                {error}
              </div>
            )}

            <Button type="submit" disabled={submitting} className="w-full py-2.5">
              <Lock className="h-4 w-4" />
              {submitting ? 'Signing in...' : 'Sign in'}
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </Button>
          </form>

          <div className="rounded-2xl border border-[#E6E3F6] bg-white p-4 shadow-soft">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6A628A]">
                Quick-fill demo accounts
              </span>
              <span className="rounded-md bg-[#F2F0FA] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#5B2DE0]">
                Password123!
              </span>
            </div>
            <div className="space-y-1.5">
              {DEMO_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  onClick={() => {
                    setEmail(acct.email);
                    setPassword('Password123!');
                    setError(null);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-[#EFECF9] px-3 py-2.5 text-left transition-colors hover:border-[#D4CEF0] hover:bg-[#F7F5FF]"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#1A133A]">
                      {acct.label}
                    </div>
                    <div className="text-[11px] text-[#766E96]">{acct.email}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge
                      tone={acct.role === 'analyst' ? 'indigo' : 'emerald'}
                      className="text-[10px] uppercase"
                    >
                      {acct.role}
                    </Badge>
                    <span className="text-[10px] text-[#8E86AD]">{acct.scope}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function FeatureRow({
  icon,
  title,
  text,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10">
        {icon}
      </div>
      <div>
        <div className="text-sm font-semibold text-white">{title}</div>
        <div className="text-xs text-[#BEB5E2]">{text}</div>
      </div>
    </div>
  );
}
