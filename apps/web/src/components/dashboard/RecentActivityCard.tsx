import { Activity } from 'lucide-react';
import type { RealtimeActivityEvent } from '@formflow/shared-types';
import { formatIsoDateTime } from '@formflow/shared-utils';
import { Card } from '../ui/Card';

export function RecentActivityCard({ events }: { events: RealtimeActivityEvent[] }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold text-slate-900">Recent Activity</h2>
        <Activity className="w-4 h-4 text-forest-700" />
      </div>
      {events.length === 0 ? (
        <p className="text-sm text-slate-500 py-6 text-center">
          No activity recorded yet. Pair a mobile scanner or import forms in Batch Management to begin.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {events.map((event) => (
            <li key={event.id} className="py-2.5 flex items-center justify-between text-sm">
              <span className="text-slate-700">{event.message}</span>
              <span className="text-xs text-slate-400">{formatIsoDateTime(event.timestamp)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
