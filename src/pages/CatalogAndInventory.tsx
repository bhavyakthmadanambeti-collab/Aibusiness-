import React, { useCallback, useEffect, useState } from 'react';
import { Download, Edit3, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatInr, formatShortDate, InventoryLog, Product } from '../types/vyapaar.ts';
import { ResilientImage } from '../components/BrandVisuals.tsx';

const CATEGORIES = ['All', 'Jewellery', 'Clothing', 'Electronics', 'Grocery', 'Retail', 'Wholesale'];

export const ProductsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('All');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [error, setError] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  const [form, setForm] = useState({
    sku: '',
    name: '',
    category: 'Jewellery',
    description: '',
    priceInr: '',
    costInr: '',
    stockQuantity: '10',
    lowStockThreshold: '5',
    imageUrl: '',
  });

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (category !== 'All') params.set('category', category);
      if (lowStockOnly) params.set('lowStock', 'true');
      const data = await apiFetch<{ products: Product[] }>(`/api/products?${params.toString()}`);
      setProducts(data.products);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, q, category, lowStockOnly]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      sku: `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
      name: '',
      category: 'Jewellery',
      description: '',
      priceInr: '',
      costInr: '',
      stockQuantity: '10',
      lowStockThreshold: '5',
      imageUrl: '',
    });
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      sku: p.sku,
      name: p.name,
      category: p.category,
      description: p.description || '',
      priceInr: String(p.priceInr),
      costInr: String(p.costInr || 0),
      stockQuantity: String(p.stockQuantity),
      lowStockThreshold: String(p.lowStockThreshold),
      imageUrl: p.imageUrl || '',
    });
    setModalOpen(true);
  };

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      setError('Image must be under 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((f) => ({ ...f, imageUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateDescription = async () => {
    if (!form.name.trim()) return;
    setAiBusy(true);
    try {
      const resp = await apiFetch<{ content: string }>('/api/ai/generate-copy', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'product_description',
          productName: form.name,
          category: form.category,
          priceInr: Number(form.priceInr) || 0,
        }),
      });
      setForm((f) => ({ ...f, description: resp.content }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setAiBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        await apiFetch(`/api/products/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            sku: form.sku,
            name: form.name,
            category: form.category,
            description: form.description,
            priceInr: Number(form.priceInr),
            costInr: Number(form.costInr) || 0,
            lowStockThreshold: Number(form.lowStockThreshold) || 5,
            imageUrl: form.imageUrl,
          }),
        });
      } else {
        await apiFetch('/api/products', {
          method: 'POST',
          body: JSON.stringify({
            sku: form.sku,
            name: form.name,
            category: form.category,
            description: form.description,
            priceInr: Number(form.priceInr),
            costInr: Number(form.costInr) || 0,
            stockQuantity: Number(form.stockQuantity) || 0,
            lowStockThreshold: Number(form.lowStockThreshold) || 5,
            imageUrl: form.imageUrl,
          }),
        });
      }
      setModalOpen(false);
      await loadProducts();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/api/products/${id}`, { method: 'DELETE' });
      await loadProducts();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Product Catalog</h1>
          <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
            Manage SKUs, INR pricing, uploaded product photos, and reorder thresholds.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] self-start cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Product
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Search & Filter Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B5B61]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by product name or SKU..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2EAE2] dark:bg-[#22191D] rounded-lg">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  category === cat
                    ? 'bg-white dark:bg-[#140E11] text-[#1C1618] dark:text-white'
                    : 'text-[#6B5B61] dark:text-[#B7A6AC]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <button
            onClick={() => setLowStockOnly(!lowStockOnly)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              lowStockOnly
                ? 'bg-amber-600 text-white border-amber-600'
                : 'border-[#DDD1C7] dark:border-[#34262B]'
            }`}
          >
            Low Stock Only
          </button>
        </div>
      </div>

      {/* Product Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-72 rounded-xl bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] animate-pulse" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-10 text-center">
          <p className="text-sm text-[#6B5B61] dark:text-[#B7A6AC]">No matching products in this workspace.</p>
          <button
            onClick={openCreate}
            className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white cursor-pointer"
          >
            Add First Product
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {products.map((prod) => {
            const isLow = prod.stockQuantity <= prod.lowStockThreshold;
            return (
              <div
                key={prod.id}
                className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[4/3] w-full overflow-hidden border-b border-[#E6DDD5] dark:border-[#2E2328]">
                    <ResilientImage
                      src={prod.imageUrl}
                      alt={prod.name}
                      fallbackLabel={prod.category}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-5">
                    <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] font-mono">
                      {prod.sku} · {prod.category}
                    </div>
                    <h3 className="text-base font-semibold mt-1 line-clamp-1">{prod.name}</h3>
                    <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-1.5 line-clamp-2">
                      {prod.description || 'No description added.'}
                    </p>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-3 border-t border-[#F0E8E1] dark:border-[#271D21] flex items-center justify-between gap-2">
                  <div>
                    <div className="text-base font-mono font-bold tabular-nums text-[#681B32] dark:text-[#F3B7C7]">
                      {formatInr(prod.priceInr)}
                    </div>
                    <div
                      className={`text-xs font-mono tabular-nums ${
                        isLow ? 'text-amber-700 dark:text-amber-300 font-semibold' : 'text-[#6B5B61] dark:text-[#B7A6AC]'
                      }`}
                    >
                      Stock: {prod.stockQuantity} {isLow ? '(Low)' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openEdit(prod)}
                      aria-label="Edit product"
                      className="p-2 rounded-lg border border-[#E6DDD5] dark:border-[#2E2328] hover:border-[#681B32] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(prod.id)}
                      aria-label="Delete product"
                      className="p-2 rounded-lg border border-[#E6DDD5] dark:border-[#2E2328] hover:border-red-600 text-red-700 dark:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-display font-bold">
                {editing ? 'Edit Product' : 'Add New Product'}
              </h2>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-md cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Product Name</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">SKU Number</label>
                  <input
                    required
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  >
                    {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Selling Price (INR)</label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={form.priceInr}
                    onChange={(e) => setForm({ ...form, priceInr: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Unit Cost (INR)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.costInr}
                    onChange={(e) => setForm({ ...form, costInr: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {!editing && (
                  <div>
                    <label className="block text-xs font-medium mb-1">Initial Stock Quantity</label>
                    <input
                      required
                      type="number"
                      min="0"
                      value={form.stockQuantity}
                      onChange={(e) => setForm({ ...form, stockQuantity: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium mb-1">Low-Stock Alert Threshold</label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={form.lowStockThreshold}
                    onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium">Description</label>
                  <button
                    type="button"
                    disabled={aiBusy || !form.name.trim()}
                    onClick={handleGenerateDescription}
                    className="text-xs font-medium text-[#681B32] dark:text-[#F3B7C7] hover:underline disabled:opacity-40 cursor-pointer"
                  >
                    {aiBusy ? 'Writing...' : 'Draft with AI Assistant'}
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Product Image (Upload or URL)</label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer hover:border-[#681B32]">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Photo
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageFile} className="hidden" />
                  </label>
                  <input
                    value={form.imageUrl}
                    onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                    placeholder="Or paste https:// image URL"
                    className="flex-1 min-w-[180px] px-3 py-2 text-xs rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E6DDD5] dark:border-[#2E2328]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] cursor-pointer"
                >
                  {editing ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const InventoryPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [logs, setLogs] = useState<InventoryLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    productId: '',
    changeType: 'purchase' as 'purchase' | 'adjustment' | 'return',
    quantityDelta: '10',
    unitCostInr: '',
    supplierName: '',
    referenceNote: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, logRes] = await Promise.all([
        apiFetch<{ products: Product[] }>('/api/products'),
        apiFetch<{ logs: InventoryLog[] }>('/api/inventory/logs'),
      ]);
      setProducts(prodRes.products);
      setLogs(logRes.logs);
      if (prodRes.products.length > 0 && !form.productId) {
        setForm((f) => ({ ...f, productId: String(prodRes.products[0].id) }));
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, form.productId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          productId: Number(form.productId),
          changeType: form.changeType,
          quantityDelta: Number(form.quantityDelta),
          unitCostInr: form.unitCostInr ? Number(form.unitCostInr) : undefined,
          supplierName: form.supplierName,
          referenceNote: form.referenceNote,
        }),
      });
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const downloadInventoryReport = () => {
    const rows = [
      ['SKU', 'Name', 'Category', 'Available Stock', 'Threshold', 'Price INR', 'Stock Value INR'],
      ...products.map((p) => [
        p.sku,
        p.name,
        p.category,
        String(p.stockQuantity),
        String(p.lowStockThreshold),
        String(p.priceInr),
        String(p.priceInr * p.stockQuantity),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vyapaaros-inventory-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const lowStock = products.filter((p) => p.stockQuantity <= p.lowStockThreshold);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Inventory & Stock Ledger</h1>
          <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
            Purchase records, stock adjustments, low-stock alerts, and inventory valuation reports.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={downloadInventoryReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] hover:border-[#681B32] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Inventory Report
          </button>
          <button
            onClick={() => setModalOpen(true)}
            disabled={products.length === 0}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] disabled:opacity-40 cursor-pointer"
          >
            Record Purchase / Adjust Stock
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-5">
          <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">Total Active SKUs</div>
          <div className="text-2xl font-mono font-bold tabular-nums mt-1">{products.length}</div>
        </div>
        <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-5">
          <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">Low-Stock Alerts</div>
          <div className="text-2xl font-mono font-bold tabular-nums mt-1 text-amber-700 dark:text-amber-300">
            {lowStock.length}
          </div>
        </div>
        <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-5">
          <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">Total Stock Units</div>
          <div className="text-2xl font-mono font-bold tabular-nums mt-1">
            {products.reduce((s, p) => s + p.stockQuantity, 0)}
          </div>
        </div>
      </div>

      {/* Stock History Table */}
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
        <h2 className="text-base font-semibold mb-4">Stock Movement & Purchase History</h2>
        {loading ? (
          <div className="h-32 animate-pulse bg-[#F4ECE6] dark:bg-[#23191D] rounded-lg" />
        ) : logs.length === 0 ? (
          <p className="text-sm text-[#6B5B61] dark:text-[#B7A6AC]">No stock history entries yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                  <th className="text-left py-2.5 font-medium">Date</th>
                  <th className="text-left py-2.5 font-medium">Product</th>
                  <th className="text-left py-2.5 font-medium">Type</th>
                  <th className="text-left py-2.5 font-medium">Supplier / Note</th>
                  <th className="text-right py-2.5 font-medium">Delta</th>
                  <th className="text-right py-2.5 font-medium">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-3 text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                      {formatShortDate(log.createdAt)}
                    </td>
                    <td className="py-3">
                      <div className="font-medium">{log.productName}</div>
                      <div className="text-xs font-mono text-[#6B5B61] dark:text-[#B7A6AC]">{log.sku}</div>
                    </td>
                    <td className="py-3 text-xs capitalize font-medium">{log.changeType}</td>
                    <td className="py-3 text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                      {[log.supplierName, log.referenceNote].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td
                      className={`py-3 text-right font-mono font-semibold tabular-nums ${
                        log.quantityDelta >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'
                      }`}
                    >
                      {log.quantityDelta >= 0 ? `+${log.quantityDelta}` : log.quantityDelta}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums">{log.newStock}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-display font-bold">Record Purchase or Stock Adjustment</h2>
              <button onClick={() => setModalOpen(false)} className="p-1.5 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAdjust} className="space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Product SKU</label>
                <select
                  required
                  value={form.productId}
                  onChange={(e) => setForm({ ...form, productId: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name} (Current: {p.stockQuantity})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Entry Type</label>
                  <select
                    value={form.changeType}
                    onChange={(e) => setForm({ ...form, changeType: e.target.value as any })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  >
                    <option value="purchase">Supplier Purchase (+)</option>
                    <option value="adjustment">Manual Adjustment (+/-)</option>
                    <option value="return">Customer Return (+)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Quantity Delta</label>
                  <input
                    required
                    type="number"
                    value={form.quantityDelta}
                    onChange={(e) => setForm({ ...form, quantityDelta: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Supplier Name</label>
                  <input
                    value={form.supplierName}
                    onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
                    placeholder="Kalyan Bullion"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Unit Cost (INR)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.unitCostInr}
                    onChange={(e) => setForm({ ...form, unitCostInr: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Reference Note / Challan #</label>
                <input
                  value={form.referenceNote}
                  onChange={(e) => setForm({ ...form, referenceNote: e.target.value })}
                  placeholder="PO-2026-881"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white cursor-pointer"
                >
                  Apply Stock Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
