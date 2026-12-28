import { Link, Outlet } from 'react-router-dom';
import { ArrowLeft, Shield } from 'lucide-react';

export function MobileShell() {
  return (
    <div className="min-h-screen bg-forest-950 text-white flex flex-col max-w-md mx-auto shadow-xl">
      <header className="px-4 py-3.5 bg-forest-900 border-b border-forest-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img src="/icons/formflow-mark.svg" alt="FormFlow" className="w-7 h-7 rounded-md" />
          <div>
            <p className="text-sm font-semibold leading-none">FormFlow Scanner</p>
            <p className="text-[11px] text-emerald-300/80 mt-0.5">Mobile Capture Client</p>
          </div>
        </div>
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-xs text-emerald-200 hover:text-white px-2.5 py-1.5 rounded-md bg-forest-950/60"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Desktop
        </Link>
      </header>

      <main className="flex-1 p-4 flex flex-col">
        <Outlet />
      </main>

      <footer className="px-4 py-2.5 border-t border-forest-900 text-[11px] text-emerald-200/70 flex items-center justify-between">
        <span className="inline-flex items-center gap-1">
          <Shield className="w-3 h-3 text-emerald-400" />
          Encrypted Session Required
        </span>
        <span>v0.1.0</span>
      </footer>
    </div>
  );
}
