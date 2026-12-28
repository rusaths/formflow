import type { ReactNode } from 'react';
import { Card } from '../ui/Card';

export interface StatCardProps {
  label: string;
  value: number;
  icon: ReactNode;
  helper?: string;
}

export function StatCard({ label, value, icon, helper }: StatCardProps) {
  return (
    <Card className="p-4 flex items-start justify-between">
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{label}</p>
        <p className="text-2xl font-semibold text-slate-900 mt-1.5 tabular-nums">{value}</p>
        {helper ? <p className="text-xs text-slate-400 mt-1">{helper}</p> : null}
      </div>
      <div className="w-9 h-9 rounded-lg bg-forest-50 text-forest-800 flex items-center justify-center border border-forest-100">
        {icon}
      </div>
    </Card>
  );
}
