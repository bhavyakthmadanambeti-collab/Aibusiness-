import React, { useCallback, useEffect, useState } from 'react';
import { FileText, MessageSquare, Plus, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { Customer, formatInr, formatShortDate, Order, Product } from '../types/vyapaar.ts';
import { InvoiceModal } from '../components/BrandVisuals.tsx';

export const OrdersPage: React.FC = () => {
  const { apiFetch, business } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);

  const [orderForm, setOrderForm] = useState({
    customerId: '',
    customerName: '',
    customerPhone: '',
    paymentMethod: 'UPI' as 'UPI' | 'Cash' | 'Card' | 'Bank Transfer',
    paymentStatus: 'paid' as 'paid' | 'unpaid',
    gstRatePercent: '3',
    deliveryPartner: 'Store Counter',
    trackingCode: '',
    items: [{ productId: '', quantity: 1 }],
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (q) params.set('q', q);

      const [ordRes, prodRes, custRes] = await Promise.all([
        apiFetch<{ orders: Order[] }>(`/api/orders?${params.toString()}`),
        apiFetch<{ products: Product[] }>('/api/products'),
        apiFetch<{ customers: Customer[] }>('/api/customers'),
      ]);
      setOrders(ordRes.orders);
      setProducts(prodRes.products);
      setCustomers(custRes.customers);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, statusFilter, q]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSelectCustomer = (custId: string) => {
    const found = customers.find((c) => String(c.id) === custId);
    setOrderForm((f) => ({
      ...f,
      customerId: custId,
      customerName: found ? found.name : f.customerName,
      customerPhone: found ? found.phone : f.customerPhone,
    }));
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const validItems = orderForm.items
        .filter((i) => i.productId && i.quantity > 0)
        .map((i) => ({ productId: Number(i.productId), quantity: Number(i.quantity) }));
      if (validItems.length === 0) {
        setError('Please select at least one product.');
        return;
      }
      await apiFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerId: orderForm.customerId ? Number(orderForm.customerId) : undefined,
          customerName: orderForm.customerName,
          customerPhone: orderForm.customerPhone,
          paymentMethod: orderForm.paymentMethod,
          paymentStatus: orderForm.paymentStatus,
          gstRatePercent: Number(orderForm.gstRatePercent),
          deliveryPartner: orderForm.deliveryPartner,
          trackingCode: orderForm.trackingCode,
          items: validItems,
        }),
      });
      setCreateOpen(false);
      setOrderForm({
        customerId: '',
        customerName: '',
        customerPhone: '',
        paymentMethod: 'UPI',
        paymentStatus: 'paid',
        gstRatePercent: '3',
        deliveryPartner: 'Store Counter',
        trackingCode: '',
        items: [{ productId: products[0] ? String(products[0].id) : '', quantity: 1 }],
      });
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const updateOrderStatus = async (orderId: number, status: string) => {
    try {
      await apiFetch(`/api/orders/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Orders & GST Invoices</h1>
          <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
            Create bills, update fulfillment stages, track courier shipments, and print GST invoices.
          </p>
        </div>
        <button
          onClick={() => {
            if (products[0] && !orderForm.items[0].productId) {
              setOrderForm((f) => ({ ...f, items: [{ productId: String(products[0].id), quantity: 1 }] }));
            }
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] self-start cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Create Order
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B5B61]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search invoice # or customer..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
          />
        </div>
        <div className="flex flex-wrap gap-1 p-1 bg-[#F2EAE2] dark:bg-[#22191D] rounded-lg">
          {['all', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 text-xs font-medium capitalize rounded-md cursor-pointer ${
                statusFilter === st
                  ? 'bg-white dark:bg-[#140E11] text-[#1C1618] dark:text-white'
                  : 'text-[#6B5B61] dark:text-[#B7A6AC]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
        {loading ? (
          <div className="h-40 animate-pulse bg-[#F4ECE6] dark:bg-[#23191D] rounded-lg" />
        ) : orders.length === 0 ? (
          <p className="text-sm text-[#6B5B61] dark:text-[#B7A6AC] py-8 text-center">
            No orders found for the current filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                  <th className="text-left py-2.5 font-medium">Order #</th>
                  <th className="text-left py-2.5 font-medium">Customer</th>
                  <th className="text-left py-2.5 font-medium">Delivery</th>
                  <th className="text-left py-2.5 font-medium">Stage</th>
                  <th className="text-right py-2.5 font-medium">Total (INR)</th>
                  <th className="text-right py-2.5 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
                {orders.map((ord) => (
                  <tr key={ord.id}>
                    <td className="py-3">
                      <div className="font-mono text-xs font-semibold">{ord.orderNumber}</div>
                      <div className="text-[11px] text-[#6B5B61] dark:text-[#B7A6AC]">
                        {formatShortDate(ord.createdAt)}
                      </div>
                    </td>
                    <td className="py-3">
                      <div className="font-medium">{ord.customerName}</div>
                      <div className="text-xs font-mono text-[#6B5B61] dark:text-[#B7A6AC]">
                        {ord.customerPhone}
                      </div>
                    </td>
                    <td className="py-3 text-xs">
                      <div>{ord.deliveryPartner || 'Store Counter'}</div>
                      {ord.trackingCode && (
                        <div className="font-mono text-[#6B5B61] dark:text-[#B7A6AC]">{ord.trackingCode}</div>
                      )}
                    </td>
                    <td className="py-3">
                      <select
                        value={ord.status}
                        onChange={(e) => updateOrderStatus(ord.id, e.target.value)}
                        className="px-2.5 py-1 text-xs rounded-md border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] capitalize"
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
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] hover:border-[#681B32] cursor-pointer"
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
        )}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-display font-bold">Create GST Order</h2>
              <button onClick={() => setCreateOpen(false)} className="p-1.5 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateOrder} className="space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Select Existing Customer (Optional)</label>
                <select
                  value={orderForm.customerId}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                >
                  <option value="">Walk-in / New Customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone}) · {c.segment}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Customer Name</label>
                  <input
                    required
                    value={orderForm.customerName}
                    onChange={(e) => setOrderForm({ ...orderForm, customerName: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Phone Number</label>
                  <input
                    required
                    value={orderForm.customerPhone}
                    onChange={(e) => setOrderForm({ ...orderForm, customerPhone: e.target.value })}
                    placeholder="+91 98290 00000"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
              </div>

              <div className="space-y-2 border-t border-b border-[#E6DDD5] dark:border-[#2E2328] py-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Line Items</span>
                  <button
                    type="button"
                    onClick={() =>
                      setOrderForm((f) => ({
                        ...f,
                        items: [...f.items, { productId: products[0] ? String(products[0].id) : '', quantity: 1 }],
                      }))
                    }
                    className="text-xs font-medium text-[#681B32] dark:text-[#F3B7C7] hover:underline cursor-pointer"
                  >
                    + Add Line Item
                  </button>
                </div>
                {orderForm.items.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-3">
                    <select
                      required
                      value={item.productId}
                      onChange={(e) => {
                        const next = [...orderForm.items];
                        next[idx].productId = e.target.value;
                        setOrderForm({ ...orderForm, items: next });
                      }}
                      className="flex-1 px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                    >
                      <option value="">Select Product...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name} ({formatInr(p.priceInr)} · Stock {p.stockQuantity})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      value={item.quantity}
                      onChange={(e) => {
                        const next = [...orderForm.items];
                        next[idx].quantity = Number(e.target.value) || 1;
                        setOrderForm({ ...orderForm, items: next });
                      }}
                      className="w-20 px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Payment Mode</label>
                  <select
                    value={orderForm.paymentMethod}
                    onChange={(e) => setOrderForm({ ...orderForm, paymentMethod: e.target.value as any })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Card">Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">GST %</label>
                  <select
                    value={orderForm.gstRatePercent}
                    onChange={(e) => setOrderForm({ ...orderForm, gstRatePercent: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  >
                    <option value="0">0% (Exempt)</option>
                    <option value="3">3% (Gold & Jewellery)</option>
                    <option value="5">5% (Apparel / Essentials)</option>
                    <option value="12">12% (Standard)</option>
                    <option value="18">18% (Electronics / B2B)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Delivery Partner</label>
                  <input
                    value={orderForm.deliveryPartner}
                    onChange={(e) => setOrderForm({ ...orderForm, deliveryPartner: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white cursor-pointer"
                >
                  Confirm Order & Deduct Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {invoiceOrder && (
        <InvoiceModal order={invoiceOrder} business={business} onClose={() => setInvoiceOrder(null)} />
      )}
    </div>
  );
};

export const CustomersPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [q, setQ] = useState('');
  const [segment, setSegment] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<{ customer: Customer; orders: Order[] } | null>(null);
  const [waModalCust, setWaModalCust] = useState<Customer | null>(null);
  const [waTemplate, setWaTemplate] = useState<'order_confirmation' | 'payment_reminder' | 'delivery_update' | 'promotional'>('order_confirmation');
  const [waBody, setWaBody] = useState('');
  const [waNotice, setWaNotice] = useState('');

  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    city: '',
    segment: 'Regular' as 'VIP' | 'Repeat' | 'Regular' | 'Wholesale',
    whatsappOptIn: true,
    notes: '',
  });

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (segment !== 'All') params.set('segment', segment);
      const data = await apiFetch<{ customers: Customer[] }>(`/api/customers?${params.toString()}`);
      setCustomers(data.customers);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, q, segment]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/customers', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setCreateOpen(false);
      setForm({ name: '', phone: '', email: '', city: '', segment: 'Regular', whatsappOptIn: true, notes: '' });
      await loadCustomers();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openProfile = async (id: number) => {
    try {
      const data = await apiFetch<{ customer: Customer; orders: Order[] }>(`/api/customers/${id}`);
      setSelectedProfile(data);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const toggleConsent = async (cust: Customer) => {
    try {
      await apiFetch(`/api/customers/${cust.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ whatsappOptIn: !cust.whatsappOptIn }),
      });
      await loadCustomers();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSendWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waModalCust) return;
    setError('');
    setWaNotice('');
    try {
      const res = await apiFetch<{ notice: string }>('/api/whatsapp/send', {
        method: 'POST',
        body: JSON.stringify({
          customerId: waModalCust.id,
          templateType: waTemplate,
          messageBody: waBody,
        }),
      });
      setWaNotice(res.notice);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Customers & CRM</h1>
          <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
            Track buyer profiles, lifetime INR spend, segments, and WhatsApp Business opt-in consent.
          </p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] self-start cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Register Customer
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B5B61]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search customer name, phone, or city..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
          />
        </div>
        <div className="flex flex-wrap gap-1 p-1 bg-[#F2EAE2] dark:bg-[#22191D] rounded-lg">
          {['All', 'VIP', 'Repeat', 'Regular', 'Wholesale'].map((seg) => (
            <button
              key={seg}
              onClick={() => setSegment(seg)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                segment === seg
                  ? 'bg-white dark:bg-[#140E11] text-[#1C1618] dark:text-white'
                  : 'text-[#6B5B61] dark:text-[#B7A6AC]'
              }`}
            >
              {seg}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
        {loading ? (
          <div className="h-32 animate-pulse bg-[#F4ECE6] dark:bg-[#23191D] rounded-lg" />
        ) : customers.length === 0 ? (
          <p className="text-sm text-[#6B5B61] dark:text-[#B7A6AC] py-8 text-center">No customers registered yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                  <th className="text-left py-2.5 font-medium">Customer</th>
                  <th className="text-left py-2.5 font-medium">Segment</th>
                  <th className="text-left py-2.5 font-medium">WhatsApp Consent</th>
                  <th className="text-right py-2.5 font-medium">Orders</th>
                  <th className="text-right py-2.5 font-medium">Total Spent</th>
                  <th className="text-right py-2.5 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3">
                      <button
                        onClick={() => openProfile(c.id)}
                        className="font-semibold text-left hover:text-[#681B32] dark:hover:text-[#F3B7C7] cursor-pointer"
                      >
                        {c.name}
                      </button>
                      <div className="text-xs font-mono text-[#6B5B61] dark:text-[#B7A6AC]">
                        {c.phone} {c.city ? `· ${c.city}` : ''}
                      </div>
                    </td>
                    <td className="py-3 text-xs font-medium">{c.segment}</td>
                    <td className="py-3">
                      <button
                        onClick={() => toggleConsent(c)}
                        className={`text-xs font-medium underline underline-offset-4 cursor-pointer ${
                          c.whatsappOptIn
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-[#6B5B61] dark:text-[#B7A6AC]'
                        }`}
                      >
                        {c.whatsappOptIn ? 'Opted In' : 'Not Opted In'}
                      </button>
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums">{c.ordersCount}</td>
                    <td className="py-3 text-right font-mono font-semibold tabular-nums">
                      {formatInr(c.totalSpentInr)}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        onClick={() => {
                          setWaModalCust(c);
                          setWaNotice('');
                          setWaBody(
                            `Namaste ${c.name}, thank you for shopping with us! Your latest order and digital GST invoice details are ready.`,
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] hover:border-[#681B32] cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        WhatsApp
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Register Customer Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-display font-bold">Register Customer</h2>
              <button onClick={() => setCreateOpen(false)} className="p-1.5 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Full Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Phone</label>
                  <input
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 98290 00000"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Segment</label>
                  <select
                    value={form.segment}
                    onChange={(e) => setForm({ ...form, segment: e.target.value as any })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  >
                    <option value="Regular">Regular</option>
                    <option value="Repeat">Repeat</option>
                    <option value="VIP">VIP</option>
                    <option value="Wholesale">Wholesale</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Email (Optional)</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">City</label>
                  <input
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
              </div>
              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.whatsappOptIn}
                  onChange={(e) => setForm({ ...form, whatsappOptIn: e.target.checked })}
                  className="mt-0.5 accent-[#681B32]"
                />
                <span>Customer consented to receive WhatsApp Business order updates and offers.</span>
              </label>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white cursor-pointer"
                >
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Purchase History Profile Modal */}
      {selectedProfile && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-display font-bold">{selectedProfile.customer.name}</h2>
                <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                  {selectedProfile.customer.segment} · {selectedProfile.customer.phone} · Total Spent{' '}
                  {formatInr(selectedProfile.customer.totalSpentInr)}
                </p>
              </div>
              <button onClick={() => setSelectedProfile(null)} className="p-1.5 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-[#F0E8E1] dark:divide-[#271D21] max-h-72 overflow-y-auto">
              {selectedProfile.orders.length === 0 ? (
                <p className="text-sm text-[#6B5B61] py-6">No orders recorded for this customer yet.</p>
              ) : (
                selectedProfile.orders.map((o) => (
                  <div key={o.id} className="py-3 flex items-center justify-between text-sm">
                    <div>
                      <div className="font-mono text-xs font-semibold">{o.orderNumber}</div>
                      <div className="text-xs text-[#6B5B61]">{formatShortDate(o.createdAt)} · {o.status}</div>
                    </div>
                    <div className="font-mono font-semibold tabular-nums">{formatInr(o.totalInr)}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Composer Modal */}
      {waModalCust && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-display font-bold">WhatsApp Business Message</h2>
              <button onClick={() => setWaModalCust(null)} className="p-1.5 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {waNotice && (
              <div className="mb-3 p-3 rounded-lg text-xs bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
                {waNotice}
              </div>
            )}
            <form onSubmit={handleSendWhatsApp} className="space-y-4">
              <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                Recipient: <span className="font-semibold text-[#1C1618] dark:text-white">{waModalCust.name}</span> ({waModalCust.phone}) · Consent: {waModalCust.whatsappOptIn ? 'Verified' : 'Not Opted In'}
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Template Category</label>
                <select
                  value={waTemplate}
                  onChange={(e) => setWaTemplate(e.target.value as any)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                >
                  <option value="order_confirmation">Order Confirmation</option>
                  <option value="payment_reminder">Payment Reminder</option>
                  <option value="delivery_update">Delivery Update</option>
                  <option value="promotional">Promotional (Opt-In Required)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Message Content</label>
                <textarea
                  required
                  rows={4}
                  value={waBody}
                  onChange={(e) => setWaBody(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setWaModalCust(null)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white cursor-pointer"
                >
                  Prepare / Send via Cloud API
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
