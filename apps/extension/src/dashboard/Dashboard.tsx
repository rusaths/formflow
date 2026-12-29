import { useEffect, useState } from 'react';
import { DataSettings } from './DataSettings';
import { PairingView } from './PairingView';
import { ReceivedPages } from './ReceivedPages';

const VIEWS = [
  ['overview', 'Overview'],
  ['pairing', 'Pair scanner'],
  ['records', 'Student records'],
  ['batches', 'Batches'],
  ['settings', 'Settings']
] as const;

type ViewId = (typeof VIEWS)[number][0];

// Hash routing: extension pages have no server to resolve paths.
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
    <div className="min-h-screen">
      <nav className="flex flex-wrap gap-4 bg-forest-950 text-white px-6 py-3 text-sm">
        <strong>FormFlow</strong>
        {VIEWS.map(([id, label]) => (
          <a key={id} href={`#${id}`} aria-current={id === view ? 'page' : undefined}
            className={id === view ? 'underline' : 'text-emerald-200'}>
            {label}
          </a>
        ))}
      </nav>
      <main className="p-6">
        <h1 className="text-lg font-semibold">{VIEWS.find(([id]) => id === view)?.[1]}</h1>
        {view === 'records' ? (
          <ReceivedPages />
        ) : view === 'pairing' ? (
          <PairingView />
        ) : view === 'settings' ? (
          <DataSettings />
        ) : (
          <p className="mt-2 text-sm">Not migrated yet. Keep using the current web dashboard.</p>
        )}
      </main>
    </div>
  );
}
