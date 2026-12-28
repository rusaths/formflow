import { Badge } from '../ui/Badge';

export function ConfidenceLegend() {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <Badge tone="success">High confidence</Badge>
      <Badge tone="warning">Needs review</Badge>
      <Badge tone="danger">Unrecognised</Badge>
    </div>
  );
}
