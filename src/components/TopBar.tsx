import { Menu, X } from 'lucide-react';
import { useState } from 'react';

export type WorkspaceTab = 'simulator' | 'inbox' | 'knowledge' | 'journeys' | 'compliance';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onRunPortfolioDemo: () => void;
  pendingCount: number;
  handoffCount: number;
  userEmail?: string;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'simulator', label: 'Simulator' },
  { id: 'inbox', label: 'Inbox' },
  { id: 'knowledge', label: 'FAQs & Catalog' },
  { id: 'journeys', label: 'Journeys & API' },
  { id: 'compliance', label: 'Compliance' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  onRunPortfolioDemo,
  pendingCount,
  handoffCount,
  userEmail,
  onSignOut,
}: TopBarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const inboxCount = pendingCount + handoffCount;

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('simulator')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded px-1 -ml-1"
        >
          Kestrel Desk
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-6" aria-label="Primary Workspace Navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded ${
                  isActive
                    ? 'text-emerald-800'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>
                  {item.label}
                  {item.id === 'inbox' && inboxCount > 0 ? ` (${inboxCount})` : ''}
                </span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[13px] h-0.5 bg-emerald-700"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden xl:inline max-w-48 truncate text-xs text-slate-500">{userEmail}</span>
          <button
            type="button"
            onClick={onRunPortfolioDemo}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
          >
            Run Portfolio Demo
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="hidden sm:inline-flex items-center justify-center px-3 py-2 text-sm font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            Sign out
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setMobileOpen(false);
                }}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
                {item.id === 'inbox' && inboxCount > 0 ? ` (${inboxCount})` : ''}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              onRunPortfolioDemo();
              setMobileOpen(false);
            }}
            className="w-full mt-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-800 rounded-lg"
          >
            Run Portfolio Demo
          </button>
          <button
            type="button"
            onClick={() => {
              onSignOut();
              setMobileOpen(false);
            }}
            className="w-full px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
          >
            Sign out
          </button>
        </div>
      )}
    </header>
  );
}
