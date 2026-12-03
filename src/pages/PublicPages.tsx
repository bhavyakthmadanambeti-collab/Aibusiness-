import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useCustomerAuth } from '../context/CustomerAuthContext.tsx';
import { PageRoute } from '../types/vyapaar.ts';
import { ResilientImage } from '../components/BrandVisuals.tsx';

const HERO_IMG = '/src/assets/images/hero_vyapaaros_showcase_1796269512470.jpg';
const ABOUT_IMG = '/src/assets/images/about_indian_retail_founders_1796269512266.jpg';
const AVATAR_IMG = '/assets/aistudio/AhaConvert_1789285025_WjZHTWPVez2EWtoXYYYx_6852a299.jpg';

const PRICING_TIERS = [
  {
    code: 'FREE',
    name: 'Free Starter',
    audience: 'For new solo shopkeepers',
    monthly: 0,
    annual: 0,
    skus: 'Up to 50 SKUs',
    staff: '1 Owner seat',
    ai: '20 AI queries / month',
    whatsapp: 'Opt-in logging only',
    cta: 'Start Free',
    highlight: false,
  },
  {
    code: 'BASIC',
    name: 'Basic',
    audience: 'For single-store retail & boutiques',
    monthly: 299,
    annual: 2990,
    skus: 'Up to 500 SKUs',
    staff: '3 Staff seats',
    ai: '150 AI queries / month',
    whatsapp: 'Order & payment templates',
    cta: 'Choose Basic',
    highlight: false,
  },
  {
    code: 'PROFESSIONAL',
    name: 'Professional',
    audience: 'For growing jewellery & multi-counter stores',
    monthly: 799,
    annual: 7990,
    skus: 'Up to 5,000 SKUs',
    staff: '10 Staff seats',
    ai: '1,000 AI queries / month',
    whatsapp: 'Automated delivery triggers',
    cta: 'Choose Professional',
    highlight: true,
  },
  {
    code: 'BUSINESS_PRO',
    name: 'Business Pro',
    audience: 'For wholesale & multi-branch enterprises',
    monthly: 1499,
    annual: 14990,
    skus: '50,000+ SKUs',
    staff: '50 Staff seats',
    ai: '10,000 AI queries / month',
    whatsapp: 'Full Cloud API broadcasts',
    cta: 'Choose Business Pro',
    highlight: false,
  },
];

export const PublicNavbar: React.FC<{
  currentPage: PageRoute;
  onNavigate: (page: PageRoute) => void;
}> = ({ currentPage, onNavigate }) => {
  const { user } = useAuth();
  const {
    customer,
    signInWithGoogle,
    signOutCustomer,
    deleteCustomerAccount,
  } = useCustomerAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const navItems: Array<{ id: PageRoute; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'shop', label: 'Shop' },
    { id: 'features', label: 'Features' },
    { id: 'pricing', label: 'Pricing' },
    { id: 'contact', label: 'Contact' },
  ];

  const handleNav = (id: PageRoute) => {
    onNavigate(id);
    setMobileOpen(false);
    setAccountMenuOpen(false);
  };

  const handleConfirmDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await deleteCustomerAccount();
      setDeleteDialogOpen(false);
      setAccountMenuOpen(false);
    } catch {
      // handled cleanly by closing
    } finally {
      setDeletingAccount(false);
    }
  };

  const { theme, toggleTheme } = useTheme();
  return (
    <header className="sticky top-0 z-40 bg-[#FDFBF7]/95 dark:bg-[#120D0F]/95 backdrop-blur-md border-b border-[#E6DDD5] dark:border-[#2E2328]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          onClick={() => handleNav('home')}
          className="text-lg sm:text-xl font-display font-bold tracking-tight text-[#681B32] dark:text-[#F3B7C7] whitespace-nowrap shrink-0 cursor-pointer"
        >
          VyapaarOS
        </button>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#524449] dark:text-[#CBBBC1]">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => handleNav(item.id)}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                currentPage === item.id
                  ? 'border-[#681B32] text-[#1C1618] dark:text-white dark:border-[#F3B7C7]'
                  : 'border-transparent hover:text-[#1C1618] dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Customer Google Account Menu or Business Portal CTA */}
        <div className="flex items-center gap-3 shrink-0 relative">
          {customer ? (
            <div className="hidden sm:block relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className="inline-flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-white dark:bg-[#1B1417] hover:border-[#681B32] transition-colors cursor-pointer max-w-[220px]"
              >
                {customer.profilePictureUrl ? (
                  <img
                    src={customer.profilePictureUrl}
                    alt={customer.name}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-md object-cover shrink-0"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-md bg-[#681B32] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {customer.name.charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="text-xs font-medium text-[#1C1618] dark:text-[#F6F1EC] truncate">
                  {customer.name}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#6B5B61] shrink-0" />
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl shadow-lg p-3 space-y-2 z-50">
                  <div className="pb-2 border-b border-[#F0E8E1] dark:border-[#271D21]">
                    <div className="text-xs font-semibold text-[#1C1618] dark:text-[#F6F1EC] truncate">
                      {customer.name}
                    </div>
                    <div className="text-[11px] text-[#6B5B61] dark:text-[#B7A6AC] truncate">
                      {customer.googleEmail}
                    </div>
                    <div className="text-[10px] font-mono text-[#681B32] dark:text-[#F3B7C7] mt-0.5">
                      {customer.customerCode}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      setAccountMenuOpen(false);
                      await signInWithGoogle(true);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-lg hover:bg-[#F7F2EB] dark:hover:bg-[#241A1E] text-left cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Switch Google Account
                  </button>

                  {user && (
                    <button
                      type="button"
                      onClick={() => handleNav('dashboard')}
                      className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-semibold rounded-lg hover:bg-[#F7F2EB] dark:hover:bg-[#241A1E] text-[#681B32] dark:text-[#F3B7C7] text-left cursor-pointer"
                    >
                      Open Business Workspace
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setDeleteDialogOpen(true);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 text-red-700 dark:text-red-300 text-left cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete My Customer Account
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      setAccountMenuOpen(false);
                      await signOutCustomer();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={() => handleNav(user ? 'dashboard' : 'login')}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#681B32] text-white hover:bg-[#521426] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user ? 'Open Workspace' : 'Sign In'}
            </button>
          )}
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle menu"
            className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#1C1618] dark:text-[#F6F1EC] hover:bg-[#F2EAE2] dark:hover:bg-[#241A1E] cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#E6DDD5] dark:border-[#2E2328] bg-[#FDFBF7] dark:bg-[#120D0F] px-4 py-4 space-y-1.5">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => handleNav(item.id)}
              className={`block w-full text-left min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium ${
                currentPage === item.id
                  ? 'bg-[#F2EAE2] dark:bg-[#241A1E] text-[#681B32] dark:text-[#F3B7C7] font-semibold'
                  : 'text-[#1C1618] dark:text-[#F6F1EC]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            onClick={() => handleNav('about')}
            className="block w-full text-left min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium text-[#1C1618] dark:text-[#F6F1EC]"
          >
            About
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium text-left flex items-center gap-2 text-[#1C1618] dark:text-[#F6F1EC]"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            <span>{theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}</span>
          </button>
          {customer ? (
            <div className="pt-3 mt-2 border-t border-[#E6DDD5] dark:border-[#2E2328] space-y-2.5">
              <div className="px-1">
                <div className="text-xs font-semibold truncate">{customer.name}</div>
                <div className="text-[11px] text-[#6B5B61] truncate">{customer.googleEmail}</div>
                <div className="text-[10px] font-mono text-[#681B32] dark:text-[#F3B7C7] mt-0.5">
                  {customer.customerCode}
                </div>
              </div>
              {user && (
                <button
                  onClick={() => handleNav('dashboard')}
                  className="w-full min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border border-[#681B32] text-[#681B32] dark:text-[#F3B7C7]"
                >
                  Open Business Workspace
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={async () => {
                    setMobileOpen(false);
                    await signInWithGoogle(true);
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B]"
                >
                  Switch Google
                </button>
                <button
                  onClick={async () => {
                    setMobileOpen(false);
                    await signOutCustomer();
                  }}
                  className="min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white"
                >
                  Sign Out
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setDeleteDialogOpen(true);
                }}
                className="w-full min-h-[40px] px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300 text-center"
              >
                Delete My Customer Account
              </button>
            </div>
          ) : (
            <button
              onClick={() => handleNav(user ? 'dashboard' : 'login')}
              className="w-full min-h-[44px] mt-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-[#681B32] text-white text-center"
            >
              {user ? 'Open Workspace' : 'Sign In'}
            </button>
          )}
        </div>
      )}

      {deleteDialogOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-display font-bold">Delete Customer Account?</h3>
            <p className="text-xs text-[#524449] dark:text-[#CBBBC1] leading-relaxed">
              This will permanently remove your Google profile, login history, and active sessions
              from VyapaarOS (statutory tax & payment ledger rows remain anonymized for compliance).
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteDialogOpen(false)}
                className="px-3.5 py-2 text-xs rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={handleConfirmDeleteAccount}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-700 text-white hover:bg-red-800 disabled:opacity-60 cursor-pointer"
              >
                {deletingAccount ? 'Deleting...' : 'Confirm Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

export const PublicFooter: React.FC<{ onNavigate: (page: PageRoute) => void }> = ({ onNavigate }) => {
  const { theme, toggleTheme } = useTheme();
  return (
    <footer className="border-t border-[#E6DDD5] dark:border-[#2E2328] bg-[#F7F2EB] dark:bg-[#161013] text-[#524449] dark:text-[#B7A6AC]">
      <div className="max-w-7xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-10">
        <div className="md:col-span-2">
          <div className="text-lg font-display font-bold text-[#681B32] dark:text-[#F3B7C7]">VyapaarOS</div>
          <p className="text-sm mt-3 max-w-md leading-relaxed">
            Built for Indian jewellers, textile showrooms, electronics counters, grocery stores, and
            wholesale distributors seeking unified inventory, UPI checkout, GST billing, and AI decision support.
          </p>
          <div className="mt-5 flex items-center gap-4">
            <button
              onClick={toggleTheme}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-white dark:bg-[#1E1619] text-[#1C1618] dark:text-[#F6F1EC] hover:border-[#681B32] transition-colors cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              {theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
            </button>
          </div>
        </div>
        <div>
          <div className="text-sm font-semibold text-[#1C1618] dark:text-[#F6F1EC] mb-3">Platform</div>
          <ul className="space-y-2 text-sm">
            <li><button onClick={() => onNavigate('shop')} className="hover:text-[#681B32] dark:hover:text-[#F3B7C7]">Customer Storefront</button></li>
            <li><button onClick={() => onNavigate('features')} className="hover:text-[#681B32] dark:hover:text-[#F3B7C7]">Features</button></li>
            <li><button onClick={() => onNavigate('pricing')} className="hover:text-[#681B32] dark:hover:text-[#F3B7C7]">Pricing Plans</button></li>
            <li><button onClick={() => onNavigate('about')} className="hover:text-[#681B32] dark:hover:text-[#F3B7C7]">About Us</button></li>
            <li><button onClick={() => onNavigate('contact')} className="hover:text-[#681B32] dark:hover:text-[#F3B7C7]">Contact Sales</button></li>
          </ul>
        </div>
        <div>
          <div className="text-sm font-semibold text-[#1C1618] dark:text-[#F6F1EC] mb-3">Account</div>
          <ul className="space-y-2 text-sm">
            <li><button onClick={() => onNavigate('login')} className="hover:text-[#681B32] dark:hover:text-[#F3B7C7]">Business Portal Sign In</button></li>
            <li><button onClick={() => onNavigate('forgot-password')} className="hover:text-[#681B32] dark:hover:text-[#F3B7C7]">Reset Password</button></li>
            <li><button onClick={() => onNavigate('owner-portal')} className="hover:text-[#681B32] dark:hover:text-[#F3B7C7]">Owner Portal Login</button></li>
            <li><button onClick={() => onNavigate('admin')} className="hover:text-[#681B32] dark:hover:text-[#F3B7C7]">Platform Admin</button></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-[#E6DDD5] dark:border-[#2E2328] py-5 px-6 text-xs flex flex-col sm:flex-row items-center justify-between max-w-7xl mx-auto gap-2">
        <span>© {new Date().getFullYear()} VyapaarOS Technologies Pvt. Ltd. All rights reserved.</span>
        <span>Bengaluru · Jaipur · Mumbai · Surat</span>
      </div>
    </footer>
  );
};

export const HomePage: React.FC<{ onNavigate: (page: PageRoute) => void }> = ({ onNavigate }) => {
  const { user } = useAuth();
  return (
    <div>
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-12 sm:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium tracking-wide text-[#681B32] dark:text-[#F3B7C7] mb-3">
              Indian Retail & Wholesale Operating System
            </p>
            <h1 className="text-[clamp(2rem,4vw,3.75rem)] leading-[1.08] font-display font-bold text-[#1C1618] dark:text-[#F6F1EC] text-balance">
              Run your entire shop from one unified ledger.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-[#524449] dark:text-[#CBBBC1] leading-relaxed max-w-xl">
              Manage SKU stock, GST invoices, supplier purchase registers, repeat customers, and
              AI-guided restocking for jewellery, apparel, electronics, and wholesale counters.
            </p>
            <div className="mt-7 sm:mt-8 flex flex-wrap items-center gap-3 sm:gap-4">
              <button
                onClick={() => onNavigate(user ? 'dashboard' : 'login')}
                className="min-h-[44px] inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] transition-colors whitespace-nowrap cursor-pointer"
              >
                {user ? 'Go to Dashboard' : 'Business Portal Sign In'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => onNavigate('shop')}
                className="min-h-[44px] px-5 py-3 text-sm font-medium rounded-lg border border-[#D9CCC2] dark:border-[#3A2D32] text-[#1C1618] dark:text-[#F6F1EC] hover:bg-[#F5EFE8] dark:hover:bg-[#1E1619] transition-colors whitespace-nowrap cursor-pointer"
              >
                Browse Customer Store
              </button>
            </div>
            <div className="mt-8 pt-6 border-t border-[#E6DDD5] dark:border-[#2E2328] flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
              <span>INR & GST Ready</span>
              <span aria-hidden="true">·</span>
              <span>Business-Level Data Isolation</span>
              <span aria-hidden="true">·</span>
              <span>Flutter Mobile + Web</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[240px] sm:min-h-[320px] rounded-xl overflow-hidden border border-[#E6DDD5] dark:border-[#2E2328]">
              <ResilientImage
                src={HERO_IMG}
                loading="eager"
                alt="Modern Indian jewellery and retail boutique counter running VyapaarOS"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* 4-column industry strip below the hero split */}
        <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-b border-[#E6DDD5] dark:border-[#2E2328] py-6">
          {[
            { sector: 'Jewellery Showrooms', detail: 'Kundan, 22K hallmark SKUs & high-value invoices' },
            { sector: 'Clothing & Sarees', detail: 'Weave variants, festive stock & VIP buyer history' },
            { sector: 'Electronics Counters', detail: 'Serial/SKU tracking & warranty billing' },
            { sector: 'Grocery & Wholesale', detail: 'Batch restock logs & supplier cost ledgers' },
          ].map((item) => (
            <div key={item.sector} className="pr-4">
              <div className="text-sm font-semibold text-[#1C1618] dark:text-[#F6F1EC]">{item.sector}</div>
              <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-1 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Core Capabilities Asymmetric Bento */}
      <section className="max-w-7xl mx-auto px-6 py-14">
        <div className="max-w-2xl mb-10">
          <h2 className="text-2xl sm:text-3xl font-display font-bold text-[#1C1618] dark:text-[#F6F1EC] text-balance">
            Every counter operation connected in real time
          </h2>
          <p className="text-sm sm:text-base text-[#524449] dark:text-[#CBBBC1] mt-2">
            When a cashier confirms an order, stock deducts automatically, customer lifetime spend updates,
            and your AI advisor flags SKUs approaching reorder levels.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-7">
            <div className="text-xs font-mono text-[#681B32] dark:text-[#F3B7C7] mb-2">01. Inventory & Billing</div>
            <h3 className="text-xl font-semibold text-[#1C1618] dark:text-[#F6F1EC]">
              Atomic GST invoicing with automatic stock ledger sync
            </h3>
            <p className="text-sm text-[#524449] dark:text-[#CBBBC1] mt-2 max-w-xl leading-relaxed">
              Create multi-item bills in INR with configurable GST rates, payment method tracking
              (UPI, Card, Cash, Bank Transfer), printable tax invoices, and automatic stock restoration
              if an order is cancelled.
            </p>
          </div>

          <div className="bg-[#681B32] text-white rounded-xl p-7 flex flex-col justify-between">
            <div>
              <div className="text-xs font-mono text-[#F3B7C7] mb-2">02. AI Business Advisor</div>
              <h3 className="text-xl font-semibold">Ask questions in plain English</h3>
              <p className="text-sm text-white/85 mt-2 leading-relaxed">
                Analyze weekly margins, spot slow-moving SKUs, and draft product descriptions or
                consent-compliant WhatsApp festive offers grounded in your live database.
              </p>
            </div>
            <button
              onClick={() => onNavigate(user ? 'assistant' : 'login')}
              className="mt-6 self-start text-xs font-semibold underline underline-offset-4 hover:text-[#F3B7C7] cursor-pointer"
            >
              Try AI Business Assistant
            </button>
          </div>

          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-7">
            <div className="text-xs font-mono text-[#681B32] dark:text-[#F3B7C7] mb-2">03. Customer CRM</div>
            <h3 className="text-lg font-semibold text-[#1C1618] dark:text-[#F6F1EC]">
              VIP, Repeat & Wholesale segmentation
            </h3>
            <p className="text-sm text-[#524449] dark:text-[#CBBBC1] mt-2 leading-relaxed">
              Track lifetime INR spend, order frequency, and verified WhatsApp opt-in consent per customer.
            </p>
          </div>

          <div className="md:col-span-2 bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div>
              <div className="text-xs font-mono text-[#681B32] dark:text-[#F3B7C7] mb-2">04. WhatsApp Business Readiness</div>
              <h3 className="text-lg font-semibold text-[#1C1618] dark:text-[#F6F1EC]">
                Consent-first order confirmations & payment reminders
              </h3>
              <p className="text-sm text-[#524449] dark:text-[#CBBBC1] mt-2 max-w-lg leading-relaxed">
                Built for the official Meta WhatsApp Business Cloud API with strict opt-in checks before
                sending delivery updates or promotional campaigns.
              </p>
            </div>
            <button
              onClick={() => onNavigate('features')}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-[#E6DDD5] dark:border-[#34262B] hover:border-[#681B32] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Explore All Modules
            </button>
          </div>
        </div>
      </section>

      {/* Merchant Proof */}
      <section className="max-w-7xl mx-auto px-6 py-14 border-t border-[#E6DDD5] dark:border-[#2E2328]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-xl overflow-hidden border border-[#E6DDD5] dark:border-[#2E2328] shrink-0">
                <ResilientImage src={AVATAR_IMG} alt="Bhavyakth, Owner of VyapaarOS" className="w-full h-full object-cover" />
              </div>
              <div>
                <div className="font-semibold text-[#1C1618] dark:text-[#F6F1EC]">Bhavyakth</div>
                <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                  Owner · VyapaarOS
                </div>
              </div>
            </div>
            <blockquote className="mt-5 text-lg font-display text-[#1C1618] dark:text-[#F6F1EC] leading-relaxed">
              “We replaced three paper registers and manual Excel GST sheets with VyapaarOS. Stock reconciliation across 420 Kundan and gold SKUs now takes 15 minutes a week.”
            </blockquote>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-6 bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-7">
            <div>
              <div className="text-3xl font-mono font-bold text-[#681B32] dark:text-[#F3B7C7] tabular-nums">38%</div>
              <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-1">
                Faster billing turnaround at festive peak counters
              </div>
            </div>
            <div>
              <div className="text-3xl font-mono font-bold text-[#681B32] dark:text-[#F3B7C7] tabular-nums">100%</div>
              <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-1">
                Business-isolated PostgreSQL records per merchant
              </div>
            </div>
            <div>
              <div className="text-3xl font-mono font-bold text-[#681B32] dark:text-[#F3B7C7] tabular-nums">₹299</div>
              <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-1">
                Monthly Basic plan entry for growing retail shops
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export const AboutPage: React.FC<{ onNavigate: (page: PageRoute) => void }> = ({ onNavigate }) => (
  <div className="max-w-7xl mx-auto px-6 py-14 space-y-16">
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
      <div className="lg:col-span-6 flex flex-col justify-center">
        <p className="text-xs font-medium text-[#681B32] dark:text-[#F3B7C7] mb-3">About VyapaarOS</p>
        <h1 className="text-3xl sm:text-5xl font-display font-bold text-[#1C1618] dark:text-[#F6F1EC] text-balance">
          Crafted for Indian family businesses scaling into modern enterprises.
        </h1>
        <p className="mt-5 text-base text-[#524449] dark:text-[#CBBBC1] leading-relaxed">
          India’s retail backbone runs on trust, repeat relationships, and complex inventory—from
          hallmarked jewellery and Banarasi silk weaves to multi-brand electronics and regional wholesale
          distribution. VyapaarOS bridges traditional shopfloor workflows with institutional-grade
          PostgreSQL accounting and practical AI guidance.
        </p>
        <div className="mt-7">
          <button
            onClick={() => onNavigate('login')}
            className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] transition-colors cursor-pointer"
          >
            Open Business Portal
          </button>
        </div>
      </div>
      <div className="lg:col-span-6">
        <div className="h-full min-h-[300px] rounded-xl overflow-hidden border border-[#E6DDD5] dark:border-[#2E2328]">
          <ResilientImage
            src={ABOUT_IMG}
            alt="Indian boutique owners reviewing stock in modern showroom"
            className="w-full h-full object-cover"
          />
        </div>
      </div>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-[#E6DDD5] dark:border-[#2E2328] pt-12">
      {[
        {
          title: 'Strict Tenant Isolation',
          body: 'Every product, customer profile, order, and audit log is scoped at the database query layer to your verified business ID. One merchant can never view another merchant’s records.',
        },
        {
          title: 'Honest Integrations',
          body: 'Payments and WhatsApp Business APIs activate only with server-verified cryptographic signatures and customer opt-in consent—never simulated placeholders.',
        },
        {
          title: 'Web + Flutter Mobile Parity',
          body: 'Manage back-office analytics from desktop browsers while floor staff check SKUs, adjust stock, and raise bills from the companion Flutter Android & iOS app.',
        },
      ].map((pillar) => (
        <div key={pillar.title} className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
          <h3 className="text-lg font-semibold text-[#1C1618] dark:text-[#F6F1EC]">{pillar.title}</h3>
          <p className="text-sm text-[#524449] dark:text-[#CBBBC1] mt-2 leading-relaxed">{pillar.body}</p>
        </div>
      ))}
    </div>
  </div>
);

export const FeaturesPage: React.FC<{ onNavigate: (page: PageRoute) => void }> = ({ onNavigate }) => (
  <div className="max-w-7xl mx-auto px-6 py-14">
    <div className="max-w-2xl mb-12">
      <p className="text-xs font-medium text-[#681B32] dark:text-[#F3B7C7] mb-2">Platform Capabilities</p>
      <h1 className="text-3xl sm:text-5xl font-display font-bold text-[#1C1618] dark:text-[#F6F1EC] text-balance">
        Nine integrated modules built for daily commerce.
      </h1>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {[
        {
          num: '01.',
          title: 'Product Catalog & SKUs',
          desc: 'Add, edit, archive, and search products with custom INR pricing, cost tracking, uploaded product photos, categories, and SKU deduplication.',
        },
        {
          num: '02.',
          title: 'Inventory & Stock Ledger',
          desc: 'Automatic deductions on sale, supplier purchase logs, manual stock adjustments, and real-time low-stock threshold alerts.',
        },
        {
          num: '03.',
          title: 'Order & GST Billing',
          desc: 'Multi-item order creation, status progression (Confirmed → Packed → Shipped → Delivered), courier tracking codes, and printable tax invoices.',
        },
        {
          num: '04.',
          title: 'Customer CRM & Segments',
          desc: 'Complete customer profiles with lifetime INR spending, purchase history, search, and automatic VIP/Repeat/Wholesale segmentation.',
        },
        {
          num: '05.',
          title: 'Sales & Revenue Analytics',
          desc: 'Weekly and monthly revenue trends, inventory valuation, top-performing SKUs, and category breakdowns in tabular numerals.',
        },
        {
          num: '06.',
          title: 'AI Business Assistant',
          desc: 'Powered server-side by Gemini to answer operational questions, summarize revenue, recommend restocks, and write product or marketing copy.',
        },
        {
          num: '07.',
          title: 'WhatsApp Business API',
          desc: 'Consent-verified order notifications, payment reminders, delivery updates, and festive broadcasts built on Meta Cloud API standards.',
        },
        {
          num: '08.',
          title: 'Subscriptions & Billing',
          desc: 'Four structured INR plans from Free Starter to Business Pro with server-side Razorpay signature verification.',
        },
        {
          num: '09.',
          title: 'Security & Audit Trail',
          desc: 'Scrypt password hashing, Firebase Google Sign-In, rate-limited APIs, business-level data isolation, and immutable action audit logs.',
        },
      ].map((feat) => (
        <div key={feat.title} className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
          <div className="text-xs font-mono text-[#681B32] dark:text-[#F3B7C7] mb-2">{feat.num}</div>
          <h3 className="text-lg font-semibold text-[#1C1618] dark:text-[#F6F1EC]">{feat.title}</h3>
          <p className="text-sm text-[#524449] dark:text-[#CBBBC1] mt-2 leading-relaxed">{feat.desc}</p>
        </div>
      ))}
    </div>

    <div className="mt-12 bg-[#681B32] text-white rounded-xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
      <div>
        <h2 className="text-2xl font-display font-bold">Ready to test with a live PostgreSQL workspace?</h2>
        <p className="text-sm text-white/85 mt-1">Sign up in 30 seconds and optionally load our sample Indian retail catalog.</p>
      </div>
      <button
        onClick={() => onNavigate('login')}
        className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-white text-[#681B32] hover:bg-[#F7F1EB] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        Business Portal Sign In
      </button>
    </div>
  </div>
);

export const PricingPage: React.FC<{ onNavigate: (page: PageRoute) => void }> = ({ onNavigate }) => {
  const { user } = useAuth();
  const [annual, setAnnual] = useState(false);

  return (
    <div className="max-w-7xl mx-auto px-6 py-14">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
        <div>
          <p className="text-xs font-medium text-[#681B32] dark:text-[#F3B7C7] mb-2">Transparent INR Pricing</p>
          <h1 className="text-3xl sm:text-5xl font-display font-bold text-[#1C1618] dark:text-[#F6F1EC]">
            Plans that grow with your counters.
          </h1>
        </div>
        <div className="inline-flex items-center gap-1 p-1 bg-[#F2EAE2] dark:bg-[#22191D] rounded-lg self-start">
          <button
            onClick={() => setAnnual(false)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              !annual
                ? 'bg-white dark:bg-[#140E11] text-[#1C1618] dark:text-white shadow-xs'
                : 'text-[#6B5B61] dark:text-[#B7A6AC]'
            }`}
          >
            Monthly
          </button>
          <button
            onClick={() => setAnnual(true)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              annual
                ? 'bg-white dark:bg-[#140E11] text-[#1C1618] dark:text-white shadow-xs'
                : 'text-[#6B5B61] dark:text-[#B7A6AC]'
            }`}
          >
            Annual (2 Months Free)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {PRICING_TIERS.map((tier) => {
          const price = annual ? tier.annual : tier.monthly;
          return (
            <div
              key={tier.code}
              className={`rounded-xl p-6 flex flex-col justify-between border ${
                tier.highlight
                  ? 'bg-[#681B32] text-white border-[#681B32]'
                  : 'bg-white dark:bg-[#1B1417] text-[#1C1618] dark:text-[#F6F1EC] border-[#E6DDD5] dark:border-[#2E2328]'
              }`}
            >
              <div>
                <div className={`text-xs font-medium ${tier.highlight ? 'text-[#F3B7C7]' : 'text-[#681B32] dark:text-[#F3B7C7]'}`}>
                  {tier.audience}
                </div>
                <h3 className="text-xl font-display font-bold mt-1">{tier.name}</h3>
                <div className="mt-4 flex items-baseline gap-1 font-mono tabular-nums">
                  <span className="text-3xl font-bold">
                    {price === 0 ? '₹0' : `₹${price.toLocaleString('en-IN')}`}
                  </span>
                  <span className={`text-xs ${tier.highlight ? 'text-white/75' : 'text-[#6B5B61] dark:text-[#B7A6AC]'}`}>
                    {price === 0 ? '/ forever' : annual ? '/ year' : '/ month'}
                  </span>
                </div>

                <ul className="mt-6 space-y-2.5 text-xs border-t pt-5 border-current/15">
                  {[tier.skus, tier.staff, tier.ai, tier.whatsapp].map((line) => (
                    <li key={line} className="flex items-center gap-2">
                      <Check className={`w-3.5 h-3.5 shrink-0 ${tier.highlight ? 'text-[#F3B7C7]' : 'text-[#681B32] dark:text-[#F3B7C7]'}`} />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                onClick={() => onNavigate(user ? 'subscription' : 'login')}
                className={`mt-8 w-full py-2.5 px-4 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                  tier.highlight
                    ? 'bg-white text-[#681B32] hover:bg-[#F7F1EB]'
                    : 'bg-[#681B32] text-white hover:bg-[#521426]'
                }`}
              >
                {tier.cta}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Sales & Demo');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, subject, category, message }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submission failed.');
      setFeedback({ type: 'ok', text: 'Inquiry recorded. Our merchant onboarding team will respond shortly.' });
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Could not send message.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-6 py-14 grid grid-cols-1 md:grid-cols-12 gap-10">
      <div className="md:col-span-5">
        <p className="text-xs font-medium text-[#681B32] dark:text-[#F3B7C7] mb-2">Contact & Support</p>
        <h1 className="text-3xl font-display font-bold text-[#1C1618] dark:text-[#F6F1EC]">
          Talk with our onboarding team.
        </h1>
        <p className="text-sm text-[#524449] dark:text-[#CBBBC1] mt-3 leading-relaxed">
          Need custom GST migration, multi-store migration from Tally, or WhatsApp Cloud API verification?
          Submit a ticket directly into the VyapaarOS Owner Admin queue.
        </p>
        <div className="mt-8 space-y-4 text-sm border-t border-[#E6DDD5] dark:border-[#2E2328] pt-6">
          <div>
            <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">Merchant Support Hours</div>
            <div className="font-medium mt-0.5">Mon – Sat · 9:30 AM – 7:30 PM IST</div>
          </div>
          <div>
            <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">Regional Offices</div>
            <div className="font-medium mt-0.5">Indiranagar, Bengaluru · Johari Bazar, Jaipur</div>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="md:col-span-7 bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-7 space-y-4"
      >
        {feedback && (
          <div
            className={`p-3 rounded-lg text-sm border ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
            }`}
          >
            {feedback.text}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Your Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Aarav Sharma"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Email Address</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@shop.in"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Topic</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
            >
              <option>Sales & Demo</option>
              <option>Jewellery & GST Setup</option>
              <option>WhatsApp Business API</option>
              <option>Subscription & Billing</option>
              <option>Technical Support</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Subject</label>
            <input
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Multi-counter setup inquiry"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">Message</label>
          <textarea
            required
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Tell us about your store type, SKU count, and city..."
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
          />
        </div>
        <button
          disabled={submitting}
          type="submit"
          className="px-6 py-2.5 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] disabled:opacity-60 transition-colors cursor-pointer"
        >
          {submitting ? 'Sending...' : 'Submit Inquiry'}
        </button>
      </form>
    </div>
  );
};
