import React from 'react';
import { cn } from '@/lib/utils';

type Tone = 'slate' | 'blue' | 'indigo' | 'violet' | 'emerald' | 'amber' | 'orange' | 'red';

const toneClasses: Record<Tone, string> = {
  slate: 'bg-[#F2F0FA] text-[#564E75] ring-[#E2DFF2]',
  blue: 'bg-[#EEF4FF] text-[#2B59C3] ring-[#D6E4FF]',
  indigo: 'bg-[#EFEBFF] text-[#5B2DE0] ring-[#DDD5FC]',
  violet: 'bg-[#F3ECFF] text-[#6D28D9] ring-[#E3D5FC]',
  emerald: 'bg-[#E9F9F0] text-[#15804A] ring-[#C4EDD6]',
  amber: 'bg-[#FEF6E0] text-[#B45309] ring-[#FBE4AE]',
  orange: 'bg-[#FFF0E6] text-[#C2410C] ring-[#FDD5BA]',
  red: 'bg-[#FEEBEF] text-[#BE123C] ring-[#FBCBD5]',
};

export function Badge({
  tone = 'slate',
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
        toneClasses[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
