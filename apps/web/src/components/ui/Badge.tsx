import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export interface BadgeProps {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'forest';
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', children, className }: BadgeProps) {
  const tones = {
    neutral: 'bg-slate-100 text-slate-700 border-slate-200',
    success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    warning: 'bg-amber-50 text-amber-700 border-amber-200',
    danger: 'bg-rose-50 text-rose-700 border-rose-200',
    forest: 'bg-forest-100 text-forest-900 border-forest-200'
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded-full border',
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
