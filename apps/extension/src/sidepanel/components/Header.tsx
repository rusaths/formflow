import { ShieldCheck, Globe, RefreshCw, LayoutDashboard } from 'lucide-react';
import type { EmisTabStatus } from '../hooks/useEmisTabStatus';

export function Header({
  tabStatus,
  apiConnected,
  onRefresh
}: {
  tabStatus: EmisTabStatus;
  apiConnected: boolean;
  onRefresh: () => void;
}) {
  return (
    <header className="bg-forest-950 text-white px-4 py-3 border-b border-forest-900">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-forest-800 border border-forest-700 flex items-center justify-center font-bold text-xs">
            FF
          </div>
          <div>
            <p className="text-sm font-semibold leading-none">FormFlow</p>
            <p className="text-[10px] text-emerald-300/80 mt-0.5">EMIS Side Panel</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
              apiConnected
                ? 'bg-emerald-900/60 text-emerald-200 border-emerald-700'
                : 'bg-forest-900 text-amber-200 border-forest-800'
            }`}
          >
            <ShieldCheck className="w-3 h-3" />
            {apiConnected ? 'Saved on this computer' : 'Storage unavailable'}
          </span>
          <button
            type="button"
            onClick={() => void chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') })}
            title="Open dashboard"
            className="p-1 rounded bg-forest-900 hover:bg-forest-800 text-emerald-200 cursor-pointer"
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRefresh}
            title="Refresh tab & records"
            className="p-1 rounded bg-forest-900 hover:bg-forest-800 text-emerald-200 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-md bg-forest-900/90 border border-forest-800">
        <span className="inline-flex items-center gap-1.5 text-emerald-100 truncate">
          <Globe className="w-3 h-3 text-emerald-300 shrink-0" />
          {tabStatus.authorized ? 'sis.emis.moe.gov.lk' : 'Open sis.emis.moe.gov.lk'}
        </span>
        <span className={tabStatus.authorized ? 'text-emerald-300 font-medium' : 'text-amber-300'}>
          {tabStatus.authorized ? `${tabStatus.detectedControls} controls` : 'Standby'}
        </span>
      </div>
    </header>
  );
}
