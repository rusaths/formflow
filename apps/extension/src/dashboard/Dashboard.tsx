import { useEffect, useState } from 'react';
import { DataSettings } from './DataSettings';
import { Overview } from './Overview';
import { PairingView } from './PairingView';
import { ReceivedPages } from './ReceivedPages';

const VIEWS = [
  ['overview', 'Home'],
  ['pairing', 'Connect phone'],
  ['records', 'Review forms'],
  ['settings', 'Backup and data']
] as const;

type ViewId = (typeof VIEWS)[number][0];

function viewFromHash(): ViewId {
  const id = window.location.hash.slice(1);
  return VIEWS.find(([view]) => view === id)?.[0] ?? 'overview';
}

export function Dashboard() {
  const [view, setView] = useState<ViewId>(viewFromHash);

  useEffect(() => {
    const onHashChange = () => setView(viewFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return (
    <div className="min-h-screen md:flex bg-[#F5F7F6] text-slate-900">
      <nav className="bg-forest-950 text-emerald-100 p-3 md:w-52 md:shrink-0 flex md:block gap-1 overflow-x-auto">
        <p className="hidden md:block text-white text-lg font-semibold px-3 py-3">FormFlow</p>
        {VIEWS.map(([id, label]) => (
          <a key={id} href={`#${id}`} aria-current={id === view ? 'page' : undefined}
            className={`block whitespace-nowrap rounded-md px-3 py-2 text-sm ${id === view ? 'bg-white text-slate-900 font-medium' : 'hover:bg-forest-800'}`}>
            {label}
          </a>
        ))}
      </nav>
      <main className="flex-1 min-w-0 p-6">
        <h1 className="text-xl font-semibold">{VIEWS.find(([id]) => id === view)?.[1]}</h1>
        {view === 'overview' && <Overview />}
        {view === 'pairing' && <PairingView />}
        {view === 'records' && <ReceivedPages />}
        {view === 'settings' && <DataSettings />}
      </main>
    </div>
  );
}
