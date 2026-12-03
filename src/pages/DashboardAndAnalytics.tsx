import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Download, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { DashboardData, formatInr, formatShortDate, PageRoute } from '../types/vyapaar.ts';
import { RevenueBarChart } from '../components/BrandVisuals.tsx';

export const DashboardPage: React.FC<{ onNavigate: (page: PageRoute) => void }> = ({ onNavigate }) => {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const resp = await apiFetch<DashboardData>('/api/dashboard');
      setData(resp);
    } catch (err: any) {
      setError(err.message || 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleLoadSample = async () => {
    setSeeding(true);
    try {
      await apiFetch('/api/workspace/load-sample', { method: 'POST' });
      await loadDashboard();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSeeding(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 rounded-xl bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-xl bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
        {error}
      </div>
    );
  }

  const kpis = data?.kpis;
  const isEmpty = (kpis?.totalProducts || 0) === 0 && (kpis?.totalOrders || 0) === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Business Overview</h1>
          <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
            Live revenue, inventory alerts, and order throughput across your workspace.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {isEmpty && (
            <button
              onClick={handleLoadSample}
              disabled={seeding}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {seeding ? 'Loading Sample Data...' : 'Load Sample Indian Retail Catalog'}
            </button>
          )}
          <button
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] hover:border-[#681B32] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Revenue', value: formatInr(kpis?.totalRevenueInr || 0), sub: `Monthly: ${formatInr(kpis?.monthlySalesInr || 0)}` },
          { label: 'Weekly Sales (7d)', value: formatInr(kpis?.weeklySalesInr || 0), sub: `Total Orders: ${kpis?.totalOrders || 0}` },
          { label: 'Active Products', value: String(kpis?.totalProducts || 0), sub: `Low-stock alerts: ${kpis?.lowStockCount || 0}` },
          { label: 'Registered Customers', value: String(kpis?.totalCustomers || 0), sub: `Stock value: ${formatInr(kpis?.inventoryValuationInr || 0)}` },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-5"
          >
            <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] font-medium">{card.label}</div>
            <div className="text-2xl font-mono font-bold tabular-nums mt-2 text-[#1C1618] dark:text-[#F6F1EC]">
              {card.value}
            </div>
            <div className="text-xs text-[#681B32] dark:text-[#F3B7C7] mt-1.5 font-mono tabular-nums">
              {card.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Revenue Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <RevenueBarChart
          data={data?.monthlyRevenueSeries || []}
          title="Monthly Sales Revenue"
          subtitle="6-month GST-inclusive sales trajectory in INR"
        />
        <RevenueBarChart
          data={data?.weeklyRevenueSeries || []}
          title="Weekly Daily Sales"
          subtitle="Last 7 days counter & online order volume"
        />
      </div>

      {/* Low Stock Alerts + Best Selling Products */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold">Low-Stock Notifications</h2>
            <button
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-[#681B32] dark:text-[#F3B7C7] hover:underline cursor-pointer"
            >
              Manage Stock
            </button>
          </div>
          {(data?.lowStockProducts || []).length === 0 ? (
            <p className="text-sm text-[#6B5B61] dark:text-[#B7A6AC] py-6">
              All catalog SKUs are above their reorder thresholds.
            </p>
          ) : (
            <div className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
              {data!.lowStockProducts.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{item.name}</div>
                    <div className="text-xs font-mono text-[#6B5B61] dark:text-[#B7A6AC]">
                      {item.sku} · Threshold {item.lowStockThreshold}
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-amber-700 dark:text-amber-300 shrink-0 tabular-nums">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {item.stockQuantity} left
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold">Best-Selling Products</h2>
            <button
              onClick={() => onNavigate('products')}
              className="text-xs font-medium text-[#681B32] dark:text-[#F3B7C7] hover:underline cursor-pointer"
            >
              View Catalog
            </button>
          </div>
          {(data?.bestSellingProducts || []).length === 0 ? (
            <p className="text-sm text-[#6B5B61] dark:text-[#B7A6AC] py-6">
              Create your first order to rank best-selling items.
            </p>
          ) : (
            <div className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
              {data!.bestSellingProducts.map((prod) => (
                <div key={prod.productId} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{prod.name}</div>
                    <div className="text-xs font-mono text-[#6B5B61] dark:text-[#B7A6AC]">
                      {prod.sku} · {prod.unitsSold} units sold
                    </div>
                  </div>
                  <div className="text-sm font-mono font-semibold tabular-nums shrink-0">
                    {formatInr(prod.revenueInr)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold">Recent Transactions</h2>
          <button
            onClick={() => onNavigate('orders')}
            className="text-xs font-medium text-[#681B32] dark:text-[#F3B7C7] hover:underline cursor-pointer"
          >
            All Orders
          </button>
        </div>
        {(data?.recentTransactions || []).length === 0 ? (
          <p className="text-sm text-[#6B5B61] dark:text-[#B7A6AC] py-6">
            No transactions recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                  <th className="text-left py-2.5 font-medium">Invoice #</th>
                  <th className="text-left py-2.5 font-medium">Customer</th>
                  <th className="text-left py-2.5 font-medium">Date</th>
                  <th className="text-left py-2.5 font-medium">Payment</th>
                  <th className="text-left py-2.5 font-medium">Status</th>
                  <th className="text-right py-2.5 font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
                {data!.recentTransactions.map((ord) => (
                  <tr key={ord.id} className="hover:bg-[#FAF6F1] dark:hover:bg-[#21181C]">
                    <td className="py-3 font-mono text-xs font-medium">{ord.orderNumber}</td>
                    <td className="py-3">{ord.customerName}</td>
                    <td className="py-3 text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                      {formatShortDate(ord.createdAt)}
                    </td>
                    <td className="py-3 text-xs">{ord.paymentMethod} · {ord.paymentStatus}</td>
                    <td className="py-3 text-xs capitalize font-medium">{ord.status}</td>
                    <td className="py-3 text-right font-mono font-semibold tabular-nums">
                      {formatInr(ord.totalInr)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export const AnalyticsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<DashboardData>('/api/dashboard')
      .then(setData)
      .finally(() => setLoading(false));
  }, [apiFetch]);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['Metric', 'Value'],
      ['Total Revenue INR', String(data.kpis.totalRevenueInr)],
      ['Monthly Sales INR', String(data.kpis.monthlySalesInr)],
      ['Weekly Sales INR', String(data.kpis.weeklySalesInr)],
      ['Total Orders', String(data.kpis.totalOrders)],
      ['Active Products', String(data.kpis.totalProducts)],
      ['Inventory Valuation INR', String(data.kpis.inventoryValuationInr)],
      ...data.bestSellingProducts.map((p) => [`Best Seller: ${p.name} (${p.sku})`, String(p.revenueInr)]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vyapaaros-sales-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return <div className="h-64 rounded-xl bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Sales & Inventory Analytics</h1>
          <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
            Category valuations, revenue velocity, and top-performing SKUs.
          </p>
        </div>
        <button
          onClick={exportCsv}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[#DDD1C7] dark:border-[#34262B] hover:border-[#681B32] cursor-pointer self-start"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV Report
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <RevenueBarChart
          data={data?.monthlyRevenueSeries || []}
          title="6-Month Revenue Breakdown"
          subtitle="Monthly INR billing totals"
        />
        <RevenueBarChart
          data={data?.weeklyRevenueSeries || []}
          title="7-Day Revenue Breakdown"
          subtitle="Daily INR billing totals"
        />
      </div>

      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
        <h2 className="text-base font-semibold mb-4">Inventory Valuation by Category</h2>
        {(data?.categoryBreakdown || []).length === 0 ? (
          <p className="text-sm text-[#6B5B61] dark:text-[#B7A6AC]">Add products to see category valuation.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                <th className="text-left py-2.5 font-medium">Category</th>
                <th className="text-right py-2.5 font-medium">SKU Count</th>
                <th className="text-right py-2.5 font-medium">Retail Stock Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
              {data!.categoryBreakdown.map((cat) => (
                <tr key={cat.category}>
                  <td className="py-3 font-medium">{cat.category}</td>
                  <td className="py-3 text-right font-mono tabular-nums">{cat.count}</td>
                  <td className="py-3 text-right font-mono font-semibold tabular-nums">
                    {formatInr(cat.stockValueInr)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
