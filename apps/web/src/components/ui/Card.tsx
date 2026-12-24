import React from 'react';
import { cn } from '@/lib/utils';

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-[#E6E3F6] bg-white shadow-soft',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  subtext,
  icon,
  tone = 'default',
}: {
  label: string;
  value: string;
  subtext?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'danger' | 'warning' | 'primary' | 'violet';
}) {
  const styles = {
    primary: {
      card: 'bg-gradient-to-br from-[#F3F5FF] via-[#F7F8FF] to-[#E8ECFF] border-[#DCE1FA]',
      iconBg: 'bg-white/80 text-[#3B5BDB] shadow-sm ring-1 ring-[#DCE1FA]',
      value: 'text-[#1B2268]',
      wave: '#93A8F8',
    },
    danger: {
      card: 'bg-gradient-to-br from-[#FFF4F5] via-[#FFF8F8] to-[#FDE7EB] border-[#F8D8DE]',
      iconBg: 'bg-white/80 text-[#DC2646] shadow-sm ring-1 ring-[#F8D8DE]',
      value: 'text-[#C81E3A]',
      wave: '#F49AA9',
    },
    warning: {
      card: 'bg-gradient-to-br from-[#FFFBF2] via-[#FFFCF5] to-[#FEF1D4] border-[#F8E5B8]',
      iconBg: 'bg-white/80 text-[#D97706] shadow-sm ring-1 ring-[#F8E5B8]',
      value: 'text-[#B45309]',
      wave: '#F6C978',
    },
    violet: {
      card: 'bg-gradient-to-br from-[#FAF5FF] via-[#FCF9FF] to-[#F1E6FF] border-[#E8D7FC]',
      iconBg: 'bg-white/80 text-[#7C3AED] shadow-sm ring-1 ring-[#E8D7FC]',
      value: 'text-[#C81E3A]',
      wave: '#C9A8F8',
    },
    default: {
      card: 'bg-gradient-to-br from-white via-[#FAF9FE] to-[#F1EFFA] border-[#E6E3F6]',
      iconBg: 'bg-white/80 text-[#5B4F82] shadow-sm ring-1 ring-[#E6E3F6]',
      value: 'text-[#1A133A]',
      wave: '#C9C2E8',
    },
  }[tone];

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border p-5 shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md',
        styles.card,
      )}
    >
      {/* Decorative soft wave */}
      <svg
        viewBox="0 0 220 72"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-1 right-0 h-16 w-48 opacity-30"
      >
        <path
          d="M0 58C35 58 55 34 92 38C128 42 152 18 188 22C204 24 214 14 220 10V72H0V58Z"
          fill={styles.wave}
        />
        <path
          d="M0 58C35 58 55 34 92 38C128 42 152 18 188 22C204 24 214 14 220 10"
          stroke={styles.wave}
          strokeWidth="2"
          strokeOpacity="0.65"
        />
      </svg>

      <div className="relative z-10 flex items-start gap-3.5">
        {icon && (
          <div
            className={cn(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl',
              styles.iconBg,
            )}
          >
            {icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-[#4F4770]">
            {label}
          </p>
          <p
            className={cn(
              'mt-1 text-2xl font-bold tracking-tight tabular-nums',
              styles.value,
            )}
          >
            {value}
          </p>
          {subtext && (
            <p className="mt-1 truncate text-xs text-[#6B638C]">{subtext}</p>
          )}
        </div>
      </div>
    </div>
  );
}
