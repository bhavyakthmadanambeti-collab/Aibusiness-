import React, { useCallback, useEffect, useState } from 'react';
import {
  Laptop,
  Monitor,
  RefreshCw,
  Search,
  Smartphone,
  Tablet,
} from 'lucide-react';
import { formatShortDate } from '../types/vyapaar.ts';

interface OwnerDevicesTabProps {
  ownerFetch: <T = any>(url: string, init?: RequestInit) => Promise<T>;
}

const DeviceIcon: React.FC<{ deviceType: string; className?: string }> = ({
  deviceType,
  className = 'w-3.5 h-3.5',
}) => {
  if (deviceType === 'Mobile') return <Smartphone className={className} />;
  if (deviceType === 'Tablet') return <Tablet className={className} />;
  if (deviceType === 'Laptop') return <Laptop className={className} />;
  return <Monitor className={className} />;
};

export const OwnerDevicesTab: React.FC<OwnerDevicesTabProps> = ({ ownerFetch }) => {
  const [summary, setSummary] = useState({
    totalTrackedLogins: 0,
    mobileLogins: 0,
    tabletLogins: 0,
    laptopDesktopLogins: 0,
    multiDeviceCustomers: 0,
  });
  const [perCustomer, setPerCustomer] = useState<any[]>([]);
  const [activity, setActivity] = useState<any[]>([]);
  const [deviceType, setDeviceType] = useState<'all' | 'Mobile' | 'Tablet' | 'Laptop' | 'Desktop'>(
    'all',
  );
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDevices = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (deviceType !== 'all') params.set('deviceType', deviceType);
      if (q.trim()) params.set('q', q.trim());
      const qs = params.toString();
      const data = await ownerFetch(`/api/owner/devices${qs ? `?${qs}` : ''}`);
      setSummary(
        data.summary || {
          totalTrackedLogins: 0,
          mobileLogins: 0,
          tabletLogins: 0,
          laptopDesktopLogins: 0,
          multiDeviceCustomers: 0,
        },
      );
      setPerCustomer(data.perCustomer || []);
      setActivity(data.activity || []);
    } catch (err: any) {
      setError(err.message || 'Could not load customer device activity.');
    } finally {
      setLoading(false);
    }
  }, [deviceType, ownerFetch, q]);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold">Customer Device Activity</h1>
          <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
            Non-invasive device, OS, and browser insights across customer Google sessions. No device fingerprinting is stored.
          </p>
        </div>
        <button
          type="button"
          onClick={loadDevices}
          className="min-h-[40px] self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Summary KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        {[
          {
            label: 'Total Tracked Logins',
            val: summary.totalTrackedLogins,
            sub: 'Google sign-in events',
          },
          {
            label: 'Mobile Logins',
            val: summary.mobileLogins,
            sub: 'Android & iOS phones',
          },
          {
            label: 'Tablet Logins',
            val: summary.tabletLogins,
            sub: 'iPad & Android tablets',
          },
          {
            label: 'Laptop & Desktop',
            val: summary.laptopDesktopLogins,
            sub: 'Windows, Mac & Linux',
          },
          {
            label: 'Multi-Device Shoppers',
            val: summary.multiDeviceCustomers,
            sub: 'Synced across 2+ devices',
          },
        ].map((k) => (
          <div
            key={k.label}
            className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4"
          >
            <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">{k.label}</div>
            <div className="text-2xl font-mono font-bold tabular-nums mt-1">{k.val}</div>
            <div className="text-[11px] font-mono text-[#681B32] dark:text-[#F3B7C7] mt-1">
              {k.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Search & Device Type Filter */}
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 md:max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B5B61]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search customer, email, OS, or browser..."
            className="w-full min-h-[42px] pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#F2EAE2] dark:bg-[#22191D] rounded-lg overflow-x-auto max-w-full">
          {(['all', 'Mobile', 'Tablet', 'Laptop', 'Desktop'] as const).map((dt) => (
            <button
              key={dt}
              type="button"
              onClick={() => setDeviceType(dt)}
              className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                deviceType === dt
                  ? 'bg-white dark:bg-[#140E11] text-[#1C1618] dark:text-white shadow-xs'
                  : 'text-[#6B5B61] dark:text-[#B7A6AC]'
              }`}
            >
              {dt === 'all' ? 'All Devices' : dt}
            </button>
          ))}
        </div>
      </div>

      {/* Distinct Devices Per Customer */}
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold">Devices Used Per Customer Account</h2>
          <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
            Customers using the same Google account across phone and laptop share a synchronized cart, saved wishlist, and order history.
          </p>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-[#6B5B61]">Loading device summary...</div>
        ) : perCustomer.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#6B5B61]">
            No customer device sessions match the current filter.
          </div>
        ) : (
          <>
            {/* Mobile Compact Cards */}
            <div className="md:hidden space-y-3">
              {perCustomer.map((item) => (
                <div
                  key={item.customerId}
                  className="p-3.5 rounded-xl bg-[#FAF6F1] dark:bg-[#140E11] border border-[#E6DDD5] dark:border-[#2E2328] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-semibold text-[#681B32] dark:text-[#F3B7C7]">
                        {item.customerCode}
                      </div>
                      <div className="text-sm font-semibold truncate">{item.name}</div>
                      <div className="text-[11px] text-[#6B5B61] truncate">{item.googleEmail}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-bold tabular-nums">
                        {item.distinctDevicesCount} device{item.distinctDevicesCount === 1 ? '' : 's'}
                      </div>
                      <div className="text-[11px] font-mono text-[#6B5B61] tabular-nums">
                        {item.totalLogins} logins
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(item.devices || []).map((d: any, idx: number) => (
                      <span
                        key={`${d.deviceType}-${d.osName}-${d.browserName}-${idx}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] text-[11px] font-mono"
                      >
                        <DeviceIcon deviceType={d.deviceType} className="w-3 h-3 text-[#681B32] dark:text-[#F3B7C7]" />
                        {d.deviceType} · {d.osName} · {d.browserName}
                      </span>
                    ))}
                  </div>
                  <div className="text-[11px] font-mono text-[#6B5B61]">
                    Last login: {item.lastLoginAt ? formatShortDate(item.lastLoginAt) : '—'}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop & Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61]">
                    <th className="text-left py-2.5 pr-3 font-medium">Customer ID</th>
                    <th className="text-left py-2.5 pr-3 font-medium">Customer</th>
                    <th className="text-right py-2.5 pr-3 font-medium">Distinct Devices</th>
                    <th className="text-left py-2.5 pr-3 font-medium">Platforms & Browsers</th>
                    <th className="text-right py-2.5 pr-3 font-medium">Logins</th>
                    <th className="text-left py-2.5 font-medium">Last Login</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
                  {perCustomer.map((item) => (
                    <tr key={item.customerId}>
                      <td className="py-3 pr-3 font-mono text-xs font-semibold whitespace-nowrap">
                        {item.customerCode}
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        <div className="font-semibold">{item.name}</div>
                        <div className="text-[#6B5B61]">{item.googleEmail}</div>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono text-xs font-bold tabular-nums">
                        {item.distinctDevicesCount}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex flex-wrap gap-1.5">
                          {(item.devices || []).map((d: any, idx: number) => (
                            <span
                              key={`${d.deviceType}-${d.osName}-${d.browserName}-${idx}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FAF6F1] dark:bg-[#140E11] border border-[#E6DDD5] dark:border-[#2E2328] text-[11px] font-mono"
                            >
                              <DeviceIcon deviceType={d.deviceType} className="w-3 h-3 text-[#681B32] dark:text-[#F3B7C7]" />
                              {d.deviceType} · {d.osName} · {d.browserName} ({d.count})
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono text-xs tabular-nums">
                        {item.totalLogins}
                      </td>
                      <td className="py-3 text-xs font-mono whitespace-nowrap">
                        {item.lastLoginAt ? formatShortDate(item.lastLoginAt) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Recent Device Login Activity Feed */}
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4 sm:p-6 space-y-4">
        <h2 className="text-base font-semibold">Recent Device & Browser Login Activity</h2>

        {activity.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#6B5B61]">
            No device activity logs recorded yet.
          </div>
        ) : (
          <>
            {/* Mobile Compact Cards */}
            <div className="md:hidden space-y-2.5">
              {activity.slice(0, 50).map((row) => (
                <div
                  key={row.id}
                  className="p-3 rounded-lg bg-[#FAF6F1] dark:bg-[#140E11] border border-[#E6DDD5] dark:border-[#2E2328] flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">
                      {row.customerName}{' '}
                      <span className="font-mono text-[#681B32] dark:text-[#F3B7C7]">
                        ({row.customerCode})
                      </span>
                    </div>
                    <div className="text-[11px] text-[#6B5B61] truncate">{row.googleEmail}</div>
                    <div className="mt-1 inline-flex items-center gap-1.5 font-mono text-[11px]">
                      <DeviceIcon deviceType={row.deviceType} className="w-3.5 h-3.5 text-[#681B32] dark:text-[#F3B7C7]" />
                      <span>
                        {row.deviceType} · {row.osName} · {row.browserName}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono text-[11px]">
                    <div className="capitalize font-semibold">
                      {String(row.eventType).replace(/_/g, ' ')}
                    </div>
                    <div className="text-[#6B5B61] mt-0.5">{formatShortDate(row.createdAt)}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61]">
                    <th className="text-left py-2.5 pr-3 font-medium">Customer</th>
                    <th className="text-left py-2.5 pr-3 font-medium">Device Type</th>
                    <th className="text-left py-2.5 pr-3 font-medium">Operating System</th>
                    <th className="text-left py-2.5 pr-3 font-medium">Browser</th>
                    <th className="text-left py-2.5 pr-3 font-medium">Event</th>
                    <th className="text-left py-2.5 font-medium">Login Date & Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
                  {activity.slice(0, 100).map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 pr-3 text-xs">
                        <span className="font-mono font-semibold text-[#681B32] dark:text-[#F3B7C7] mr-1.5">
                          {row.customerCode}
                        </span>
                        <span className="font-medium">{row.customerName}</span>
                      </td>
                      <td className="py-2.5 pr-3 text-xs font-mono">
                        <span className="inline-flex items-center gap-1.5">
                          <DeviceIcon deviceType={row.deviceType} className="w-3.5 h-3.5 text-[#681B32] dark:text-[#F3B7C7]" />
                          {row.deviceType}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-xs font-mono">{row.osName}</td>
                      <td className="py-2.5 pr-3 text-xs font-mono">{row.browserName}</td>
                      <td className="py-2.5 pr-3 text-xs capitalize font-semibold">
                        {String(row.eventType).replace(/_/g, ' ')}
                      </td>
                      <td className="py-2.5 text-xs font-mono whitespace-nowrap text-[#6B5B61]">
                        {formatShortDate(row.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
