'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ShieldAlert,
  BarChart3,
  Upload,
  LogOut,
  Bell,
  Menu,
  X,
  FileText,
  Shield,
  Users,
} from 'lucide-react';
import { useAuth } from './AuthProvider';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const [openAlertCount, setOpenAlertCount] = useState<number>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!user) return;
    api
      .getAlerts('open')
      .then((res) => setOpenAlertCount(res.alerts.length))
      .catch(() => setOpenAlertCount(0));
  }, [user, pathname]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-medium text-[#5A527A]">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#D4CEF0] border-t-[#5B2DE0]" />
          Loading workspace...
        </div>
      </div>
    );
  }

  const navItems = [
    { href: '/', label: 'Member Spend', icon: BarChart3, badge: 0 },
    { href: '/alerts', label: 'Alerts', icon: Bell, badge: openAlertCount },
    ...(user.role === 'analyst'
      ? [
          { href: '/claims', label: 'Claims Explorer', icon: FileText, badge: 0 },
          { href: '/members', label: 'Members', icon: Users, badge: 0 },
          { href: '/policies', label: 'Policies & Lasers', icon: Shield, badge: 0 },
          { href: '/uploads', label: 'Upload Claims', icon: Upload, badge: 0 },
        ]
      : []),
  ];

  const initials = user.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex min-h-screen">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-hidden bg-gradient-to-b from-[#1A133B] via-[#1C1440] to-[#150F30] text-white lg:flex">
        {/* Subtle decorative purple waves */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div className="absolute -left-20 top-10 h-64 w-64 rounded-full bg-[#5B2DE0]/15 blur-3xl" />
          <svg
            viewBox="0 0 260 320"
            fill="none"
            className="absolute bottom-0 left-0 w-full opacity-55"
            preserveAspectRatio="none"
          >
            <path
              d="M-10 140C45 100 95 190 155 150C205 116 235 80 270 95V320H-10V140Z"
              fill="url(#waveGrad1)"
            />
            <path
              d="M-10 210C55 170 110 250 175 205C220 174 245 148 270 160V320H-10V210Z"
              fill="url(#waveGrad2)"
            />
            <defs>
              <linearGradient id="waveGrad1" x1="0" y1="90" x2="260" y2="300" gradientUnits="userSpaceOnUse">
                <stop stopColor="#6D28D9" stopOpacity="0.45" />
                <stop offset="1" stopColor="#2E1065" stopOpacity="0.1" />
              </linearGradient>
              <linearGradient id="waveGrad2" x1="0" y1="160" x2="260" y2="320" gradientUnits="userSpaceOnUse">
                <stop stopColor="#9333EA" stopOpacity="0.38" />
                <stop offset="1" stopColor="#1E1442" stopOpacity="0.1" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        {/* Brand */}
        <div className="relative z-10 flex h-20 items-center gap-3 px-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#8B5CF6] via-[#6D28D9] to-[#4C1D95] text-white shadow-glow ring-1 ring-white/20">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="text-[15px] font-bold tracking-tight text-white">Stop-Loss</div>
            <div className="text-xs font-medium text-[#C4BCE6]">Claims Monitor</div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="relative z-10 flex-1 space-y-1.5 px-3 pt-4">
          <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9A90C4]">
            Navigation
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'group flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150',
                  active
                    ? 'bg-gradient-to-r from-[#5B35D5] to-[#4A2AB8] text-white shadow-md ring-1 ring-white/15'
                    : 'text-[#C8C1E3] hover:bg-white/[0.07] hover:text-white',
                )}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={cn(
                      'h-[18px] w-[18px] transition-colors',
                      active ? 'text-white' : 'text-[#9F95C9] group-hover:text-white',
                    )}
                  />
                  {item.label}
                </span>
                {item.badge > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#E63956] px-1.5 text-[11px] font-bold text-white shadow-sm">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Bottom User Profile & Sign Out */}
        <div className="relative z-10 space-y-2.5 p-4">
          <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.07] p-3 backdrop-blur-md">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#A78BFA] to-[#6366F1] text-xs font-bold text-white ring-2 ring-white/15">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold text-white">
                {user.name}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#BEB5E2]">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span className="truncate capitalize">
                  {user.role === 'broker' && user.groupIds.length > 0
                    ? `${user.groupIds.join(', ')} · Broker`
                    : user.role}
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-[#DBD5F2] transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/10 bg-[#1A133B] px-4 text-white lg:hidden">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#5B2DE0] text-white">
              <ShieldAlert className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold tracking-tight">Stop-Loss Monitor</span>
          </Link>
          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="rounded-xl p-1.5 text-[#C8C1E3] hover:bg-white/10 hover:text-white"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </header>

        {mobileMenuOpen && (
          <div className="border-b border-white/10 bg-[#1C1440] px-4 py-3 text-white lg:hidden">
            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      'flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium',
                      active
                        ? 'bg-[#5B35D5] text-white'
                        : 'text-[#C8C1E3] hover:bg-white/10 hover:text-white',
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </span>
                    {item.badge > 0 && (
                      <span className="rounded-full bg-[#E63956] px-2 py-0.5 text-[11px] font-bold text-white">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
            <button
              onClick={logout}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-[#DBD5F2]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out ({user.email})
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
          {children}
        </main>
      </div>
    </div>
  );
}
