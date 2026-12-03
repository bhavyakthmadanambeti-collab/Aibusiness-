import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Edit3,
  FileText,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MonitorSmartphone,
  Moon,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Store,
  Sun,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext.tsx';
import { formatInr, formatShortDate, PageRoute } from '../types/vyapaar.ts';
import { InvoiceModal, ResilientImage, RevenueBarChart } from '../components/BrandVisuals.tsx';
import { OwnerCustomersTab } from '../components/OwnerCustomersTab.tsx';
import { OwnerDevicesTab } from '../components/OwnerDevicesTab.tsx';

type OwnerTab =
  | 'dashboard'
  | 'payments'
  | 'products'
  | 'orders'
  | 'customers'
  | 'devices'
  | 'security';

interface OwnerSessionInfo {
  id: number;
  username: string;
  fullName: string;
  mustChangePassword: boolean;
}

export const OwnerPortalPage: React.FC<{ onNavigate: (page: PageRoute) => void }> = ({
  onNavigate,
}) => {
  const { theme, toggleTheme } = useTheme();
  // Token kept strictly in React memory (never localStorage)
  const tokenRef = useRef<string | null>(null);
  const [owner, setOwner] = useState<OwnerSessionInfo | null>(null);
  const [ownerBusiness, setOwnerBusiness] = useState<any>(null);
  const [merchantUpiId, setMerchantUpiId] = useState('9030957387@axl');
  const [activeTab, setActiveTab] = useState<OwnerTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Login State
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Data States
  const [dashboard, setDashboard] = useState<any>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [payFilter, setPayFilter] = useState('all');
  const [products, setProducts] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [securityData, setSecurityData] = useState<{ loginHistory: any[]; activityLogs: any[] }>({
    loginHistory: [],
    activityLogs: [],
  });
  const [loading, setLoading] = useState(false);

  // Payment Verify / Refund Modals
  const [verifyTarget, setVerifyTarget] = useState<any>(null);
  const [utrConfirm, setUtrConfirm] = useState('');
  const [refundTarget, setRefundTarget] = useState<any>(null);
  const [refundNote, setRefundNote] = useState('');

  // Product Modal
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<any>(null);
  const [prodForm, setProdForm] = useState({
    sku: '',
    name: '',
    category: 'Jewellery',
    customCategory: '',
    description: '',
    priceInr: '',
    stockQuantity: '10',
    imageUrl: '',
    isAvailableOnStorefront: true,
  });

  // Invoice Modal
  const [invoiceOrder, setInvoiceOrder] = useState<any>(null);

  // Credential Change Form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const ownerFetch = useCallback(async <T = any,>(url: string, init: RequestInit = {}): Promise<T> => {
    const headers = new Headers(init.headers || {});
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (tokenRef.current) {
      headers.set('Authorization', `Bearer ${tokenRef.current}`);
    }
    const res = await fetch(url, { ...init, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data as T;
  }, []);

  const loadTabData = useCallback(
    async (tab: OwnerTab) => {
      if (!tokenRef.current) return;
      setLoading(true);
      setError('');
      try {
        if (tab === 'dashboard') {
          const d = await ownerFetch('/api/owner/dashboard');
          setDashboard(d);
          if (d.business) setOwnerBusiness(d.business);
          if (d.merchantUpiId) setMerchantUpiId(d.merchantUpiId);
        } else if (tab === 'payments') {
          const p = await ownerFetch(`/api/owner/payments?status=${payFilter}`);
          setPayments(p.payments || []);
        } else if (tab === 'products') {
          const pr = await ownerFetch('/api/owner/products');
          setProducts(pr.products || []);
        } else if (tab === 'orders') {
          const ord = await ownerFetch('/api/owner/orders');
          setOrders(ord.orders || []);
        } else if (tab === 'security') {
          const sec = await ownerFetch('/api/owner/security');
          setSecurityData(sec);
        }
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [ownerFetch, payFilter],
  );

  useEffect(() => {
    if (owner) {
      loadTabData(activeTab);
    }
  }, [owner, activeTab, loadTabData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    setError('');
    try {
      const res = await fetch('/api/owner/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUser, password: loginPass }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid owner credentials.');
      tokenRef.current = data.token;
      setOwner(data.owner);
      if (data.merchantUpiId) setMerchantUpiId(data.merchantUpiId);
      setLoginPass('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await ownerFetch('/api/owner/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    tokenRef.current = null;
    setOwner(null);
    setDashboard(null);
  };

  const handleVerifyPayment = async (action: 'mark_paid' | 'mark_failed') => {
    if (!verifyTarget) return;
    setError('');
    setNotice('');
    try {
      await ownerFetch(`/api/owner/payments/${verifyTarget.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          utrReference: action === 'mark_paid' ? utrConfirm : undefined,
        }),
      });
      setNotice(
        action === 'mark_paid'
          ? `Payment for ${verifyTarget.orderNumber} verified and marked Paid.`
          : `Payment for ${verifyTarget.orderNumber} marked Failed.`,
      );
      setVerifyTarget(null);
      setUtrConfirm('');
      await loadTabData('payments');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRefundPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setError('');
    setNotice('');
    try {
      await ownerFetch(`/api/owner/payments/${refundTarget.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ refundNote }),
      });
      setNotice(`Refund recorded for ${refundTarget.orderNumber}.`);
      setRefundTarget(null);
      setRefundNote('');
      await loadTabData('payments');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openCreateProduct = () => {
    setEditingProd(null);
    setProdForm({
      sku: `VYP-${Math.floor(1000 + Math.random() * 9000)}`,
      name: '',
      category: 'Jewellery',
      customCategory: '',
      description: '',
      priceInr: '',
      stockQuantity: '10',
      imageUrl: '',
      isAvailableOnStorefront: true,
    });
    setProdModalOpen(true);
  };

  const openEditProduct = (p: any) => {
    setEditingProd(p);
    setProdForm({
      sku: p.sku,
      name: p.name,
      category: p.category,
      customCategory: '',
      description: p.description || '',
      priceInr: String(p.priceInr),
      stockQuantity: String(p.stockQuantity),
      imageUrl: p.imageUrl || '',
      isAvailableOnStorefront: Boolean(p.isAvailableOnStorefront),
    });
    setProdModalOpen(true);
  };

  const handleProdImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      setError('Image must be under 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProdForm((f) => ({ ...f, imageUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const resolvedCategory =
      prodForm.category === '__custom__' && prodForm.customCategory.trim()
        ? prodForm.customCategory.trim()
        : prodForm.category;

    try {
      const payload = {
        sku: prodForm.sku,
        name: prodForm.name,
        category: resolvedCategory,
        description: prodForm.description,
        priceInr: Number(prodForm.priceInr),
        stockQuantity: Number(prodForm.stockQuantity),
        imageUrl: prodForm.imageUrl,
        isAvailableOnStorefront: prodForm.isAvailableOnStorefront,
      };
      if (editingProd) {
        await ownerFetch(`/api/owner/products/${editingProd.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await ownerFetch('/api/owner/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setProdModalOpen(false);
      setNotice('Product saved and synced with customer website.');
      await loadTabData('products');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const toggleProductAvailability = async (p: any) => {
    try {
      await ownerFetch(`/api/owner/products/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isAvailableOnStorefront: !p.isAvailableOnStorefront }),
      });
      await loadTabData('products');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const deleteProduct = async (id: number) => {
    try {
      await ownerFetch(`/api/owner/products/${id}`, { method: 'DELETE' });
      await loadTabData('products');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const updateOrderStatus = async (orderId: number, status: string, trackingCode?: string) => {
    try {
      await ownerFetch(`/api/owner/orders/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, ...(trackingCode !== undefined ? { trackingCode } : {}) }),
      });
      await loadTabData('orders');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleChangeCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await ownerFetch<{ token: string; owner: OwnerSessionInfo; message: string }>(
        '/api/owner/change-credentials',
        {
          method: 'POST',
          body: JSON.stringify({
            currentPassword,
            newUsername: newUsername.trim() || undefined,
            newPassword: newPassword || undefined,
          }),
        },
      );
      tokenRef.current = res.token;
      setOwner(res.owner);
      setCurrentPassword('');
      setNewUsername('');
      setNewPassword('');
      setNotice(res.message);
      await loadTabData('security');
    } catch (err: any) {
      setError(err.message);
    }
  };

  // ========================================================================
  // OWNER LOGIN GATE
  // ========================================================================
  if (!owner) {
    return (
      <div className="min-h-screen bg-[#FDFBF7] dark:bg-[#120D0F] text-[#1C1618] dark:text-[#F6F1EC] flex flex-col justify-center px-6 py-12">
        <div className="max-w-md w-full mx-auto bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-8">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2 text-[#681B32] dark:text-[#F3B7C7]">
              <Lock className="w-4 h-4" />
              <span className="text-xs font-semibold">Protected Store Owner Portal</span>
            </div>
            <button
              onClick={() => onNavigate('home')}
              className="text-xs text-[#6B5B61] hover:text-[#681B32] cursor-pointer"
            >
              Back to Website
            </button>
          </div>

          <h1 className="text-2xl font-display font-bold">Owner Portal Sign In</h1>
          <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-1 leading-relaxed">
            Authorized access for VyapaarOS sales, UPI payment verification ({merchantUpiId}),
            catalog control, and order fulfillment.
          </p>

          {error && (
            <div className="mt-4 p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium mb-1.5">Owner Username</label>
              <input
                required
                autoComplete="username"
                value={loginUser}
                onChange={(e) => setLoginUser(e.target.value)}
                placeholder="Enter owner username"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Password</label>
              <input
                required
                type="password"
                autoComplete="current-password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
              />
            </div>
            <button
              disabled={loginBusy}
              type="submit"
              className="w-full py-2.5 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] disabled:opacity-60 cursor-pointer"
            >
              {loginBusy ? 'Verifying...' : 'Sign In to Owner Portal'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const m = dashboard?.metrics;

  const ownerNav: Array<{ id: OwnerTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'payments', label: 'UPI Payments', icon: CreditCard },
    { id: 'products', label: 'Products', icon: Package },
    { id: 'orders', label: 'Orders', icon: ClipboardList },
    { id: 'customers', label: 'Customer Management', icon: Users },
    { id: 'devices', label: 'Device Activity', icon: MonitorSmartphone },
    { id: 'security', label: 'Security & Settings', icon: ShieldCheck },
  ];

  const activeNavLabel = ownerNav.find((n) => n.id === activeTab)?.label || 'Owner Portal';

  const selectOwnerTab = (tab: OwnerTab) => {
    setActiveTab(tab);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#FDFBF7] dark:bg-[#120D0F] text-[#1C1618] dark:text-[#F6F1EC] flex">
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col justify-between border-r border-[#E6DDD5] dark:border-[#2E2328] bg-[#FAF6F1] dark:bg-[#171114] p-4 sticky top-0 h-screen no-print">
        <div>
          <div className="px-2.5 py-2 mb-6">
            <div className="text-lg font-display font-bold text-[#681B32] dark:text-[#F3B7C7]">
              VyapaarOS Owner
            </div>
            <div className="text-[11px] font-mono text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5 truncate">
              UPI: {merchantUpiId}
            </div>
          </div>

          <nav className="space-y-1">
            {ownerNav.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => selectOwnerTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors text-left cursor-pointer ${
                    active
                      ? 'bg-[#681B32] text-white'
                      : 'text-[#4F4146] dark:text-[#C5B5BB] hover:bg-[#EFE7DE] dark:hover:bg-[#231A1E]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-[#E6DDD5] dark:border-[#2E2328] space-y-1.5">
          <button
            onClick={() => onNavigate('shop')}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] hover:border-[#681B32] cursor-pointer"
          >
            <Store className="w-3.5 h-3.5" />
            <span>View Storefront</span>
          </button>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Mobile & Tablet Slide-Over Sidebar Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#FAF6F1] dark:bg-[#171114] border-r border-[#E6DDD5] dark:border-[#2E2328] h-full p-4 flex flex-col justify-between overflow-y-auto">
            <div>
              <div className="flex items-center justify-between px-2 py-2 mb-5">
                <div>
                  <div className="text-lg font-display font-bold text-[#681B32] dark:text-[#F3B7C7]">
                    VyapaarOS Owner
                  </div>
                  <div className="text-[11px] font-mono text-[#6B5B61]">UPI: {merchantUpiId}</div>
                </div>
                <button
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Close owner navigation"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1">
                {ownerNav.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => selectOwnerTab(item.id)}
                      className={`w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-left cursor-pointer ${
                        active
                          ? 'bg-[#681B32] text-white font-semibold'
                          : 'text-[#4F4146] dark:text-[#C5B5BB] hover:bg-[#EFE7DE] dark:hover:bg-[#231A1E]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="pt-4 border-t border-[#E6DDD5] dark:border-[#2E2328] space-y-2">
              <button
                onClick={() => {
                  setSidebarOpen(false);
                  onNavigate('shop');
                }}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B]"
              >
                <Store className="w-4 h-4" />
                <span>View Storefront</span>
              </button>
              <button
                onClick={handleLogout}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#181114]/95 backdrop-blur-xs border-b border-[#E6DDD5] dark:border-[#2E2328] px-4 sm:px-6 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              aria-label="Open owner menu"
              className="lg:hidden min-w-[42px] min-h-[42px] flex items-center justify-center rounded-lg border border-[#E6DDD5] dark:border-[#2E2328] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-semibold truncate">{activeNavLabel}</div>
              <div className="text-[11px] font-mono text-[#6B5B61] dark:text-[#B7A6AC] truncate">
                {owner.fullName} · {merchantUpiId}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#E6DDD5] dark:border-[#2E2328] cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <button
              onClick={() => onNavigate('shop')}
              className="hidden sm:inline-flex min-h-[40px] items-center px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer whitespace-nowrap"
            >
              View Storefront
            </button>
            <button
              onClick={handleLogout}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#681B32] text-white cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
          {owner.mustChangePassword && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Temporary owner password active.</span> Change your temporary
                  password before deploying to production.
                </div>
              </div>
              <button
                onClick={() => setActiveTab('security')}
                className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-700 text-white hover:bg-amber-800 whitespace-nowrap self-start cursor-pointer"
              >
                Change Password Now
              </button>
            </div>
          )}

          {notice && (
            <div className="p-3 rounded-lg text-xs bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
              {notice}
            </div>
          )}
          {error && (
            <div className="p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* 1. OWNER DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl sm:text-2xl font-display font-bold">Owner Financial Dashboard</h1>
                  <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
                    Live website sales, UPI reconciliation totals ({merchantUpiId}), and revenue cadence.
                  </p>
                </div>
                <button
                  onClick={() => loadTabData('dashboard')}
                  className="min-h-[40px] self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh
                </button>
              </div>

              {loading || !m ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-28 rounded-xl bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] animate-pulse" />
                  ))}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    {[
                      { label: 'Total Website Sales', val: formatInr(m.totalWebsiteSalesInr), sub: `${m.totalOrders} total orders` },
                      { label: 'Received Payments (Paid)', val: formatInr(m.totalReceivedPaymentsInr), sub: `${m.receivedCount} verified txns` },
                      { label: 'Pending UPI Verification', val: formatInr(m.pendingPaymentsInr), sub: `${m.pendingCount} awaiting check` },
                      { label: 'Failed & Refunded', val: formatInr(m.failedPaymentsInr + m.refundedPaymentsInr), sub: `${m.failedCount} failed · ${m.refundedCount} refunded` },
                      { label: 'Daily Revenue (24h)', val: formatInr(m.dailyRevenueInr), sub: 'Last 24 hours' },
                      { label: 'Monthly Revenue (30d)', val: formatInr(m.monthlyRevenueInr), sub: 'Last 30 days' },
                      { label: 'Annual Revenue (12m)', val: formatInr(m.annualRevenueInr), sub: 'Trailing 365 days' },
                      { label: 'Catalog & Customers', val: `${m.totalProducts} SKUs`, sub: `${m.totalCustomers} registered buyers` },
                    ].map((k) => (
                      <div key={k.label} className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4 sm:p-5">
                        <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">{k.label}</div>
                        <div className="text-xl sm:text-2xl font-mono font-bold tabular-nums mt-1.5">{k.val}</div>
                        <div className="text-xs text-[#681B32] dark:text-[#F3B7C7] mt-1 font-mono tabular-nums">{k.sub}</div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <RevenueBarChart
                      data={dashboard.dailySeries || []}
                      title="Daily Website Revenue"
                      subtitle="Last 7 days INR sales"
                    />
                    <RevenueBarChart
                      data={dashboard.monthlySeries || []}
                      title="Monthly Revenue Trajectory"
                      subtitle="6-month INR performance"
                    />
                  </div>

                  <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4 sm:p-6">
                    <h2 className="text-base font-semibold mb-4">Recent Website & UPI Transactions</h2>
                    <div className="md:hidden space-y-2.5">
                      {(dashboard.recentTransactions || []).map((tx: any) => (
                        <div key={tx.id} className="p-3 rounded-lg bg-[#FAF6F1] dark:bg-[#140E11] border border-[#E6DDD5] dark:border-[#2E2328] text-xs space-y-1">
                          <div className="flex justify-between font-mono">
                            <span className="font-semibold">{tx.orderNumber}</span>
                            <span className="font-bold">{formatInr(tx.totalInr)}</span>
                          </div>
                          <div>{tx.customerName} · {tx.customerPhone}</div>
                          <div className="flex justify-between text-[#6B5B61] font-mono">
                            <span>UTR: {tx.utrReference || '—'}</span>
                            <span className="capitalize font-semibold">{tx.paymentStatus}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61]">
                            <th className="text-left py-2 font-medium">Order #</th>
                            <th className="text-left py-2 font-medium">Customer</th>
                            <th className="text-left py-2 font-medium">Merchant UPI</th>
                            <th className="text-left py-2 font-medium">UTR Reference</th>
                            <th className="text-left py-2 font-medium">Payment Status</th>
                            <th className="text-right py-2 font-medium">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
                          {(dashboard.recentTransactions || []).map((tx: any) => (
                            <tr key={tx.id}>
                              <td className="py-3 font-mono text-xs font-semibold">{tx.orderNumber}</td>
                              <td className="py-3 text-xs">{tx.customerName} · {tx.customerPhone}</td>
                              <td className="py-3 font-mono text-xs">{tx.merchantUpiId}</td>
                              <td className="py-3 font-mono text-xs">{tx.utrReference || '—'}</td>
                              <td className="py-3 text-xs capitalize font-semibold">{tx.paymentStatus}</td>
                              <td className="py-3 text-right font-mono font-semibold tabular-nums">
                                {formatInr(tx.totalInr)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

        {/* 2. OWNER PAYMENT MANAGEMENT */}
        {activeTab === 'payments' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-xl sm:text-2xl font-display font-bold">UPI Payment Verification & Ledger</h1>
                <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
                  Reconcile incoming transfers to <span className="font-mono font-semibold">{merchantUpiId}</span>, confirm UTR references, and record refunds.
                </p>
              </div>
              <div className="flex gap-1 p-1 bg-[#F2EAE2] dark:bg-[#22191D] rounded-lg self-start overflow-x-auto max-w-full">
                {['all', 'pending', 'paid', 'failed', 'refunded'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setPayFilter(st)}
                    className={`min-h-[34px] px-3 py-1 text-xs font-semibold capitalize rounded-md cursor-pointer whitespace-nowrap ${
                      payFilter === st ? 'bg-white dark:bg-[#140E11] text-[#1C1618] dark:text-white' : 'text-[#6B5B61]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4 sm:p-6">
              {/* Mobile Payment Cards */}
              <div className="md:hidden space-y-3">
                {payments.map((p) => (
                  <div key={p.id} className="p-3.5 rounded-xl bg-[#FAF6F1] dark:bg-[#140E11] border border-[#E6DDD5] dark:border-[#2E2328] space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono font-semibold">{p.orderNumber}</div>
                        <div className="text-[11px] text-[#6B5B61]">{formatShortDate(p.createdAt)}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-bold tabular-nums">{formatInr(p.amountInr)}</div>
                        <div
                          className={`capitalize font-semibold ${
                            p.paymentStatus === 'paid'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : p.paymentStatus === 'pending'
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-red-700 dark:text-red-300'
                          }`}
                        >
                          {p.paymentStatus}
                        </div>
                      </div>
                    </div>
                    <div>{p.customerName} · <span className="font-mono">{p.customerPhone}</span></div>
                    <div className="text-[#6B5B61] truncate">{p.productsSummary || '—'}</div>
                    <div className="font-mono text-[11px] text-[#6B5B61]">
                      {p.utrReference
                        ? `Verified: ${p.utrReference}`
                        : p.customerSubmittedUtr
                          ? `Submitted UTR: ${p.customerSubmittedUtr}`
                          : 'Awaiting UTR'}
                    </div>
                    <div className="pt-1 flex justify-end gap-2">
                      {(p.paymentStatus === 'pending' || p.paymentStatus === 'failed') && (
                        <button
                          onClick={() => {
                            setVerifyTarget(p);
                            setUtrConfirm(p.customerSubmittedUtr || '');
                          }}
                          className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded bg-[#681B32] text-white cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Verify
                        </button>
                      )}
                      {p.paymentStatus === 'paid' && (
                        <button
                          onClick={() => {
                            setRefundTarget(p);
                            setRefundNote('');
                          }}
                          className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Refund
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61]">
                      <th className="text-left py-2.5 font-medium">Order & Date</th>
                      <th className="text-left py-2.5 font-medium">Customer</th>
                      <th className="text-left py-2.5 font-medium">Products</th>
                      <th className="text-left py-2.5 font-medium">Merchant UPI & UTR</th>
                      <th className="text-left py-2.5 font-medium">Status</th>
                      <th className="text-right py-2.5 font-medium">Amount</th>
                      <th className="text-right py-2.5 font-medium">Verification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3">
                          <div className="font-mono text-xs font-semibold">{p.orderNumber}</div>
                          <div className="text-[11px] text-[#6B5B61]">{formatShortDate(p.createdAt)}</div>
                        </td>
                        <td className="py-3 text-xs">
                          <div className="font-medium">{p.customerName}</div>
                          <div className="font-mono text-[#6B5B61]">{p.customerPhone}</div>
                        </td>
                        <td className="py-3 text-xs max-w-[200px] truncate">{p.productsSummary || '—'}</td>
                        <td className="py-3 font-mono text-xs">
                          <div>{p.merchantUpiId}</div>
                          <div className="text-[11px] text-[#6B5B61]">
                            {p.utrReference
                              ? `Verified: ${p.utrReference}`
                              : p.customerSubmittedUtr
                                ? `Submitted UTR: ${p.customerSubmittedUtr}`
                                : 'Awaiting UTR'}
                          </div>
                        </td>
                        <td className="py-3 text-xs capitalize font-semibold">
                          <span
                            className={
                              p.paymentStatus === 'paid'
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : p.paymentStatus === 'pending'
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-red-700 dark:text-red-300'
                            }
                          >
                            {p.paymentStatus}
                          </span>
                        </td>
                        <td className="py-3 text-right font-mono font-semibold tabular-nums">
                          {formatInr(p.amountInr)}
                        </td>
                        <td className="py-3 text-right space-x-2 whitespace-nowrap">
                          {(p.paymentStatus === 'pending' || p.paymentStatus === 'failed') && (
                            <button
                              onClick={() => {
                                setVerifyTarget(p);
                                setUtrConfirm(p.customerSubmittedUtr || '');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-[#681B32] text-white cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Verify
                            </button>
                          )}
                          {p.paymentStatus === 'paid' && (
                            <button
                              onClick={() => {
                                setRefundTarget(p);
                                setRefundNote('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Refund
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 3. OWNER PRODUCT MANAGEMENT */}
        {activeTab === 'products' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-display font-bold">Storefront Product Control</h1>
                <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
                  All changes sync immediately to the public Customer Website.
                </p>
              </div>
              <button
                onClick={openCreateProduct}
                className="min-h-[42px] self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Product
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
              {products.map((p) => (
                <div key={p.id} className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl overflow-hidden flex flex-col justify-between">
                  <div>
                    <div className="aspect-[4/3] w-full overflow-hidden border-b border-[#E6DDD5] dark:border-[#2E2328]">
                      <ResilientImage src={p.imageUrl} alt={p.name} fallbackLabel={p.category} className="w-full h-full object-cover" />
                    </div>
                    <div className="p-5">
                      <div className="text-xs font-mono text-[#6B5B61]">{p.sku} · {p.category}</div>
                      <h3 className="font-semibold text-base mt-1">{p.name}</h3>
                      <p className="text-xs text-[#6B5B61] mt-1 line-clamp-2">{p.description}</p>
                    </div>
                  </div>
                  <div className="px-5 pb-5 pt-3 border-t border-[#F0E8E1] dark:border-[#271D21] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-[#681B32] dark:text-[#F3B7C7] tabular-nums">
                        {formatInr(p.priceInr)}
                      </span>
                      <span className="text-xs font-mono tabular-nums">Stock: {p.stockQuantity}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        onClick={() => toggleProductAvailability(p)}
                        className={`text-xs font-semibold underline underline-offset-4 cursor-pointer ${
                          p.isAvailableOnStorefront ? 'text-emerald-700 dark:text-emerald-300' : 'text-[#6B5B61]'
                        }`}
                      >
                        {p.isAvailableOnStorefront ? 'Visible on Storefront' : 'Hidden from Storefront'}
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => openEditProduct(p)} className="p-1.5 rounded border border-[#E6DDD5] dark:border-[#2E2328] cursor-pointer">
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => deleteProduct(p.id)} className="p-1.5 rounded border border-[#E6DDD5] dark:border-[#2E2328] text-red-600 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. OWNER ORDER MANAGEMENT */}
        {activeTab === 'orders' && (
          <div className="space-y-6">
            <h1 className="text-xl sm:text-2xl font-display font-bold">Order Fulfillment & Invoices</h1>
            <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4 sm:p-6">
              {/* Mobile Order Cards */}
              <div className="md:hidden space-y-3">
                {orders.map((ord) => (
                  <div key={ord.id} className="p-3.5 rounded-xl bg-[#FAF6F1] dark:bg-[#140E11] border border-[#E6DDD5] dark:border-[#2E2328] space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <div>
                        <div className="font-mono font-semibold">{ord.orderNumber}</div>
                        <div className="text-[11px] text-[#6B5B61]">{formatShortDate(ord.createdAt)}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-bold tabular-nums">{formatInr(ord.totalInr)}</div>
                        <div className="capitalize font-semibold">{ord.upiPayment?.paymentStatus || ord.paymentStatus}</div>
                      </div>
                    </div>
                    <div>{ord.customerName} ({ord.customerPhone})</div>
                    <div className="text-[#6B5B61] truncate">{ord.deliveryAddress || 'Counter'}</div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <select
                        value={ord.status}
                        onChange={(e) => updateOrderStatus(ord.id, e.target.value)}
                        className="min-h-[38px] px-2.5 py-1 text-xs rounded border border-[#DDD1C7] dark:border-[#34262B] bg-white dark:bg-[#1B1417] capitalize"
                      >
                        <option value="pending">pending</option>
                        <option value="confirmed">confirmed</option>
                        <option value="packed">packed</option>
                        <option value="shipped">shipped</option>
                        <option value="delivered">delivered</option>
                        <option value="cancelled">cancelled</option>
                      </select>
                      <button
                        onClick={() => setInvoiceOrder(ord)}
                        className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1 text-xs font-medium rounded border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Invoice
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61]">
                      <th className="text-left py-2.5 font-medium">Order #</th>
                      <th className="text-left py-2.5 font-medium">Customer & Delivery</th>
                      <th className="text-left py-2.5 font-medium">Payment</th>
                      <th className="text-left py-2.5 font-medium">Fulfillment Stage</th>
                      <th className="text-right py-2.5 font-medium">Total</th>
                      <th className="text-right py-2.5 font-medium">Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
                    {orders.map((ord) => (
                      <tr key={ord.id}>
                        <td className="py-3">
                          <div className="font-mono text-xs font-semibold">{ord.orderNumber}</div>
                          <div className="text-[11px] text-[#6B5B61]">{formatShortDate(ord.createdAt)}</div>
                        </td>
                        <td className="py-3 text-xs">
                          <div className="font-medium">{ord.customerName} ({ord.customerPhone})</div>
                          <div className="text-[#6B5B61] max-w-xs truncate">{ord.deliveryAddress || 'Counter'}</div>
                        </td>
                        <td className="py-3 text-xs capitalize font-semibold">
                          {ord.upiPayment?.paymentStatus || ord.paymentStatus}
                        </td>
                        <td className="py-3">
                          <select
                            value={ord.status}
                            onChange={(e) => updateOrderStatus(ord.id, e.target.value)}
                            className="px-2.5 py-1 text-xs rounded border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] capitalize"
                          >
                            <option value="pending">pending</option>
                            <option value="confirmed">confirmed</option>
                            <option value="packed">packed</option>
                            <option value="shipped">shipped</option>
                            <option value="delivered">delivered</option>
                            <option value="cancelled">cancelled</option>
                          </select>
                        </td>
                        <td className="py-3 text-right font-mono font-semibold tabular-nums">
                          {formatInr(ord.totalInr)}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            onClick={() => setInvoiceOrder(ord)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Invoice
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 5. OWNER CUSTOMER MANAGEMENT */}
        {activeTab === 'customers' && (
          <OwnerCustomersTab
            ownerFetch={ownerFetch}
            getOwnerToken={() => tokenRef.current}
          />
        )}

        {/* 6. OWNER DEVICE ACTIVITY */}
        {activeTab === 'devices' && <OwnerDevicesTab ownerFetch={ownerFetch} />}

        {/* 6. OWNER ACCOUNT SETTINGS & SECURITY LOGS */}
        {activeTab === 'security' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleChangeCredentials}
              className="lg:col-span-5 bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6 space-y-4 self-start"
            >
              <h2 className="text-lg font-display font-bold">Owner Account Security</h2>
              <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                Signed in as <span className="font-mono font-semibold">{owner.username}</span>. Passwords are stored with salted scrypt hashing.
              </p>
              <div>
                <label className="block text-xs font-medium mb-1">Current Password *</label>
                <input
                  required
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">New Username (Optional)</label>
                <input
                  minLength={3}
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Leave blank to keep current"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">New Password (8+ chars)</label>
                <input
                  minLength={8}
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Strong replacement password"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] cursor-pointer"
              >
                Update Owner Credentials
              </button>
            </form>

            <div className="lg:col-span-7 space-y-6">
              <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
                <h2 className="text-base font-semibold mb-3">Owner Login History</h2>
                <div className="divide-y divide-[#F0E8E1] dark:divide-[#271D21] max-h-56 overflow-y-auto text-xs">
                  {securityData.loginHistory.map((h) => (
                    <div key={h.id} className="py-2.5 flex justify-between gap-4">
                      <div>
                        <span className="font-mono font-semibold">{h.username}</span> ·{' '}
                        <span className={h.status === 'failed' ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-300'}>
                          {h.status}
                        </span>
                      </div>
                      <div className="text-[#6B5B61] font-mono">{formatShortDate(h.createdAt)}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
                <h2 className="text-base font-semibold mb-3">Owner Activity Audit Log</h2>
                <div className="divide-y divide-[#F0E8E1] dark:divide-[#271D21] max-h-64 overflow-y-auto text-xs">
                  {securityData.activityLogs.map((a) => (
                    <div key={a.id} className="py-2.5">
                      <div className="font-mono font-semibold">{a.action}</div>
                      <div className="text-[#6B5B61]">
                        {a.details || a.resourceType} · {a.actorEmail} · {formatShortDate(a.createdAt)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
        </main>
      </div>

      {/* Verify Pending Payment Modal */}
      {verifyTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-display font-bold">Verify UPI Payment</h3>
              <button onClick={() => setVerifyTarget(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="text-xs space-y-1 text-[#524449] dark:text-[#CBBBC1]">
              <div>Order: <span className="font-mono font-semibold">{verifyTarget.orderNumber}</span></div>
              <div>Customer: {verifyTarget.customerName} ({verifyTarget.customerPhone})</div>
              <div>Expected Credit to {verifyTarget.merchantUpiId}: <span className="font-mono font-bold">{formatInr(verifyTarget.amountInr)}</span></div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Bank Statement / UPI UTR Reference (Required to Confirm Paid)</label>
              <input
                value={utrConfirm}
                onChange={(e) => setUtrConfirm(e.target.value)}
                placeholder="12-digit UTR from bank/UPI app"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => handleVerifyPayment('mark_failed')}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-red-300 text-red-700 cursor-pointer"
              >
                Mark Failed
              </button>
              <button
                onClick={() => handleVerifyPayment('mark_paid')}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white cursor-pointer"
              >
                Confirm Payment Received
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Refund Modal */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleRefundPayment} className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-display font-bold">Record UPI Refund</h3>
              <button type="button" onClick={() => setRefundTarget(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-[#6B5B61]">
              Refunding {formatInr(refundTarget.amountInr)} for {refundTarget.orderNumber}.
            </p>
            <input
              required
              minLength={3}
              value={refundNote}
              onChange={(e) => setRefundNote(e.target.value)}
              placeholder="Refund UTR / Reason"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRefundTarget(null)} className="px-3 py-2 text-xs rounded-lg border border-[#DDD1C7] cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white cursor-pointer">
                Record Refund
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {prodModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveProduct} className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-display font-bold">{editingProd ? 'Edit Product' : 'Add Storefront Product'}</h3>
              <button type="button" onClick={() => setProdModalOpen(false)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input required value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} placeholder="Product Name *" className="min-h-[42px] px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]" />
              <input required value={prodForm.sku} onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })} placeholder="SKU *" className="min-h-[42px] px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select value={prodForm.category} onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })} className="min-h-[42px] px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]">
                <option value="Jewellery">Jewellery</option>
                <option value="Clothing">Clothing</option>
                <option value="Electronics">Electronics</option>
                <option value="Grocery">Grocery</option>
                <option value="Wholesale">Wholesale</option>
                <option value="__custom__">+ New Category</option>
              </select>
              <input required type="number" min="0" value={prodForm.priceInr} onChange={(e) => setProdForm({ ...prodForm, priceInr: e.target.value })} placeholder="Price INR *" className="min-h-[42px] px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]" />
              <input required type="number" min="0" value={prodForm.stockQuantity} onChange={(e) => setProdForm({ ...prodForm, stockQuantity: e.target.value })} placeholder="Stock *" className="min-h-[42px] px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]" />
            </div>
            {prodForm.category === '__custom__' && (
              <input required value={prodForm.customCategory} onChange={(e) => setProdForm({ ...prodForm, customCategory: e.target.value })} placeholder="New Category Name" className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]" />
            )}
            <textarea rows={3} value={prodForm.description} onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })} placeholder="Product description" className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]" />
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <label className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload Image
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleProdImageUpload} className="hidden" />
              </label>
              <input value={prodForm.imageUrl} onChange={(e) => setProdForm({ ...prodForm, imageUrl: e.target.value })} placeholder="Or https:// image URL" className="flex-1 min-h-[42px] px-3 py-2 text-xs rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]" />
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={prodForm.isAvailableOnStorefront} onChange={(e) => setProdForm({ ...prodForm, isAvailableOnStorefront: e.target.checked })} className="accent-[#681B32]" />
              <span>Available on customer website</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setProdModalOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-[#DDD1C7] cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white cursor-pointer">Save Product</button>
            </div>
          </form>
        </div>
      )}

      {invoiceOrder && (
        <InvoiceModal
          order={invoiceOrder}
          business={ownerBusiness}
          onClose={() => setInvoiceOrder(null)}
        />
      )}
    </div>
  );
};
