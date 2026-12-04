import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Home,
  Inbox,
  LogOut,
  Menu,
  MessageSquareText,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { useState } from 'react';

export type WorkspaceTab = 'dashboard' | 'inbox' | 'customers' | 'simulator' | 'knowledge' | 'journeys' | 'compliance' | 'settings';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onRunPortfolioDemo: () => void;
  pendingCount: number;
  handoffCount: number;
  unreadCount: number;
  userEmail?: string;
  onSignOut: () => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  darkMode: boolean;
  onToggleTheme: () => void;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: typeof Home }> = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'simulator', label: 'Simulator', icon: MessageSquareText },
  { id: 'knowledge', label: 'FAQs & Catalog', icon: BookOpen },
  { id: 'journeys', label: 'Journeys & API', icon: Workflow },
  { id: 'compliance', label: 'Compliance', icon: ShieldCheck },
  { id: 'settings', label: 'Business settings', icon: Settings },
];

export function TopBar({
  activeTab,
  onSelectTab,
  onRunPortfolioDemo,
  pendingCount,
  handoffCount,
  unreadCount,
  userEmail,
  onSignOut,
  collapsed,
  onToggleCollapsed,
  darkMode,
  onToggleTheme,
}: TopBarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const inboxCount = pendingCount + handoffCount + unreadCount;
  const activeLabel = NAV_ITEMS.find((item) => item.id === activeTab)?.label || 'Workspace';

  const navButtons = (mobile = false) => NAV_ITEMS.map((item) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        title={!mobile && collapsed ? item.label : undefined}
        onClick={() => {
          onSelectTab(item.id);
          setMobileOpen(false);
        }}
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${
          isActive
            ? 'bg-emerald-50 text-emerald-900'
            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
        } ${!mobile && collapsed ? 'justify-center px-2' : ''}`}
      >
        <Icon className="h-[18px] w-[18px] shrink-0" />
        {(mobile || !collapsed) && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
        {item.id === 'inbox' && inboxCount > 0 && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-700 px-1 text-[10px] font-bold text-white">
            {inboxCount > 99 ? '99+' : inboxCount}
          </span>
        )}
      </button>
    );
  });

  return (
    <>
      <aside className={`fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-slate-200 bg-white px-3 py-4 transition-[width] duration-200 lg:flex ${collapsed ? 'w-16' : 'w-64'}`}>
        <div className={`flex h-12 items-center ${collapsed ? 'justify-center' : 'justify-between px-2'}`}>
          {!collapsed && <span className="text-base font-bold tracking-tight text-slate-950">Kestrel<span className="text-emerald-800">.</span></span>}
          <button type="button" onClick={onToggleCollapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>
        {!collapsed && <p className="px-3 pb-3 pt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">Workspace</p>}
        <nav className="mt-2 flex-1 space-y-1" aria-label="Primary workspace navigation">{navButtons()}</nav>
        <div className="space-y-1 border-t border-slate-100 pt-3">
          <button type="button" onClick={onRunPortfolioDemo} title={collapsed ? 'Open Simulator' : undefined} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-emerald-900 transition hover:bg-emerald-50 ${collapsed ? 'justify-center px-2' : ''}`}>
            <MessageSquareText className="h-[18px] w-[18px] shrink-0" />{!collapsed && <span>Open Simulator</span>}
          </button>
          {!collapsed && <p className="truncate px-3 pt-2 text-[10px] text-slate-400">{userEmail}</p>}
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" onClick={() => setMobileOpen(true)} aria-label="Open navigation menu" className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 lg:hidden"><Menu className="h-5 w-5" /></button>
          <span className="truncate text-sm font-semibold text-slate-800 lg:hidden">Kestrel Desk</span>
          <span className="hidden text-sm font-semibold text-slate-800 lg:inline">{activeLabel}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <span className="hidden max-w-48 truncate text-xs text-slate-500 xl:inline">{userEmail}</span>
          <button type="button" onClick={onToggleTheme} aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'} title={darkMode ? 'Light mode' : 'Dark mode'} className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50">
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button type="button" onClick={onSignOut} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50">
            <LogOut className="h-3.5 w-3.5" /><span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="absolute inset-0 bg-slate-950/40" />
          <aside className="relative flex h-full w-[min(20rem,85vw)] flex-col border-r border-slate-200 bg-white p-4 shadow-2xl">
            <div className="flex items-center justify-between px-2 pb-5 pt-1">
              <span className="text-base font-bold text-slate-950">Kestrel<span className="text-emerald-800">.</span></span>
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation menu" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <nav className="flex-1 space-y-1" aria-label="Mobile workspace navigation">{navButtons(true)}</nav>
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <button type="button" onClick={() => { onRunPortfolioDemo(); setMobileOpen(false); }} className="w-full rounded-xl bg-emerald-800 px-3 py-2.5 text-sm font-semibold text-white">Open Simulator</button>
              <button type="button" onClick={onToggleTheme} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-700">{darkMode ? 'Switch to light mode' : 'Switch to dark mode'}</button>
              <p className="truncate px-2 pt-1 text-xs text-slate-500">{userEmail}</p>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
