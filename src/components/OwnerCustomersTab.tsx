import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Download,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { formatInr, formatShortDate } from '../types/vyapaar.ts';

interface OwnerCustomersTabProps {
  ownerFetch: <T = any>(url: string, init?: RequestInit) => Promise<T>;
  getOwnerToken: () => string | null;
}

export const OwnerCustomersTab: React.FC<OwnerCustomersTabProps> = ({
  ownerFetch,
  getOwnerToken,
}) => {
  const [summary, setSummary] = useState({
    totalRegisteredCustomers: 0,
    currentlyActiveCustomers: 0,
    newCustomers: 0,
    totalCustomerAccounts: 0,
    blockedCustomers: 0,
    totalLogins: 0,
  });
  const [customers, setCustomers] = useState<any[]>([]);
  const [loginHistory, setLoginHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Search & Filters
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [regPeriod, setRegPeriod] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [activityFilter, setActivityFilter] = useState<
    'all' | 'active_24h' | 'active_7d' | 'inactive_30d'
  >('all');

  // Detail Modal
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<any>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [blockReason, setBlockReason] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const buildQueryParams = useCallback(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (regPeriod !== 'all') params.set('regPeriod', regPeriod);
    if (activityFilter !== 'all') params.set('activity', activityFilter);
    return params.toString();
  }, [q, statusFilter, regPeriod, activityFilter]);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = buildQueryParams();
      const data = await ownerFetch(`/api/owner/customers${qs ? `?${qs}` : ''}`);
      setSummary(
        data.summary || {
          totalRegisteredCustomers: 0,
          currentlyActiveCustomers: 0,
          newCustomers: 0,
          totalCustomerAccounts: 0,
          blockedCustomers: 0,
          totalLogins: 0,
        },
      );
      setCustomers(data.customers || []);
      setLoginHistory(data.loginHistory || []);
    } catch (err: any) {
      setError(err.message || 'Could not load customer management data.');
    } finally {
      setLoading(false);
    }
  }, [buildQueryParams, ownerFetch]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const openCustomerDetail = async (id: number) => {
    setSelectedId(id);
    setDetailLoading(true);
    setDetailData(null);
    setBlockReason('');
    setConfirmDelete(false);
    try {
      const data = await ownerFetch(`/api/owner/customers/${id}`);
      setDetailData(data);
    } catch (err: any) {
      setError(err.message || 'Could not load customer details.');
      setSelectedId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleStatusToggle = async (customerId: number, nextStatus: 'active' | 'blocked') => {
    setActionBusy(true);
    setError('');
    setNotice('');
    try {
      await ownerFetch(`/api/owner/customers/${customerId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          reason: blockReason.trim() || undefined,
        }),
      });
      setNotice(
        nextStatus === 'blocked'
          ? 'Customer account blocked and active sessions revoked immediately.'
          : 'Customer account reactivated cleanly.',
      );
      setBlockReason('');
      await Promise.all([loadCustomers(), openCustomerDetail(customerId)]);
    } catch (err: any) {
      setError(err.message || 'Could not update customer status.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteCustomer = async (customerId: number) => {
    setActionBusy(true);
    setError('');
    setNotice('');
    try {
      await ownerFetch(`/api/owner/customers/${customerId}`, {
        method: 'DELETE',
      });
      setSelectedId(null);
      setDetailData(null);
      setConfirmDelete(false);
      setNotice('Customer profile deleted. Statutory order and UPI records remain anonymized.');
      await loadCustomers();
    } catch (err: any) {
      setError(err.message || 'Could not delete customer.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleExportCsv = async () => {
    setError('');
    try {
      const token = getOwnerToken();
      const qs = buildQueryParams();
      const res = await fetch(`/api/owner/customers/export${qs ? `?${qs}` : ''}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        throw new Error('Could not export CSV.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `vyapaaros-customers-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err.message || 'Could not download CSV.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Customer Management</h1>
          <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
            All Google-authenticated customers, login activity, order totals, and account access controls.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadCustomers}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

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

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          {
            label: 'Total Registered (Google)',
            val: String(summary.totalRegisteredCustomers),
            sub: 'Verified Google accounts',
          },
          {
            label: 'Currently Active',
            val: String(summary.currentlyActiveCustomers),
            sub: 'Live session or active 24h',
          },
          {
            label: 'New Customers (7d)',
            val: String(summary.newCustomers),
            sub: 'Registered past 7 days',
          },
          {
            label: 'Total Customer Accounts',
            val: String(summary.totalCustomerAccounts),
            sub: `${summary.blockedCustomers} blocked`,
          },
          {
            label: 'Customer Login Activity',
            val: String(summary.totalLogins),
            sub: 'Cumulative verified logins',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4"
          >
            <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">{kpi.label}</div>
            <div className="text-2xl font-mono font-bold tabular-nums mt-1">{kpi.val}</div>
            <div className="text-[11px] font-mono text-[#681B32] dark:text-[#F3B7C7] mt-1">
              {kpi.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Search & Filters */}
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="relative md:col-span-5">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B5B61]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, Google email, or Customer ID (CUST-...)"
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
          />
        </div>
        <div className="md:col-span-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            aria-label="Account status filter"
            className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="blocked">Blocked Only</option>
          </select>
        </div>
        <div className="md:col-span-2">
          <select
            value={regPeriod}
            onChange={(e) => setRegPeriod(e.target.value as any)}
            aria-label="Registration date filter"
            className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
          >
            <option value="all">All Registration Dates</option>
            <option value="today">Registered Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            value={activityFilter}
            onChange={(e) => setActivityFilter(e.target.value as any)}
            aria-label="Login activity filter"
            className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
          >
            <option value="all">All Login Activity</option>
            <option value="active_24h">Logged in last 24h</option>
            <option value="active_7d">Logged in last 7 days</option>
            <option value="inactive_30d">Inactive 30+ days</option>
          </select>
        </div>
      </div>

      {/* Customer Directory: Mobile Cards + Desktop Table */}
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4 sm:p-6">
        {loading ? (
          <div className="py-10 text-center text-xs text-[#6B5B61]">Loading customers...</div>
        ) : customers.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#6B5B61]">
            No customer records match the selected search or filters.
          </div>
        ) : (
          <>
            {/* Compact Mobile Cards */}
            <div className="md:hidden space-y-3">
              {customers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => openCustomerDetail(c.id)}
                  className="w-full text-left p-3.5 rounded-xl bg-[#FAF6F1] dark:bg-[#140E11] border border-[#E6DDD5] dark:border-[#2E2328] space-y-2.5 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {c.profilePictureUrl ? (
                        <img
                          src={c.profilePictureUrl}
                          alt={c.name}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-lg object-cover border border-[#E6DDD5] dark:border-[#2E2328] shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-[#681B32] text-white text-xs font-bold flex items-center justify-center shrink-0">
                          {String(c.name || '?').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-semibold text-[#681B32] dark:text-[#F3B7C7]">
                          {c.customerCode}
                        </div>
                        <div className="text-sm font-semibold truncate">{c.name}</div>
                        <div className="text-[11px] text-[#6B5B61] truncate">{c.googleEmail || '—'}</div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                        c.accountStatus === 'blocked'
                          ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                          : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {c.accountStatus}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E6DDD5] dark:border-[#2E2328] text-[11px] font-mono tabular-nums">
                    <div>
                      <span className="text-[#6B5B61] block">Logins</span>
                      <span className="font-semibold">{c.loginCount}</span>
                    </div>
                    <div>
                      <span className="text-[#6B5B61] block">Orders</span>
                      <span className="font-semibold">{c.ordersCount}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[#6B5B61] block">Spent</span>
                      <span className="font-bold text-[#681B32] dark:text-[#F3B7C7]">
                        {formatInr(c.totalSpentInr)}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61]">
                    <th className="text-left py-2.5 pr-3 font-medium">Customer ID</th>
                    <th className="text-left py-2.5 pr-3 font-medium">Profile</th>
                    <th className="text-left py-2.5 pr-3 font-medium">Name</th>
                    <th className="text-left py-2.5 pr-3 font-medium">Email</th>
                    <th className="text-left py-2.5 pr-3 font-medium">Registration</th>
                    <th className="text-left py-2.5 pr-3 font-medium">Last Login</th>
                    <th className="text-right py-2.5 pr-3 font-medium">Login Count</th>
                    <th className="text-right py-2.5 pr-3 font-medium">Orders</th>
                    <th className="text-right py-2.5 pr-3 font-medium">Total Spent</th>
                    <th className="text-left py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
                  {customers.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => openCustomerDetail(c.id)}
                      className="hover:bg-[#FAF6F1] dark:hover:bg-[#23191D] cursor-pointer transition-colors"
                    >
                      <td className="py-3 pr-3 font-mono text-xs font-semibold whitespace-nowrap">
                        {c.customerCode}
                      </td>
                      <td className="py-3 pr-3">
                        {c.profilePictureUrl ? (
                          <img
                            src={c.profilePictureUrl}
                            alt={c.name}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-lg object-cover border border-[#E6DDD5] dark:border-[#2E2328]"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-[#681B32] text-white text-xs font-bold flex items-center justify-center">
                            {String(c.name || '?').charAt(0).toUpperCase()}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-xs font-semibold whitespace-nowrap">{c.name}</td>
                      <td className="py-3 pr-3 text-xs text-[#524449] dark:text-[#CBBBC1]">
                        {c.googleEmail || '—'}
                      </td>
                      <td className="py-3 pr-3 text-xs font-mono whitespace-nowrap">
                        {formatShortDate(c.createdAt)}
                      </td>
                      <td className="py-3 pr-3 text-xs font-mono whitespace-nowrap">
                        {c.lastLoginAt ? formatShortDate(c.lastLoginAt) : 'Never'}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono text-xs tabular-nums">
                        {c.loginCount}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono text-xs tabular-nums">
                        {c.ordersCount}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono text-xs font-semibold tabular-nums">
                        {formatInr(c.totalSpentInr)}
                      </td>
                      <td className="py-3 text-xs whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold capitalize ${
                            c.accountStatus === 'blocked'
                              ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {c.accountStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Recent Customer Login History Panel */}
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
        <h2 className="text-base font-semibold mb-3">Recent Customer Login History</h2>
        {loginHistory.length === 0 ? (
          <p className="text-xs text-[#6B5B61]">No Google customer sign-in events recorded yet.</p>
        ) : (
          <div className="divide-y divide-[#F0E8E1] dark:divide-[#271D21] max-h-64 overflow-y-auto text-xs">
            {loginHistory.map((h) => (
              <div
                key={h.id}
                onClick={() => openCustomerDetail(h.customerId)}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer hover:bg-[#FAF6F1] dark:hover:bg-[#23191D] px-2 rounded"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono font-semibold text-[#681B32] dark:text-[#F3B7C7]">
                    {h.customerCode}
                  </span>
                  <span className="font-medium truncate">{h.customerName}</span>
                  <span className="text-[#6B5B61] truncate">({h.googleEmail})</span>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono">
                  <span
                    className={`capitalize font-semibold ${
                      h.eventType === 'blocked_attempt'
                        ? 'text-red-600'
                        : h.eventType === 'logout'
                          ? 'text-[#6B5B61]'
                          : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {h.eventType.replace(/_/g, ' ')}
                  </span>
                  <span className="text-[#6B5B61]">{formatShortDate(h.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Customer Detail Modal */}
      {selectedId !== null && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-[#E6DDD5] dark:border-[#2E2328] pb-4">
              <div className="flex items-center gap-3">
                {detailData?.customer?.profilePictureUrl ? (
                  <img
                    src={detailData.customer.profilePictureUrl}
                    alt={detailData.customer.name}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover border border-[#E6DDD5]"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-[#681B32] text-white font-bold flex items-center justify-center">
                    {String(detailData?.customer?.name || 'C').charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="text-xs font-mono text-[#681B32] dark:text-[#F3B7C7]">
                    {detailData?.customer?.customerCode || `CUST-${selectedId}`}
                  </div>
                  <h3 className="text-xl font-display font-bold">
                    {detailData?.customer?.name || 'Loading customer...'}
                  </h3>
                  <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                    {detailData?.customer?.googleEmail}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSelectedId(null)}
                className="p-1.5 cursor-pointer"
                aria-label="Close customer details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailLoading || !detailData ? (
              <div className="py-10 text-center text-xs text-[#6B5B61]">
                Loading complete customer profile...
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-[#FAF6F1] dark:bg-[#140E11] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4">
                  <div>
                    <div className="text-[#6B5B61]">Account Status</div>
                    <div
                      className={`font-semibold capitalize mt-0.5 ${
                        detailData.customer.accountStatus === 'blocked'
                          ? 'text-red-700 dark:text-red-300'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {detailData.customer.accountStatus}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6B5B61]">Total Logins</div>
                    <div className="font-mono font-bold mt-0.5">{detailData.customer.loginCount}</div>
                  </div>
                  <div>
                    <div className="text-[#6B5B61]">Orders Placed</div>
                    <div className="font-mono font-bold mt-0.5">{detailData.customer.ordersCount}</div>
                  </div>
                  <div>
                    <div className="text-[#6B5B61]">Total Spent</div>
                    <div className="font-mono font-bold mt-0.5">
                      {formatInr(detailData.customer.totalSpentInr)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6B5B61]">Registered On</div>
                    <div className="font-mono mt-0.5">
                      {formatShortDate(detailData.customer.createdAt)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6B5B61]">Last Login</div>
                    <div className="font-mono mt-0.5">
                      {detailData.customer.lastLoginAt
                        ? formatShortDate(detailData.customer.lastLoginAt)
                        : 'Never'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6B5B61]">Last Order</div>
                    <div className="font-mono mt-0.5">
                      {detailData.customer.lastOrderAt
                        ? formatShortDate(detailData.customer.lastOrderAt)
                        : 'No orders'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6B5B61]">Phone</div>
                    <div className="font-mono mt-0.5">{detailData.customer.phone || '—'}</div>
                  </div>
                </div>

                {/* Owner Controls: Block / Unblock / Delete */}
                <div className="p-4 rounded-xl border border-[#E6DDD5] dark:border-[#2E2328] space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <ShieldAlert className="w-4 h-4 text-[#681B32] dark:text-[#F3B7C7]" />
                    Owner Account Controls
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      value={blockReason}
                      onChange={(e) => setBlockReason(e.target.value)}
                      placeholder="Optional note / reason for status change"
                      className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                    />
                    {detailData.customer.accountStatus === 'blocked' ? (
                      <button
                        disabled={actionBusy}
                        onClick={() => handleStatusToggle(detailData.customer.id, 'active')}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Unblock Customer
                      </button>
                    ) : (
                      <button
                        disabled={actionBusy}
                        onClick={() => handleStatusToggle(detailData.customer.id, 'blocked')}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-700 text-white hover:bg-amber-800 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Block Customer
                      </button>
                    )}

                    {!confirmDelete ? (
                      <button
                        disabled={actionBusy}
                        onClick={() => setConfirmDelete(true)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-red-300 text-red-700 dark:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          disabled={actionBusy}
                          onClick={() => handleDeleteCustomer(detailData.customer.id)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg bg-red-700 text-white cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Confirm Delete
                        </button>
                        <button
                          onClick={() => setConfirmDelete(false)}
                          className="px-2.5 py-2 text-xs rounded-lg border border-[#DDD1C7] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Order & Payment History */}
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold">Order History & UPI Payment Status</h4>
                  {(detailData.orders || []).length === 0 ? (
                    <p className="text-xs text-[#6B5B61]">No orders placed yet.</p>
                  ) : (
                    <div className="divide-y divide-[#F0E8E1] dark:divide-[#271D21] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl px-4">
                      {detailData.orders.map((ord: any) => (
                        <div
                          key={ord.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-mono font-semibold">
                              {ord.orderNumber}{' '}
                              <span className="font-normal text-[#6B5B61]">
                                · {formatShortDate(ord.createdAt)}
                              </span>
                            </div>
                            <div className="text-[#524449] dark:text-[#CBBBC1] mt-0.5">
                              {(ord.items || [])
                                .map((it: any) => `${it.productName} × ${it.quantity}`)
                                .join(', ') || 'Storefront order'}
                            </div>
                          </div>
                          <div className="flex items-center gap-4 shrink-0 font-mono">
                            <span className="capitalize">Order: {ord.status}</span>
                            <span className="capitalize font-semibold">
                              Pay: {ord.paymentStatus}
                            </span>
                            <span className="font-bold tabular-nums">{formatInr(ord.totalInr)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Complete Customer Login History */}
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold">Google Sign-In & Session History</h4>
                  {(detailData.loginHistory || []).length === 0 ? (
                    <p className="text-xs text-[#6B5B61]">No login records found.</p>
                  ) : (
                    <div className="divide-y divide-[#F0E8E1] dark:divide-[#271D21] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl px-4 max-h-48 overflow-y-auto text-xs">
                      {detailData.loginHistory.map((lh: any) => (
                        <div key={lh.id} className="py-2 flex justify-between gap-4 font-mono">
                          <div>
                            <span className="capitalize font-semibold">
                              {String(lh.eventType).replace(/_/g, ' ')}
                            </span>{' '}
                            · <span className="text-[#6B5B61]">{lh.googleEmail}</span>
                          </div>
                          <div className="text-[#6B5B61]">{formatShortDate(lh.createdAt)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
