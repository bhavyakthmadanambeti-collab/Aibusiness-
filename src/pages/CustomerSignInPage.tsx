import React from 'react';
import { Lock, Moon, ShieldCheck, ShoppingBag, Sun, UserCheck } from 'lucide-react';
import { useCustomerAuth } from '../context/CustomerAuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { PageRoute } from '../types/vyapaar.ts';

export const CustomerSignInPage: React.FC<{ onNavigate: (page: PageRoute) => void }> = ({
  onNavigate,
}) => {
  const { theme, toggleTheme } = useTheme();
  const { signInWithGoogle, signingIn, authError, blockedMessage } = useCustomerAuth();

  const handleGoogleContinue = async () => {
    const ok = await signInWithGoogle(true);
    if (ok) {
      onNavigate('home');
    }
  };

  return (
    <div className="min-h-screen bg-[#FDFBF7] dark:bg-[#120D0F] text-[#1C1618] dark:text-[#F6F1EC] flex flex-col justify-between px-4 sm:px-6 py-5 sm:py-8">
      <header className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="text-base sm:text-xl font-display font-bold tracking-tight text-[#681B32] dark:text-[#F3B7C7]">
          VyapaarOS · MPR Jewellery
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#E6DDD5] dark:border-[#2E2328] hover:border-[#681B32] cursor-pointer"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
          <button
            onClick={() => onNavigate('login')}
            className="min-h-[40px] px-2 text-xs font-medium text-[#524449] dark:text-[#CBBBC1] hover:text-[#681B32] dark:hover:text-[#F3B7C7] cursor-pointer whitespace-nowrap"
          >
            Business Portal
          </button>
          <button
            onClick={() => onNavigate('owner-portal')}
            className="min-h-[40px] px-2 text-xs font-semibold text-[#681B32] dark:text-[#F3B7C7] hover:underline cursor-pointer whitespace-nowrap"
          >
            Owner Portal
          </button>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center my-6 sm:my-10">
        <div className="lg:col-span-6 space-y-5 sm:space-y-6">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#681B32] dark:text-[#F3B7C7]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            Verified Customer Access
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-display font-bold leading-[1.12]">
            Continue with your Google account to enter the store.
          </h1>
          <p className="text-sm sm:text-base text-[#524449] dark:text-[#CBBBC1] leading-relaxed">
            Every VyapaarOS & MPR Jewellery customer signs in using Google OAuth 2.0 before
            browsing products, placing UPI orders, or syncing carts across phone, tablet, and laptop.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 pt-1">
            <div className="p-4 rounded-xl bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#681B32] dark:text-[#F3B7C7]">
                <ShoppingBag className="w-4 h-4 shrink-0" />
                Cross-Device Cart & Orders
              </div>
              <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] leading-relaxed">
                Your cart, saved products, UPI payments, and GST invoices sync between mobile and desktop.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#681B32] dark:text-[#F3B7C7]">
                <UserCheck className="w-4 h-4 shrink-0" />
                Zero Passwords Stored
              </div>
              <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] leading-relaxed">
                Signed in cleanly via OpenID Connect on Android, iPhone, tablet, and desktop browsers.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-2xl p-6 sm:p-8 space-y-5 sm:space-y-6 shadow-xs">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[#6B5B61] dark:text-[#B7A6AC]">
                <Lock className="w-3.5 h-3.5 text-[#681B32] dark:text-[#F3B7C7]" />
                Mandatory Google Sign-In
              </div>
              <h2 className="text-xl sm:text-2xl font-display font-bold">Welcome to VyapaarOS</h2>
              <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] leading-relaxed">
                Please continue using your Google account to unlock the shopping website.
              </p>
            </div>

            {blockedMessage && (
              <div className="p-3.5 rounded-lg text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 leading-relaxed">
                <div className="font-semibold mb-0.5">Account Blocked</div>
                {blockedMessage}
              </div>
            )}

            {authError && (
              <div className="p-3.5 rounded-lg text-xs bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 leading-relaxed">
                {authError}
              </div>
            )}

            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogleContinue}
              className="w-full min-h-[48px] py-3.5 px-5 rounded-xl border border-[#D8CBC1] dark:border-[#3D2E34] bg-[#FDFBF7] dark:bg-[#140E11] hover:border-[#681B32] dark:hover:border-[#F3B7C7] text-sm font-semibold flex items-center justify-center gap-3 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>{signingIn ? 'Verifying with Google...' : 'Continue with Google'}</span>
            </button>

            <div className="pt-4 border-t border-[#E6DDD5] dark:border-[#2E2328] space-y-2 text-[11px] text-[#6B5B61] dark:text-[#B7A6AC] leading-relaxed">
              <div className="font-semibold text-[#1C1618] dark:text-[#F6F1EC]">
                Customer Privacy Notice
              </div>
              <p>
                By continuing, you authorize VyapaarOS to read only your verified Google name,
                email address, profile picture, and unique Google account ID. We never ask for or
                store your Google password, and you can sign out, switch accounts, or delete your
                customer account anytime from the store menu.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-6xl w-full mx-auto pt-4 border-t border-[#E6DDD5] dark:border-[#2E2328] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
        <span>© {new Date().getFullYear()} VyapaarOS · MPR Jewellery</span>
        <div className="flex items-center gap-4">
          <button
            onClick={() => onNavigate('login')}
            className="min-h-[36px] hover:text-[#681B32] dark:hover:text-[#F3B7C7] cursor-pointer"
          >
            Business Portal Sign In
          </button>
          <button
            onClick={() => onNavigate('owner-portal')}
            className="min-h-[36px] hover:text-[#681B32] dark:hover:text-[#F3B7C7] cursor-pointer"
          >
            Owner Portal Login
          </button>
        </div>
      </footer>
    </div>
  );
};
