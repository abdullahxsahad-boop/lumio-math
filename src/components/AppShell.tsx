import React, { useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
}

interface AppShellProps {
  brandTitle?: string;
  schoolName: string;
  userName: string;
  userSubtitle: string;
  modeLabel: string;
  accentColor?: 'blue' | 'slate' | 'indigo';
  navItems: NavItem[];
  activeNavId: string;
  onSelectNav: (id: string) => void;
  onLogout: () => void;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  brandTitle = 'LUMIO',
  schoolName,
  userName,
  userSubtitle,
  modeLabel,
  accentColor = 'blue',
  navItems,
  activeNavId,
  onSelectNav,
  onLogout,
  headerRight,
  children,
}) => {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const badgeStyle =
    accentColor === 'indigo'
      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
      : accentColor === 'slate'
        ? 'bg-slate-100 text-slate-700 border-slate-200'
        : 'bg-blue-50 text-blue-700 border-blue-200';

  const useMobileDrawer = navItems.length > 4;
  const activeNavLabel = navItems.find((n) => n.id === activeNavId)?.label ?? brandTitle;

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-slate-200/90 z-20">
        <div className="px-5 py-5 border-b border-slate-100 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-base shrink-0">
            ∑+
          </div>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 text-base leading-tight">{brandTitle}</div>
            <div className="text-[11px] text-slate-500 truncate">{schoolName}</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = item.id === activeNavId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNav(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 space-y-3">
          <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="text-xs font-semibold text-slate-900 truncate">{userName}</div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">{userSubtitle}</div>
            <span
              className={`inline-block mt-2 text-[10px] font-semibold px-2 py-0.5 rounded-md border ${badgeStyle}`}
            >
              {modeLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition"
          >
            <LogOut className="w-4 h-4" /> ออกจากระบบ
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer for >4 nav items (Admin 8 categories) */}
      {useMobileDrawer && mobileDrawerOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl z-10">
            <div className="px-4 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-sm shrink-0">
                  ∑+
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 text-sm">{brandTitle}</div>
                  <div className="text-[11px] text-slate-500 truncate">{schoolName}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="ปิดเมนู"
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const active = item.id === activeNavId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectNav(item.id);
                      setMobileDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition ${
                      active
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-slate-100 space-y-2.5">
              <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-xs font-semibold text-slate-900 truncate">{userName}</div>
                <div className="text-[11px] text-slate-500 truncate">{userSubtitle}</div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="w-4 h-4" /> ออกจากระบบ
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-10 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-3.5 sm:px-6 py-3">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {useMobileDrawer ? (
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  aria-label="เปิดเมนู"
                  className="md:hidden p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 shrink-0"
                >
                  <Menu className="w-5 h-5" />
                </button>
              ) : (
                <div className="md:hidden w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-sm shrink-0">
                  ∑+
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate md:hidden">
                  {useMobileDrawer ? activeNavLabel : userName}
                </div>
                <div className="text-[11px] text-slate-500 truncate md:hidden">{userSubtitle}</div>
                <div className="hidden md:block text-sm font-semibold text-slate-800">
                  {activeNavLabel}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {headerRight}
              <button
                type="button"
                onClick={onLogout}
                title="ออกจากระบบ"
                className="md:hidden p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        <main
          className={`flex-1 max-w-5xl w-full mx-auto p-3.5 sm:p-6 md:pb-8 ${
            useMobileDrawer ? 'pb-8' : 'pb-24'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav for compact roles (<= 4 items: Student / Teacher) */}
      {!useMobileDrawer && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur-md border-t border-slate-200 px-2 py-1.5 flex justify-around">
          {navItems.map((item) => {
            const active = item.id === activeNavId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNav(item.id)}
                className={`flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold transition ${
                  active ? 'text-blue-700 bg-blue-50/70' : 'text-slate-500'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
};
