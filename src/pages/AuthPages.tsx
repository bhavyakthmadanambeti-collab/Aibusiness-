import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { PageRoute } from '../types/vyapaar.ts';

export const LoginPage: React.FC<{ onNavigate: (page: PageRoute) => void }> = ({ onNavigate }) => {
  const { loginWithEmail } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await loginWithEmail(email, password);
      onNavigate('dashboard');
    } catch (err: any) {
      setError(err.message || 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-6 py-14">
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-8">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#681B32] dark:text-[#F3B7C7] mb-3">
          <Lock className="w-3.5 h-3.5" />
          <span>Authorized Business Portal Access</span>
        </div>
        <h1 className="text-2xl font-display font-bold text-[#1C1618] dark:text-[#F6F1EC]">
          Business Portal Sign In
        </h1>
        <p className="text-sm text-[#6B5B61] dark:text-[#B7A6AC] mt-1">
          Sign in with your authorized business email and password to manage your dashboard, products, and orders.
        </p>

        {error && (
          <div className="mt-4 p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleEmailLogin} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Authorized Business Email</label>
            <input
              required
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter authorized business email"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium">Password</label>
              <button
                type="button"
                onClick={() => onNavigate('forgot-password')}
                className="text-xs text-[#681B32] dark:text-[#F3B7C7] hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
            <input
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
            />
          </div>
          <button
            disabled={busy}
            type="submit"
            className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {busy ? 'Verifying...' : 'Sign In to Business Portal'}
          </button>
        </form>
      </div>
    </div>
  );
};

export const SignUpPage: React.FC<{ onNavigate: (page: PageRoute) => void }> = ({ onNavigate }) => {
  return (
    <div className="max-w-md mx-auto px-6 py-14">
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-8 space-y-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#681B32] dark:text-[#F3B7C7]">
          <Lock className="w-3.5 h-3.5" />
          <span>Private Business Portal</span>
        </div>
        <h1 className="text-2xl font-display font-bold text-[#1C1618] dark:text-[#F6F1EC]">
          Public Registration Disabled
        </h1>
        <p className="text-sm text-[#6B5B61] dark:text-[#B7A6AC] leading-relaxed">
          Business Portal access is restricted exclusively to the authorized business owner account.
          Customers can browse products and place UPI orders directly in the Shop without signing up.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <button
            onClick={() => onNavigate('login')}
            className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] cursor-pointer"
          >
            Business Portal Sign In
          </button>
          <button
            onClick={() => onNavigate('shop')}
            className="px-5 py-2.5 text-sm font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
          >
            Browse Customer Store
          </button>
        </div>
      </div>
    </div>
  );
};

export const ForgotPasswordPage: React.FC<{ onNavigate: (page: PageRoute) => void }> = ({ onNavigate }) => {
  const [tab, setTab] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed.');
      setMessage(data.message);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, resetToken, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reset failed.');
      setMessage(data.message);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-6 py-14">
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-8">
        <h1 className="text-2xl font-display font-bold text-[#1C1618] dark:text-[#F6F1EC]">
          Reset your password
        </h1>
        <p className="text-sm text-[#6B5B61] dark:text-[#B7A6AC] mt-1">
          Recover access to your VyapaarOS email-based account.
        </p>

        <div className="mt-5 flex items-center gap-1 p-1 bg-[#F2EAE2] dark:bg-[#22191D] rounded-lg">
          <button
            onClick={() => setTab('request')}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === 'request'
                ? 'bg-white dark:bg-[#140E11] text-[#1C1618] dark:text-white'
                : 'text-[#6B5B61] dark:text-[#B7A6AC]'
            }`}
          >
            Request Reset
          </button>
          <button
            onClick={() => setTab('reset')}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === 'reset'
                ? 'bg-white dark:bg-[#140E11] text-[#1C1618] dark:text-white'
                : 'text-[#6B5B61] dark:text-[#B7A6AC]'
            }`}
          >
            Apply Reset Token
          </button>
        </div>

        {message && (
          <div className="mt-4 p-3 rounded-lg text-xs bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
            {message}
          </div>
        )}
        {error && (
          <div className="mt-4 p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {tab === 'request' ? (
          <form onSubmit={handleRequest} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium mb-1.5">Registered Email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@yourshop.in"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
              />
            </div>
            <button
              disabled={busy}
              type="submit"
              className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {busy ? 'Processing...' : 'Request Password Reset'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleReset} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium mb-1.5">Email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Reset Verification Token</label>
              <input
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">New Password (8+ characters)</label>
              <input
                required
                minLength={8}
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              />
            </div>
            <button
              disabled={busy}
              type="submit"
              className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {busy ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        )}

        <p className="mt-6 text-xs text-center text-[#6B5B61] dark:text-[#B7A6AC]">
          <button onClick={() => onNavigate('login')} className="text-[#681B32] dark:text-[#F3B7C7] hover:underline cursor-pointer">
            Back to Sign In
          </button>
        </p>
      </div>
    </div>
  );
};
