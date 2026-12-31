'use client';

import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { LogOut, Menu, Truck, X } from 'lucide-react';
import ThemeToggle from '@/components/ThemeToggle';
import NotificationBell from '@/components/NotificationBell';

const SIDEBAR_STORAGE_KEY = 'otif-sidebar-open';

export interface ShellNavItem {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  badge?: number;
}

interface DashboardShellProps {
  portalLabel: string;
  appTitle: string;
  pageTitle: string;
  pageSubtitle?: string;
  userName: string;
  userSubtext?: string;
  navItems: ShellNavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  realtimeConnected: boolean;
  headerActions?: ReactNode;
  onNavigateShipment?: (shipmentId: string) => void;
  onSignOut: () => void;
  children: ReactNode;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function DashboardShell({
  portalLabel,
  appTitle,
  pageTitle,
  pageSubtitle,
  userName,
  userSubtext,
  navItems,
  activeTab,
  onSelectTab,
  realtimeConnected,
  headerActions,
  onNavigateShipment,
  onSignOut,
  children,
}: DashboardShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === 'false') {
        setDesktopSidebarOpen(false);
      }
    } catch {
      // Abaikan jika localStorage tidak tersedia
    }
  }, []);

  function toggleDesktopSidebar() {
    setDesktopSidebarOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Abaikan jika localStorage tidak tersedia
      }
      return next;
    });
  }

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeOnDesktop = () => {
      if (desktop.matches) setDrawerOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    desktop.addEventListener('change', closeOnDesktop);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      desktop.removeEventListener('change', closeOnDesktop);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [drawerOpen]);

  const initials = getInitials(userName);

  function handleSelect(id: string) {
    onSelectTab(id);
    setDrawerOpen(false);
  }

  const sidebarContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full w-64 max-w-full bg-white dark:bg-[#131c2e] text-slate-800 dark:text-slate-100">
      {/* Corporate Red Brand Header */}
      <div className="login-brand text-white px-4 py-4 flex items-center justify-between gap-2 border-b border-red-800/60 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-white/15 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Truck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider font-bold text-red-100 leading-tight truncate">
              PT SILOG
            </p>
            <p className="text-sm font-bold text-white leading-tight truncate">{portalLabel}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => (isMobile ? setDrawerOpen(false) : toggleDesktopSidebar())}
          title="Sembunyikan menu"
          aria-label="Sembunyikan menu"
          className="p-2 rounded-lg text-red-100 hover:text-white hover:bg-red-800/60 transition"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* App Title Context Strip */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#2e4161] bg-slate-50/80 dark:bg-[#1b273d]">
        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
          {appTitle}
        </p>
      </div>

      {/* Navigation */}
      <nav aria-label="Menu Utama" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Menu Navigasi
        </p>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id} aria-current={isActive ? 'page' : undefined}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-3 text-sm rounded-lg border-l-[3px] transition text-left ${
                isActive
                  ? 'border-red-600 bg-red-50 text-red-700 font-semibold dark:bg-red-950/60 dark:text-red-300 dark:border-red-500'
                  : 'border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-slate-400 dark:text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge ? (
                <span className="px-1.5 py-0.5 min-w-[20px] text-center rounded-full bg-red-600 text-white text-[10px] font-bold leading-none shrink-0">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Sidebar Footer: Profile & Logout */}
      <div className="p-3.5 border-t border-slate-200 dark:border-[#2e4161] bg-slate-50/70 dark:bg-[#1b273d] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-red-100 text-red-700 dark:bg-red-950/80 dark:text-red-300 border border-red-200 dark:border-red-800/60 flex items-center justify-center text-xs font-bold shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
              {userName}
            </p>
            {userSubtext && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {userSubtext}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="mt-3 min-h-10 w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131c2e] text-slate-700 dark:text-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 dark:hover:bg-red-950/50 dark:hover:text-red-300 transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          Keluar
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex overflow-x-clip">
      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-hidden={!desktopSidebarOpen}
        className={`hidden lg:block shrink-0 sticky top-0 h-screen overflow-hidden transition-[width] duration-200 ease-out ${
          desktopSidebarOpen
            ? 'w-64 border-r border-slate-200 dark:border-[#2e4161]'
            : 'w-0 border-r-0'
        }`}
      >
        {desktopSidebarOpen && sidebarContent(false)}
      </aside>

      {/* Mobile Drawer Backdrop */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile Slide-Over Sidebar */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Menu utama"
        className={`fixed inset-y-0 left-0 z-50 h-[100dvh] w-64 max-w-[85vw] border-r border-slate-200 dark:border-[#2e4161] shadow-2xl transform transition-transform duration-200 ease-out lg:hidden ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {drawerOpen && sidebarContent(true)}
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky White Top Bar */}
        <header className="md:sticky top-0 z-30 bg-white dark:bg-[#131c2e] border-b border-slate-200 dark:border-[#2e4161]">
          <div className={`h-[3px] w-full bg-red-600 ${desktopSidebarOpen ? 'lg:hidden' : ''}`} />
          <div className="w-full mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3 flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-2.5">
            {/* Left: Sidebar Toggle + Page Title */}
            <div className="order-1 flex items-center gap-2 sm:gap-3 min-w-0 flex-1 xl:flex-none">
              {/* Mobile drawer button */}
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Buka menu navigasi"
                className="lg:hidden p-2 -ml-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>

              {/* Desktop sidebar toggle button */}
              <button
                type="button"
                onClick={toggleDesktopSidebar}
                title={desktopSidebarOpen ? 'Sembunyikan menu samping (tampilan penuh)' : 'Tampilkan menu samping'}
                aria-label={desktopSidebarOpen ? 'Sembunyikan menu samping' : 'Tampilkan menu samping'}
                className={`hidden lg:inline-flex items-center justify-center p-2 -ml-1 rounded-lg border transition shrink-0 ${
                  desktopSidebarOpen
                    ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 dark:hover:bg-slate-700'
                    : 'border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950'
                }`}
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
                  <h1 className="text-sm sm:text-xl tracking-tight font-bold text-slate-900 dark:text-white max-w-full break-words sm:truncate">
                    {pageTitle}
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 border ${
                      realtimeConnected
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                        : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        realtimeConnected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                      }`}
                    />
                    {realtimeConnected ? 'Aktif' : 'Menghubungkan'}
                  </span>
                </div>
                {pageSubtitle && (
                  <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {pageSubtitle}
                  </p>
                )}
              </div>
            </div>

            {/* Utility buttons (Top-right on mobile, far right on xl) */}
            <div className="order-2 xl:order-3 flex items-center gap-1.5 sm:gap-2 shrink-0">
              <ThemeToggle />
              <NotificationBell onNavigateShipment={onNavigateShipment} />
            </div>

            {/* Header Actions / Filters (Second row on mobile, inline on xl) */}
            {headerActions && (
              <div className="dashboard-actions order-3 xl:order-2 w-full xl:w-auto xl:ml-auto flex flex-wrap sm:flex-nowrap items-center justify-end gap-2 text-xs sm:text-sm min-w-0">
                {headerActions}
              </div>
            )}
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
}
