import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className }: CardProps) {
  return (
    <div className={cn('bg-white border border-slate-200/80 rounded-xl shadow-xs', className)}>
      {children}
    </div>
  );
}
