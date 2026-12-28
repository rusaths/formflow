import { QrCode, Wifi } from 'lucide-react';
import type { ConnectionState } from '@formflow/shared-types';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';

export function ScannerStatusCard({
  state,
  deviceLabel
}: {
  state: ConnectionState;
  deviceLabel?: string | null;
}) {
  const tone =
    state === 'connected'
      ? 'success'
      : state === 'pairing' || state === 'reconnecting'
        ? 'warning'
        : state === 'error'
          ? 'danger'
          : 'neutral';

  return (
    <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3.5">
        <div className="w-10 h-10 rounded-lg bg-forest-900 text-white flex items-center justify-center">
          <QrCode className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Mobile Scanner Pairing</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {deviceLabel
              ? `Paired device: ${deviceLabel}`
              : 'Authenticated QR pairing for same-Wi-Fi and encrypted relay sessions.'}
          </p>
        </div>
      </div>
      <Badge tone={tone}>
        <Wifi className="w-3 h-3" />
        <span className="capitalize">{state.replace('_', ' ')}</span>
      </Badge>
    </Card>
  );
}
