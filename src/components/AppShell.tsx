import React, { useEffect, useState } from 'react';
import { LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';

interface NavItem {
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const badgeStyle =
    accentColor === 'indigo'
      ? 'bg-indigo-500/20 text-indigo-100 border-indigo-400/30'
      : accentColor === 'slate'
        ? 'bg-white/10 text-slate-200 border-white/15'
        : 'bg-sky-500/20 text-sky-100 border-sky-400/30';

  const activeNavStyle =
    accentColor === 'indigo'
      ? 'bg-gradient-to-r from-indigo-600 to-indigo-500 text-white shadow-[0_8px_18px_rgba(79,70,229,0.28)]'
      : 'bg-gradient-to-r from-blue-600 to-blue-700 text-white shadow-[0_8px_18px_rgba(37,99,235,0.28)]';

  const userInitial = userName.trim().charAt(0) || 'L';

  const bottomNavActiveStyle =
    accentColor === 'indigo'
      ? 'text-indigo-700 bg-indigo-50/90'
      : accentColor === 'slate'
        ? 'text-slate-900 bg-slate-100'
        : 'text-blue-700 bg-blue-50/90';

  const useMobileDrawer = navItems.length > 4;
  const activeNavLabel = navItems.find((n) => n.id === activeNavId)?.label ?? brandTitle;

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileDrawerOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileDrawerOpen]);

  return (
    <div className="lumio-app-shell min-h-screen bg-[var(--lumio-bg,#F6F7F9)] flex flex-col md:flex-row">
      {/* Collapsible Desktop Sidebar */}
      <aside
        className={`lumio-sidebar hidden md:flex md:flex-col md:fixed md:inset-y-0 border-r border-slate-700/30 text-slate-200 z-20 transition-all duration-200 ${
          sidebarCollapsed ? 'md:w-20' : 'md:w-64'
        }`}
      >
        <div
          className={`py-4 border-b border-white/10 flex items-center ${
            sidebarCollapsed ? 'px-3 justify-center' : 'px-4 justify-between gap-2'
          }`}
        >
          <div className={`flex items-center gap-3 min-w-0 ${sidebarCollapsed ? 'justify-center' : ''}`}>
            <div className="w-9 h-9 rounded-xl bg-[linear-gradient(145deg,#2563eb,#0891b2)] text-white flex items-center justify-center font-extrabold text-base shrink-0 shadow-[0_6px_16px_rgba(37,99,235,0.3)]">
              ∑+
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="font-extrabold text-white text-base leading-tight truncate tracking-tight">
                  {brandTitle}
                </div>
                <div className="text-[11px] text-slate-400 truncate">{schoolName}</div>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="ย่อแถบเมนูด้านข้าง"
              title="ย่อแถบเมนู"
              className="p-2 rounded-lg text-slate-400 hover:bg-white/10 hover:text-white transition-colors shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {sidebarCollapsed && (
          <div className="px-3 pt-3 flex justify-center">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="ขยายแถบเมนูด้านข้าง"
              title="ขยายแถบเมนู"
              className="w-11 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
            >
              <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <nav aria-label="เมนูหลัก" className="flex-1 p-3 space-y-1 overflow-y-auto lumio-nav-scroll">
          {navItems.map((item) => {
            const active = item.id === activeNavId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNav(item.id)}
                aria-current={active ? 'page' : undefined}
                aria-label={sidebarCollapsed ? item.label : undefined}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full min-h-[42px] flex items-center rounded-xl text-sm font-medium transition-all ${
                  sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3.5 py-2.5'
                } ${
                  active
                    ? activeNavStyle
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2.5">
          {!sidebarCollapsed && (
            <div className="px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white/10 text-sky-200 flex items-center justify-center text-xs font-bold shrink-0">
                  {userInitial}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">{userName}</div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">{userSubtitle}</div>
                </div>
              </div>
              <span
                className={`inline-block mt-2 text-[10px] font-semibold px-2 py-0.5 rounded-md border ${badgeStyle}`}
              >
                {modeLabel}
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={onLogout}
            aria-label="ออกจากระบบ"
            title={sidebarCollapsed ? 'ออกจากระบบ' : undefined}
            className={`w-full min-h-[42px] flex items-center justify-center rounded-xl border border-white/15 text-xs font-semibold text-slate-200 hover:bg-white/10 hover:text-white transition-colors ${
              sidebarCollapsed ? 'px-2 py-2' : 'gap-2 px-3 py-2'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            {!sidebarCollapsed && <span>ออกจากระบบ</span>}
          </button>
        </div>
      </aside>

      {/* Smooth Mobile Slide-Over Drawer for >4 nav items (Admin 8 categories) */}
      {useMobileDrawer && (
        <div
          aria-hidden={!mobileDrawerOpen}
          className={`md:hidden fixed inset-0 z-50 flex transition-opacity duration-200 ${
            mobileDrawerOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside
            className={`relative w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl z-10 transition-transform duration-200 ease-out ${
              mobileDrawerOpen ? 'translate-x-0' : '-translate-x-full'
            }`}
          >
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-sm shrink-0">
                  ∑+
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 text-sm truncate">{brandTitle}</div>
                  <div className="text-[11px] text-slate-500 truncate">{schoolName}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="ปิดเมนู"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors shrink-0"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="เมนูผู้ดูแลระบบ" className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const active = item.id === activeNavId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      onSelectNav(item.id);
                      setMobileDrawerOpen(false);
                    }}
                    className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      active ? activeNavStyle : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-slate-100 space-y-2.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-xs font-semibold text-slate-900 truncate">{userName}</div>
                <div className="text-[11px] text-slate-500 truncate mt-0.5">{userSubtitle}</div>
                <span
                  className="inline-block mt-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-md border bg-blue-50 text-blue-700 border-blue-200"
                >
                  {modeLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" /> ออกจากระบบ
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-200 ${
          sidebarCollapsed ? 'md:pl-20' : 'md:pl-64'
        }`}
      >
        {/* Top Bar */}
        <header className="sticky top-0 z-10 bg-white/90 backdrop-blur-md border-b border-slate-200/80 shadow-[0_6px_20px_rgba(15,35,72,0.03)] px-3.5 sm:px-6 py-2.5 sm:py-3">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {useMobileDrawer ? (
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  aria-label="เปิดเมนู"
                  aria-expanded={mobileDrawerOpen}
                  className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 shrink-0 transition-colors"
                >
                  <Menu className="w-5 h-5" aria-hidden="true" />
                </button>
              ) : (
                <div className="md:hidden w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-sm shrink-0">
                  ∑+
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate md:hidden">
                  {useMobileDrawer ? activeNavLabel : userName}
                </div>
                <div className="text-[11px] text-slate-500 truncate md:hidden">{userSubtitle}</div>
                <div className="hidden md:block text-sm font-semibold text-slate-800 truncate">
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
                aria-label="ออกจากระบบ"
                className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        <main
          className={`flex-1 max-w-5xl w-full mx-auto p-3.5 sm:p-6 md:pb-8 min-w-0 ${
            useMobileDrawer ? 'pb-8' : 'pb-24'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav for compact roles (<= 4 items: Student / Teacher) */}
      {!useMobileDrawer && (
        <nav
          aria-label="เมนูหลัก"
          className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur-md border-t border-slate-200 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex justify-around gap-1"
        >
          {navItems.map((item) => {
            const active = item.id === activeNavId;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectNav(item.id)}
                className={`flex-1 min-h-[44px] min-w-0 flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                  active ? bottomNavActiveStyle : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
};
