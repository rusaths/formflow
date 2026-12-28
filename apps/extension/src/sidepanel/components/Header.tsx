import { ShieldCheck, Globe } from 'lucide-react';
import type { EmisTabStatus } from '../hooks/useEmisTabStatus';

export function Header({ tabStatus }: { tabStatus: EmisTabStatus }) {
  return (
    <header className="bg-forest-950 text-white px-4 py-3 border-b border-forest-900">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-forest-800 border border-forest-700 flex items-center justify-center font-bold text-xs">
            FF
          </div>
          <div>
            <p className="text-sm font-semibold leading-none">FormFlow</p>
            <p className="text-[10px] text-emerald-300/80 mt-0.5">EMIS Side Panel</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-forest-900 text-emerald-200 border border-forest-800">
          <ShieldCheck className="w-3 h-3 text-emerald-400" />
          Local Ready
        </span>
      </div>

      <div className="mt-2.5 flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-md bg-forest-900/90 border border-forest-800">
        <span className="inline-flex items-center gap-1.5 text-emerald-100">
          <Globe className="w-3 h-3 text-emerald-300" />
          {tabStatus.authorized ? 'Authorized EMIS Portal' : 'Waiting for sis.emis.moe.gov.lk'}
        </span>
        <span className={tabStatus.authorized ? 'text-emerald-300 font-medium' : 'text-amber-300'}>
          {tabStatus.authorized ? `${tabStatus.detectedControls} fields` : 'Standby'}
        </span>
      </div>
    </header>
  );
}
