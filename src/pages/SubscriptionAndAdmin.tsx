import React, { useCallback, useEffect, useState } from 'react';
import { Check, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatInr, formatShortDate, SubscriptionPlan } from '../types/vyapaar.ts';

export const SubscriptionPage: React.FC = () => {
  const { apiFetch, refreshProfile } = useAuth();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [currentPlan, setCurrentPlan] = useState<string>('FREE');
  const [history, setHistory] = useState<any[]>([]);
  const [gatewayConfigured, setGatewayConfigured] = useState(false);
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const loadSubs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{
        currentPlan: string;
        history: any[];
        plans: SubscriptionPlan[];
        paymentGatewayConfigured: boolean;
      }>('/api/subscriptions');
      setPlans(data.plans);
      setCurrentPlan(data.currentPlan);
      setHistory(data.history);
      setGatewayConfigured(data.paymentGatewayConfigured);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadSubs();
  }, [loadSubs]);

  const handleSelectPlan = async (planCode: SubscriptionPlan['code']) => {
    setError('');
    setNotice('');
    try {
      const resp = await apiFetch<any>('/api/subscriptions/change', {
        method: 'POST',
        body: JSON.stringify({ planCode, billingCycle: cycle }),
      });
      if (resp.activated) {
        setNotice(`Workspace plan updated to ${planCode}.`);
        await refreshProfile();
        await loadSubs();
      } else if (resp.checkoutRequired) {
        setNotice(
          `Razorpay Order ${resp.razorpayOrder.id} created server-side for ₹${resp.amountInr}. Complete Razorpay Checkout to verify payment signature and activate.`,
        );
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (loading) {
    return <div className="h-64 rounded-xl bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Subscription & Billing</h1>
          <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
            Current Active Plan: <span className="font-semibold text-[#681B32] dark:text-[#F3B7C7]">{currentPlan}</span> ·{' '}
            Payment Provider: {gatewayConfigured ? 'Razorpay Server-Verified' : 'Awaiting RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET'}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#F2EAE2] dark:bg-[#22191D] rounded-lg self-start">
          <button
            onClick={() => setCycle('monthly')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              cycle === 'monthly' ? 'bg-white dark:bg-[#140E11] text-[#1C1618] dark:text-white' : 'text-[#6B5B61]'
            }`}
          >
            Monthly
          </button>
          <button
            onClick={() => setCycle('annual')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              cycle === 'annual' ? 'bg-white dark:bg-[#140E11] text-[#1C1618] dark:text-white' : 'text-[#6B5B61]'
            }`}
          >
            Annual
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-lg text-xs bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg text-xs bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {plans.map((p) => {
          const isCurrent = currentPlan === p.code;
          const amount = cycle === 'annual' ? p.annualInr : p.monthlyInr;
          return (
            <div
              key={p.code}
              className={`rounded-xl p-6 border flex flex-col justify-between ${
                isCurrent
                  ? 'border-[#681B32] bg-[#FAF4F6] dark:bg-[#241319]'
                  : 'border-[#E6DDD5] dark:border-[#2E2328] bg-white dark:bg-[#1B1417]'
              }`}
            >
              <div>
                <div className="text-xs font-medium text-[#681B32] dark:text-[#F3B7C7]">{p.audience}</div>
                <h3 className="text-lg font-display font-bold mt-1">{p.name}</h3>
                <div className="mt-3 text-2xl font-mono font-bold tabular-nums">
                  {amount === 0 ? '₹0' : formatInr(amount)}
                  <span className="text-xs font-normal text-[#6B5B61] dark:text-[#B7A6AC]">
                    {amount === 0 ? ' / forever' : cycle === 'annual' ? ' / yr' : ' / mo'}
                  </span>
                </div>
                <ul className="mt-5 space-y-2 text-xs text-[#524449] dark:text-[#CBBBC1]">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-[#681B32] dark:text-[#F3B7C7] shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                disabled={isCurrent}
                onClick={() => handleSelectPlan(p.code)}
                className={`mt-6 w-full py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-[#E6DDD5] dark:bg-[#2E2328] text-[#6B5B61] cursor-default'
                    : 'bg-[#681B32] text-white hover:bg-[#521426]'
                }`}
              >
                {isCurrent ? 'Active Plan' : p.code === 'FREE' ? 'Downgrade to Free' : `Upgrade to ${p.name}`}
              </button>
            </div>
          );
        })}
      </div>

      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
        <h2 className="text-base font-semibold mb-4">Subscription Change History</h2>
        {history.length === 0 ? (
          <p className="text-sm text-[#6B5B61]">No plan transitions logged yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                <th className="text-left py-2 font-medium">Date</th>
                <th className="text-left py-2 font-medium">Plan</th>
                <th className="text-left py-2 font-medium">Cycle</th>
                <th className="text-left py-2 font-medium">Status</th>
                <th className="text-right py-2 font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="py-2.5 text-xs">{formatShortDate(h.startedAt)}</td>
                  <td className="py-2.5 font-mono text-xs font-semibold">{h.planCode}</td>
                  <td className="py-2.5 text-xs capitalize">{h.billingCycle}</td>
                  <td className="py-2.5 text-xs capitalize">{h.status}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{formatInr(h.amountInr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export const AdminPortalPage: React.FC = () => {
  const { apiFetch, setAdminSessionToken, refreshProfile } = useAuth();
  const [statusLoading, setStatusLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [passcodeClaimed, setPasscodeClaimed] = useState(false);
  const [envPasscodeSet, setEnvPasscodeSet] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [overview, setOverview] = useState<any>(null);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    try {
      const data = await apiFetch('/api/admin/overview');
      setOverview(data);
    } catch (err: any) {
      setError(err.message);
    }
  }, [apiFetch]);

  useEffect(() => {
    apiFetch<{ envPasscodeSet: boolean; passcodeClaimed: boolean; isAuthorized: boolean }>('/api/admin/status')
      .then((s) => {
        setEnvPasscodeSet(s.envPasscodeSet);
        setPasscodeClaimed(s.passcodeClaimed);
        setAuthorized(s.isAuthorized);
        if (s.isAuthorized) {
          loadOverview();
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setStatusLoading(false));
  }, [apiFetch, loadOverview]);

  const handleAdminUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ authorized: boolean; token: string }>('/api/admin/claim-or-verify', {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      if (res.token) {
        setAdminSessionToken(res.token);
      }
      setAuthorized(true);
      await refreshProfile();
      await loadOverview();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const toggleBizSuspend = async (bizId: number, current: boolean) => {
    await apiFetch(`/api/admin/businesses/${bizId}/suspend`, {
      method: 'PATCH',
      body: JSON.stringify({ isSuspended: !current }),
    });
    await loadOverview();
  };

  const changeBizPlan = async (bizId: number, planCode: string) => {
    await apiFetch(`/api/admin/businesses/${bizId}/plan`, {
      method: 'PATCH',
      body: JSON.stringify({ planCode }),
    });
    await loadOverview();
  };

  const updateSupportTicket = async (id: number, status: string) => {
    await apiFetch(`/api/admin/support/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadOverview();
  };

  if (statusLoading) {
    return <div className="h-48 rounded-xl bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] animate-pulse" />;
  }

  if (!authorized) {
    const isFirstRunClaim = !envPasscodeSet && !passcodeClaimed;
    return (
      <div className="max-w-md mx-auto py-10">
        <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-7">
          <div className="flex items-center gap-2 text-[#681B32] dark:text-[#F3B7C7] mb-2">
            <Lock className="w-4 h-4" />
            <span className="text-xs font-semibold">Protected Super-Admin Portal</span>
          </div>
          <h1 className="text-xl font-display font-bold">
            {isFirstRunClaim ? 'Claim Platform Owner Passcode' : 'Verify Owner Admin Passcode'}
          </h1>
          <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-1.5 leading-relaxed">
            {isFirstRunClaim
              ? 'No OWNER_ADMIN_PASSCODE secret is set yet. Set your initial platform owner passcode (6+ characters) to lock and access the super-admin console.'
              : 'Enter your platform owner passcode to unlock registered businesses, plan controls, and support tickets.'}
          </p>

          {error && (
            <div className="mt-4 p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <form onSubmit={handleAdminUnlock} className="mt-5 space-y-4">
            <input
              required
              minLength={6}
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={isFirstRunClaim ? 'Choose super-admin passcode' : 'Enter super-admin passcode'}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
            />
            <button
              type="submit"
              className="w-full py-2.5 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] cursor-pointer"
            >
              {isFirstRunClaim ? 'Claim & Open Owner Portal' : 'Verify & Open Portal'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const m = overview?.metrics;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold">Owner Administration Portal</h1>
        <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
          Platform-wide business accounts, subscription plans, GMV analytics, and support queue.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {m && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-5">
            <div className="text-xs text-[#6B5B61]">Registered Businesses</div>
            <div className="text-2xl font-mono font-bold tabular-nums mt-1">{m.totalBusinesses}</div>
            <div className="text-xs text-[#681B32] dark:text-[#F3B7C7] mt-1">{m.activeBusinesses} active</div>
          </div>
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-5">
            <div className="text-xs text-[#6B5B61]">Estimated SaaS MRR</div>
            <div className="text-2xl font-mono font-bold tabular-nums mt-1">{formatInr(m.estimatedMrrInr)}</div>
            <div className="text-xs text-[#6B5B61] mt-1">{m.totalUsers} user accounts</div>
          </div>
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-5">
            <div className="text-xs text-[#6B5B61]">Platform GMV</div>
            <div className="text-2xl font-mono font-bold tabular-nums mt-1">{formatInr(m.platformGmvInr)}</div>
          </div>
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-5">
            <div className="text-xs text-[#6B5B61]">Open Support Tickets</div>
            <div className="text-2xl font-mono font-bold tabular-nums mt-1">{m.openSupportTickets}</div>
          </div>
        </div>
      )}

      {/* Registered Businesses */}
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
        <h2 className="text-base font-semibold mb-4">Registered Businesses & Plans</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61]">
                <th className="text-left py-2 font-medium">Business</th>
                <th className="text-left py-2 font-medium">Category & City</th>
                <th className="text-left py-2 font-medium">Plan</th>
                <th className="text-left py-2 font-medium">Status</th>
                <th className="text-right py-2 font-medium">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
              {(overview?.businesses || []).map((b: any) => (
                <tr key={b.id}>
                  <td className="py-3">
                    <div className="font-semibold">{b.name}</div>
                    <div className="text-xs text-[#6B5B61]">{b.email}</div>
                  </td>
                  <td className="py-3 text-xs">{b.category} · {b.city}</td>
                  <td className="py-3">
                    <select
                      value={b.subscriptionPlan}
                      onChange={(e) => changeBizPlan(b.id, e.target.value)}
                      className="px-2 py-1 text-xs font-mono rounded border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                    >
                      <option value="FREE">FREE</option>
                      <option value="BASIC">BASIC</option>
                      <option value="PROFESSIONAL">PROFESSIONAL</option>
                      <option value="BUSINESS_PRO">BUSINESS_PRO</option>
                    </select>
                  </td>
                  <td className="py-3 text-xs font-medium">
                    {b.isSuspended ? (
                      <span className="text-red-700 dark:text-red-300">Suspended</span>
                    ) : (
                      <span className="text-emerald-700 dark:text-emerald-300">Active</span>
                    )}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      onClick={() => toggleBizSuspend(b.id, b.isSuspended)}
                      className="px-3 py-1 text-xs font-medium rounded border border-[#DDD1C7] dark:border-[#34262B] hover:border-[#681B32] cursor-pointer"
                    >
                      {b.isSuspended ? 'Restore' : 'Suspend'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Support Requests */}
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
        <h2 className="text-base font-semibold mb-4">Support & Demo Requests</h2>
        {(overview?.supportRequests || []).length === 0 ? (
          <p className="text-sm text-[#6B5B61]">No support tickets submitted yet.</p>
        ) : (
          <div className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
            {overview.supportRequests.map((s: any) => (
              <div key={s.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-sm">{s.subject}</div>
                  <div className="text-xs text-[#6B5B61]">
                    {s.name} ({s.userEmail}) · {s.category} · {formatShortDate(s.createdAt)}
                  </div>
                  <p className="text-xs mt-1 text-[#524449] dark:text-[#CBBBC1]">{s.message}</p>
                </div>
                <select
                  value={s.status}
                  onChange={(e) => updateSupportTicket(s.id, e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] self-start"
                >
                  <option value="open">open</option>
                  <option value="in_progress">in_progress</option>
                  <option value="resolved">resolved</option>
                </select>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
