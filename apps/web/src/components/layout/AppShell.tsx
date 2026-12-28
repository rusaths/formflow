import { NavLink, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  FolderKanban,
  ScanLine,
  Settings,
  Smartphone,
  ShieldCheck
} from 'lucide-react';
import { useApiHealth } from '../../hooks/useApiHealth';
import { cn } from '../../utils/cn';
import { Badge } from '../ui/Badge';

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/students', label: 'Student Records', icon: Users, end: false },
  { to: '/batches', label: 'Batch Management', icon: FolderKanban, end: false },
  { to: '/scanner', label: 'Scanner', icon: ScanLine, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false }
];

export function AppShell() {
  const apiHealth = useApiHealth();

  return (
    <div className="min-h-screen flex bg-[#F5F7F6] text-slate-900">
      <aside className="w-64 shrink-0 bg-forest-950 text-white flex flex-col border-r border-forest-900">
        <div className="px-5 py-5 border-b border-forest-900 flex items-center gap-3">
          <img src="/icons/formflow-mark.svg" alt="FormFlow" className="w-8 h-8 rounded-lg" />
          <div>
            <p className="font-semibold tracking-tight text-white leading-none">FormFlow</p>
            <p className="text-[11px] text-emerald-300/80 mt-1">NEMIS / SIS Admission Desk</p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-forest-800 text-white shadow-xs'
                      : 'text-emerald-100/75 hover:bg-forest-900 hover:text-white'
                  )
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-forest-900 space-y-2.5">
          <NavLink
            to="/mobile"
            className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-lg bg-forest-900 hover:bg-forest-800 text-xs font-medium text-emerald-100 transition-colors"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Open Mobile Scanner UI</span>
          </NavLink>
          <div className="flex items-center justify-between text-[11px] text-emerald-200/70 px-1">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              API Status
            </span>
            <Badge
              tone={
                apiHealth.status === 'online'
                  ? 'success'
                  : apiHealth.status === 'offline'
                    ? 'warning'
                    : 'neutral'
              }
            >
              {apiHealth.status}
            </Badge>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between">
          <div className="text-xs text-slate-500">
            Target Portal:{' '}
            <span className="font-medium text-forest-900">https://sis.emis.moe.gov.lk/</span>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span>Phase 1 Foundation</span>
            <Badge tone="forest">English Handwriting OCR</Badge>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
