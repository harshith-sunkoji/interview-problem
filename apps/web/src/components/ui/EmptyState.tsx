import React from 'react';
import { cn } from '@/lib/utils';

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center px-6 py-14 text-center',
        className,
      )}
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3F1FA] text-[#8E84B5]">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-[#1A133A]">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-[#6B638C]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
