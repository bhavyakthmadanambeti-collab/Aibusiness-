import React, { useState } from 'react';
import {
  BarChart3,
  Boxes,
  Bot,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { PageRoute } from '../types/vyapaar.ts';

const NAV_ITEMS: Array<{ id: PageRoute; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'orders', label: 'Orders & Invoices', icon: ShoppingBag },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'analytics', label: 'Sales Analytics', icon: BarChart3 },
  { id: 'assistant', label: 'AI Assistant', icon: Bot },
  { id: 'subscription', label: 'Subscription', icon: CreditCard },
  { id: 'settings', label: 'Account Settings', icon: Settings },
  { id: 'admin', label: 'Owner Admin', icon: ShieldCheck },
];

export const WorkspaceLayout: React.FC<{
  currentPage: PageRoute;
  onNavigate: (page: PageRoute) => void;
  children: React.ReactNode;
}> = ({ currentPage, onNavigate, children }) => {
  const { user, business, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const currentLabel = NAV_ITEMS.find((n) => n.id === currentPage)?.label || 'Workspace';

  const handleNav = (id: PageRoute) => {
    onNavigate(id);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#FDFBF7] dark:bg-[#120D0F] text-[#1C1618] dark:text-[#F6F1EC]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 bg-white dark:bg-[#181114] border-r border-[#E6DDD5] dark:border-[#2E2328] flex flex-col transition-transform duration-200 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-[#E6DDD5] dark:border-[#2E2328]">
          <button
            onClick={() => handleNav('home')}
            className="text-lg font-display font-bold text-[#681B32] dark:text-[#F3B7C7] whitespace-nowrap cursor-pointer"
          >
            VyapaarOS
          </button>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-md hover:bg-[#F4ECE6] dark:hover:bg-[#271C20]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-3 border-b border-[#E6DDD5] dark:border-[#2E2328]">
          <div className="text-xs font-semibold truncate">{business?.name || 'My Business'}</div>
          <div className="text-[11px] text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5 truncate">
            {business?.category || 'Retail'} · {business?.subscriptionPlan || 'FREE'}
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = currentPage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#681B32] text-white'
                    : 'text-[#524449] dark:text-[#CBBBC1] hover:bg-[#F6EFE8] dark:hover:bg-[#241A1E]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E6DDD5] dark:border-[#2E2328] space-y-1">
          <button
            onClick={toggleTheme}
            className="w-full flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-lg text-[#524449] dark:text-[#CBBBC1] hover:bg-[#F6EFE8] dark:hover:bg-[#241A1E] cursor-pointer"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
          </button>
          <button
            onClick={async () => {
              await logout();
              onNavigate('home');
            }}
            className="w-full flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-lg text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-6 bg-white/90 dark:bg-[#181114]/90 backdrop-blur-xs border-b border-[#E6DDD5] dark:border-[#2E2328] flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-lg border border-[#E6DDD5] dark:border-[#2E2328]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm text-[#6B5B61] dark:text-[#B7A6AC] truncate">
              <span>{business?.name || 'Workspace'}</span>
              <span className="mx-2">/</span>
              <span className="font-semibold text-[#1C1618] dark:text-[#F6F1EC]">{currentLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
              {user?.fullName} · {user?.email}
            </span>
            <button
              onClick={() => handleNav('orders')}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] whitespace-nowrap cursor-pointer"
            >
              New Order
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
