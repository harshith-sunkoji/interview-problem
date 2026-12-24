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
        'rounded-xl border border-slate-200/80 bg-white shadow-sm',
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
  tone?: 'default' | 'danger' | 'warning' | 'primary';
}) {
  const valueColor =
    tone === 'danger'
      ? 'text-red-600'
      : tone === 'warning'
        ? 'text-amber-600'
        : tone === 'primary'
          ? 'text-blue-700'
          : 'text-slate-900';

  const iconBg =
    tone === 'danger'
      ? 'bg-red-50 text-red-600'
      : tone === 'warning'
        ? 'bg-amber-50 text-amber-600'
        : tone === 'primary'
          ? 'bg-blue-50 text-blue-600'
          : 'bg-slate-100 text-slate-600';

  return (
    <Card className="p-5 transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {label}
          </p>
          <p className={cn('mt-2 text-2xl font-bold tracking-tight', valueColor)}>
            {value}
          </p>
          {subtext && <p className="mt-1 text-xs text-slate-500">{subtext}</p>}
        </div>
        {icon && (
          <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', iconBg)}>
            {icon}
          </div>
        )}
      </div>
    </Card>
  );
}
