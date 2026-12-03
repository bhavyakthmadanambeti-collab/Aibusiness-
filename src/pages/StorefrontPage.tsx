import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Heart,
  Maximize2,
  Minus,
  PackageCheck,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { formatInr, formatShortDate } from '../types/vyapaar.ts';
import { ProductLightboxModal, ResilientImage } from '../components/BrandVisuals.tsx';
import { useCustomerAuth } from '../context/CustomerAuthContext.tsx';

interface StorefrontProduct {
  id: number;
  sku: string;
  name: string;
  category: string;
  description: string;
  priceInr: number;
  stockQuantity: number;
  imageUrl: string;
}

interface CartItem {
  product: StorefrontProduct;
  quantity: number;
}

interface PlacedUpiOrder {
  order: {
    orderNumber: string;
    customerName: string;
    customerPhone: string;
    subtotalInr: number;
    gstAmountInr: number;
    totalInr: number;
    status: string;
    paymentStatus: string;
  };
  upiPayment: {
    orderNumber: string;
    merchantUpiId: string;
    merchantName: string;
    amountInr: number;
    currency: string;
    transactionNote: string;
    upiIntentUri: string;
    paymentStatus: string;
  };
}

const CATEGORIES = ['All', 'Saved', 'Jewellery', 'Clothing', 'Electronics', 'Grocery', 'Wholesale'];

export const StorefrontPage: React.FC = () => {
  const { customer, savedIds, setSavedIds, setCartCount, refreshCustomer } = useCustomerAuth();
  const [storeName, setStoreName] = useState('VyapaarOS Store');
  const [merchantUpiId, setMerchantUpiId] = useState('9030957387@axl');
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [savedProducts, setSavedProducts] = useState<StorefrontProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('All');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [lightboxProduct, setLightboxProduct] = useState<StorefrontProduct | null>(null);
  const [trackOpen, setTrackOpen] = useState(false);
  const [myOrdersOpen, setMyOrdersOpen] = useState(false);
  const [myOrders, setMyOrders] = useState<any[]>([]);
  const [myOrdersLoading, setMyOrdersLoading] = useState(false);
  const [error, setError] = useState('');

  // Checkout Form
  const [customerName, setCustomerName] = useState(customer?.name || '');
  const [customerPhone, setCustomerPhone] = useState(customer?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(customer?.googleEmail || '');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);

  useEffect(() => {
    if (customer) {
      setCustomerName((prev) => prev || customer.name);
      setCustomerEmail(customer.googleEmail || '');
      if (customer.phone) {
        setCustomerPhone((prev) => prev || customer.phone);
      }
    }
  }, [customer]);

  // Active UPI Payment Modal
  const [placedOrder, setPlacedOrder] = useState<PlacedUpiOrder | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [utrInput, setUtrInput] = useState('');
  const [utrNotice, setUtrNotice] = useState('');
  const [utrBusy, setUtrBusy] = useState(false);

  // Order & Payment Status Lookup
  const [trackOrderNum, setTrackOrderNum] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackResult, setTrackResult] = useState<any>(null);
  const [trackError, setTrackError] = useState('');
  const [trackBusy, setTrackBusy] = useState(false);

  // Synchronize Cart & Saved Products across all customer devices from PostgreSQL
  const loadSyncedState = useCallback(async () => {
    if (!customer) {
      setCart([]);
      setSavedProducts([]);
      setCartCount(0);
      return;
    }
    try {
      const [cartRes, savedRes] = await Promise.all([
        fetch('/api/storefront/cart', { credentials: 'include' }),
        fetch('/api/storefront/saved', { credentials: 'include' }),
      ]);
      if (cartRes.ok) {
        const cartData = await cartRes.json().catch(() => ({}));
        const items: CartItem[] = cartData.items || [];
        setCart(items);
        setCartCount(items.reduce((s, c) => s + c.quantity, 0));
      }
      if (savedRes.ok) {
        const savedData = await savedRes.json().catch(() => ({}));
        if (Array.isArray(savedData.savedIds)) setSavedIds(savedData.savedIds);
        if (Array.isArray(savedData.products)) setSavedProducts(savedData.products);
      }
    } catch {
      // keep existing UI state if network dips briefly
    }
  }, [customer, setCartCount, setSavedIds]);

  useEffect(() => {
    loadSyncedState();
  }, [loadSyncedState]);

  const loadMyOrders = async () => {
    if (!customer) return;
    setMyOrdersOpen(true);
    setMyOrdersLoading(true);
    try {
      const res = await fetch('/api/storefront/my-orders', { credentials: 'include' });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setMyOrders(data.orders || []);
      }
    } catch {
      // ignore
    } finally {
      setMyOrdersLoading(false);
    }
  };

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (category !== 'All' && category !== 'Saved') params.set('category', category);
      const res = await fetch(`/api/storefront/catalog?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load catalog.');
      setStoreName(data.storeName || 'VyapaarOS Store');
      setMerchantUpiId(data.merchantUpiId || '9030957387@axl');
      setProducts(data.products || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [q, category]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const persistCartQuantity = useCallback(
    async (productId: number, quantity: number) => {
      if (!customer) return;
      try {
        const res = await fetch('/api/storefront/cart/item', {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'VyapaarOS',
          },
          body: JSON.stringify({ productId, quantity }),
        });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          if (Array.isArray(data.items)) {
            setCart(data.items);
            setCartCount(data.items.reduce((s: number, c: CartItem) => s + c.quantity, 0));
          }
        }
      } catch {
        // non-blocking sync
      }
    },
    [customer, setCartCount],
  );

  const addToCart = (prod: StorefrontProduct) => {
    let nextQuantity = 1;
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === prod.id);
      if (existing) {
        if (existing.quantity >= prod.stockQuantity) {
          nextQuantity = existing.quantity;
          return prev;
        }
        nextQuantity = existing.quantity + 1;
        const updated = prev.map((c) =>
          c.product.id === prod.id ? { ...c, quantity: nextQuantity } : c,
        );
        setCartCount(updated.reduce((s, c) => s + c.quantity, 0));
        return updated;
      }
      const updated = [...prev, { product: prod, quantity: 1 }];
      setCartCount(updated.reduce((s, c) => s + c.quantity, 0));
      return updated;
    });
    setCartOpen(true);
    persistCartQuantity(prod.id, nextQuantity);
  };

  const updateCartQty = (productId: number, delta: number) => {
    let targetQty = 0;
    setCart((prev) => {
      const updated = prev
        .map((c) => {
          if (c.product.id !== productId) return c;
          const next = c.quantity + delta;
          if (next <= 0) {
            targetQty = 0;
            return null;
          }
          if (next > c.product.stockQuantity) {
            targetQty = c.product.stockQuantity;
            return c;
          }
          targetQty = next;
          return { ...c, quantity: next };
        })
        .filter((x): x is CartItem => x !== null);
      setCartCount(updated.reduce((s, c) => s + c.quantity, 0));
      return updated;
    });
    persistCartQuantity(productId, targetQty);
  };

  const toggleSavedProduct = async (productId: number) => {
    if (!customer) return;
    const wasSaved = savedIds.includes(productId);
    setSavedIds((prev) =>
      wasSaved ? prev.filter((id) => id !== productId) : [...prev, productId],
    );
    try {
      const res = await fetch('/api/storefront/saved/toggle', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'VyapaarOS',
        },
        body: JSON.stringify({ productId }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (Array.isArray(data.savedIds)) setSavedIds(data.savedIds);
        // Refresh full saved list so Saved view stays up to date across devices
        const listRes = await fetch('/api/storefront/saved', { credentials: 'include' });
        if (listRes.ok) {
          const listData = await listRes.json().catch(() => ({}));
          if (Array.isArray(listData.products)) setSavedProducts(listData.products);
        }
      }
    } catch {
      // revert if needed
      await loadSyncedState();
    }
  };

  const displayedProducts = useMemo(() => {
    if (category === 'Saved') {
      const term = q.trim().toLowerCase();
      return savedProducts.filter((p) => {
        if (!term) return true;
        return (
          p.name.toLowerCase().includes(term) ||
          p.sku.toLowerCase().includes(term) ||
          p.category.toLowerCase().includes(term)
        );
      });
    }
    return products;
  }, [category, products, q, savedProducts]);

  const cartSubtotal = cart.reduce((s, c) => s + c.product.priceInr * c.quantity, 0);
  const cartGst = cart.reduce((s, c) => {
    const rate = c.product.category === 'Jewellery' ? 0.03 : 0.05;
    return s + Math.round(c.product.priceInr * c.quantity * rate);
  }, 0);
  const cartTotal = cartSubtotal + cartGst;
  const totalCartUnits = cart.reduce((s, c) => s + c.quantity, 0);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setPlacingOrder(true);
    setError('');
    try {
      const res = await fetch('/api/storefront/orders', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'VyapaarOS',
        },
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerEmail: customer?.googleEmail || customerEmail,
          deliveryAddress,
          notes,
          items: cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Checkout failed.');
      setPlacedOrder(data);
      setCart([]);
      setCartCount(0);
      setCartOpen(false);
      setUtrInput('');
      setUtrNotice('');
      await Promise.all([loadCatalog(), refreshCustomer()]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleCopyUpi = () => {
    const vpa = placedOrder?.upiPayment.merchantUpiId || merchantUpiId;
    navigator.clipboard?.writeText(vpa).catch(() => {});
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!placedOrder) return;
    setUtrBusy(true);
    setUtrNotice('');
    setError('');
    try {
      const res = await fetch(
        `/api/storefront/orders/${encodeURIComponent(placedOrder.order.orderNumber)}/utr`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'VyapaarOS',
          },
          body: JSON.stringify({
            phone: placedOrder.order.customerPhone,
            utrReference: utrInput,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit UTR.');
      setUtrNotice(data.message);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUtrBusy(false);
    }
  };

  const handleTrackOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackBusy(true);
    setTrackError('');
    setTrackResult(null);
    try {
      const params = new URLSearchParams({
        orderNumber: trackOrderNum.trim(),
        phone: trackPhone.trim(),
      });
      const res = await fetch(`/api/storefront/orders/track?${params.toString()}`, {
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Order not found.');
      setTrackResult(data);
    } catch (err: any) {
      setTrackError(err.message);
    } finally {
      setTrackBusy(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">
      {/* Storefront Header & Action Strip */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 border-b border-[#E6DDD5] dark:border-[#2E2328] pb-6">
        <div>
          <p className="text-xs font-medium text-[#681B32] dark:text-[#F3B7C7] mb-1">
            Official Customer Storefront · UPI Merchant {merchantUpiId}
          </p>
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-display font-bold text-[#1C1618] dark:text-[#F6F1EC]">
            {storeName}
          </h1>
          <p className="text-xs sm:text-sm text-[#524449] dark:text-[#CBBBC1] mt-1.5">
            Tap any product photo for full-screen zoom. Your cart, saved items, and orders sync automatically across phone, tablet, and laptop.
          </p>
        </div>

        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 sm:gap-3 shrink-0">
          {customer && (
            <button
              onClick={loadMyOrders}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 text-xs font-semibold rounded-lg border border-[#DDD1C7] dark:border-[#34262B] hover:border-[#681B32] cursor-pointer whitespace-nowrap"
            >
              <PackageCheck className="w-4 h-4 shrink-0" />
              <span className="truncate">Orders ({customer.ordersCount})</span>
            </button>
          )}
          <button
            onClick={() => setTrackOpen(true)}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 text-xs font-semibold rounded-lg border border-[#DDD1C7] dark:border-[#34262B] hover:border-[#681B32] cursor-pointer whitespace-nowrap"
          >
            <Truck className="w-4 h-4 shrink-0" />
            <span className="truncate">Track Order</span>
          </button>
          <button
            onClick={() => setCartOpen(true)}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] cursor-pointer whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span>Cart ({totalCartUnits})</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Search & Category Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-3 sm:p-4">
        <div className="relative flex-1 lg:max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B5B61]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search jewellery, sarees, electronics, or SKU..."
            className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#F2EAE2] dark:bg-[#22191D] rounded-lg overflow-x-auto max-w-full">
          {CATEGORIES.map((cat) => {
            const label = cat === 'Saved' ? `Saved (${savedIds.length})` : cat;
            return (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                  category === cat
                    ? 'bg-white dark:bg-[#140E11] text-[#1C1618] dark:text-white shadow-xs'
                    : 'text-[#6B5B61] dark:text-[#B7A6AC]'
                }`}
              >
                {cat === 'Saved' && <Heart className="w-3 h-3 text-[#681B32] dark:text-[#F3B7C7]" />}
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Responsive Product Grid: 2 cols Mobile -> 3 cols Tablet -> 4 cols Laptop -> 5 cols Wide Desktop */}
      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-5">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-64 sm:h-80 rounded-xl bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] animate-pulse"
            />
          ))}
        </div>
      ) : displayedProducts.length === 0 ? (
        <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-10 sm:p-12 text-center text-sm text-[#6B5B61]">
          {category === 'Saved'
            ? 'No saved products yet. Tap the heart icon on any product to save it across all your devices.'
            : 'No products available matching your search.'}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-5">
          {displayedProducts.map((prod) => {
            const outOfStock = prod.stockQuantity <= 0;
            const isSaved = savedIds.includes(prod.id);
            return (
              <article
                key={prod.id}
                className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl overflow-hidden flex flex-col justify-between group"
              >
                <div>
                  <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-[#E6DDD5] dark:border-[#2E2328]">
                    <button
                      type="button"
                      onClick={() => setLightboxProduct(prod)}
                      aria-label={`View full screen image for ${prod.name}`}
                      className="block w-full h-full cursor-zoom-in text-left"
                    >
                      <ResilientImage
                        src={prod.imageUrl}
                        alt={prod.name}
                        fallbackLabel={prod.category}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSavedProduct(prod.id)}
                      aria-label={isSaved ? 'Unsave product' : 'Save product'}
                      className={`absolute top-2 right-2 min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center border backdrop-blur-xs transition-colors cursor-pointer ${
                        isSaved
                          ? 'bg-[#681B32] border-[#681B32] text-white'
                          : 'bg-white/90 dark:bg-[#181114]/85 border-[#E6DDD5] dark:border-[#34262B] text-[#524449] dark:text-[#F6F1EC] hover:border-[#681B32]'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLightboxProduct(prod)}
                      aria-label="Zoom product photo"
                      className="hidden sm:flex absolute bottom-2 right-2 w-8 h-8 rounded-lg bg-black/55 text-white items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="p-3 sm:p-4 lg:p-5">
                    <div className="text-[11px] font-mono text-[#6B5B61] dark:text-[#B7A6AC] truncate">
                      {prod.category} · {prod.sku}
                    </div>
                    <h3
                      onClick={() => setLightboxProduct(prod)}
                      className="text-sm sm:text-base font-semibold mt-1 text-[#1C1618] dark:text-[#F6F1EC] line-clamp-2 leading-snug cursor-pointer hover:text-[#681B32] dark:hover:text-[#F3B7C7]"
                    >
                      {prod.name}
                    </h3>
                    <p className="text-xs text-[#524449] dark:text-[#CBBBC1] mt-1.5 line-clamp-2 leading-relaxed">
                      {prod.description || 'Quality verified retail product.'}
                    </p>
                  </div>
                </div>

                <div className="px-3 sm:px-4 lg:px-5 pb-3.5 sm:pb-4 pt-2.5 border-t border-[#F0E8E1] dark:border-[#271D21] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <div className="text-base sm:text-lg font-mono font-bold tabular-nums text-[#681B32] dark:text-[#F3B7C7]">
                      {formatInr(prod.priceInr)}
                    </div>
                    <div className="text-[11px] font-mono text-[#6B5B61] dark:text-[#B7A6AC] tabular-nums">
                      {outOfStock ? 'Out of stock' : `${prod.stockQuantity} in stock`}
                    </div>
                  </div>
                  <button
                    disabled={outOfStock}
                    onClick={() => addToCart(prod)}
                    className="w-full sm:w-auto min-h-[42px] px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {outOfStock ? 'Unavailable' : 'Add to Cart'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full-Screen Zoomable Product Lightbox */}
      {lightboxProduct && (
        <ProductLightboxModal
          product={lightboxProduct}
          isSaved={savedIds.includes(lightboxProduct.id)}
          onToggleSave={toggleSavedProduct}
          onAddToCart={addToCart}
          onClose={() => setLightboxProduct(null)}
        />
      )}

      {/* Cart & Checkout Drawer Modal */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end">
          <div className="bg-white dark:bg-[#1B1417] border-l border-[#E6DDD5] dark:border-[#2E2328] w-full max-w-lg h-full overflow-y-auto p-4 sm:p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[#E6DDD5] dark:border-[#2E2328]">
                <div>
                  <h2 className="text-lg sm:text-xl font-display font-bold">Your Cart & Checkout</h2>
                  <p className="text-[11px] text-[#6B5B61] dark:text-[#B7A6AC]">
                    Synced with your Google account across devices
                  </p>
                </div>
                <button
                  onClick={() => setCartOpen(false)}
                  aria-label="Close cart"
                  className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-lg hover:bg-[#F7F1EB] dark:hover:bg-[#241A1E] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {cart.length === 0 ? (
                <p className="text-sm text-[#6B5B61] dark:text-[#B7A6AC] py-12 text-center">
                  Your cart is empty. Add products from the catalog to proceed to UPI checkout.
                </p>
              ) : (
                <>
                  <div className="divide-y divide-[#F0E8E1] dark:divide-[#271D21] my-4">
                    {cart.map((item) => (
                      <div key={item.product.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{item.product.name}</div>
                          <div className="text-xs font-mono text-[#6B5B61]">
                            {formatInr(item.product.priceInr)} each
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => updateCartQty(item.product.id, -1)}
                            aria-label="Decrease quantity"
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-xs font-mono w-6 text-center tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => updateCartQty(item.product.id, 1)}
                            aria-label="Increase quantity"
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => updateCartQty(item.product.id, -item.quantity)}
                            aria-label="Remove item"
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="bg-[#FAF6F1] dark:bg-[#140E11] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4 space-y-1.5 text-sm mb-6">
                    <div className="flex justify-between text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">{formatInr(cartSubtotal)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                      <span>Estimated GST (3% Jewellery / 5% Retail)</span>
                      <span className="font-mono tabular-nums">{formatInr(cartGst)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-base pt-2 border-t border-[#E6DDD5] dark:border-[#2E2328]">
                      <span>Total Payable via UPI</span>
                      <span className="font-mono tabular-nums text-[#681B32] dark:text-[#F3B7C7]">
                        {formatInr(cartTotal)}
                      </span>
                    </div>
                  </div>

                  <form onSubmit={handleCheckout} className="space-y-3.5">
                    <h3 className="text-sm font-semibold">Delivery Details</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Full Name *"
                        className="min-h-[44px] px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                      />
                      <input
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="Mobile Number (+91...) *"
                        className="min-h-[44px] px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                      />
                    </div>
                    <input
                      type="email"
                      readOnly={Boolean(customer?.googleEmail)}
                      value={customer?.googleEmail || customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="Verified Google Email"
                      className="w-full min-h-[44px] px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#F5EFE9] dark:bg-[#191215]"
                    />
                    <textarea
                      required
                      rows={2}
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Complete Delivery Address, City & PIN Code *"
                      className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                    />
                    <input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Delivery instructions (Optional)"
                      className="w-full min-h-[44px] px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                    />
                    <button
                      disabled={placingOrder}
                      type="submit"
                      className="w-full min-h-[48px] py-3 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] disabled:opacity-60 cursor-pointer"
                    >
                      {placingOrder
                        ? 'Creating UPI Payment Request...'
                        : `Place Order & Pay ${formatInr(cartTotal)} via UPI`}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* UPI Payment Request Modal */}
      {placedOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[#E6DDD5] dark:border-[#2E2328] pb-4">
              <div>
                <div className="text-xs font-mono text-amber-700 dark:text-amber-300 font-semibold">
                  Payment Status: Pending Verification
                </div>
                <h2 className="text-xl font-display font-bold mt-1">Complete UPI Payment</h2>
                <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] font-mono mt-0.5">
                  Order ID: {placedOrder.order.orderNumber}
                </div>
              </div>
              <button
                onClick={() => setPlacedOrder(null)}
                aria-label="Close payment modal"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#FAF6F1] dark:bg-[#140E11] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-4 space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">Merchant Name</span>
                <span className="font-semibold">{placedOrder.upiPayment.merchantName}</span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">Merchant UPI ID</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-[#681B32] dark:text-[#F3B7C7]">
                    {placedOrder.upiPayment.merchantUpiId}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded border border-[#DDD1C7] dark:border-[#34262B] cursor-pointer"
                    title="Copy UPI ID"
                  >
                    {copiedUpi ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">Transaction Note</span>
                <span className="font-mono text-xs text-right">{placedOrder.upiPayment.transactionNote}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#E6DDD5] dark:border-[#2E2328]">
                <span className="font-semibold">Exact Order Amount (INR)</span>
                <span className="text-lg font-mono font-bold tabular-nums text-[#681B32] dark:text-[#F3B7C7]">
                  {formatInr(placedOrder.upiPayment.amountInr)}
                </span>
              </div>
            </div>

            <a
              href={placedOrder.upiPayment.upiIntentUri}
              className="w-full min-h-[48px] py-3 px-4 rounded-lg bg-[#681B32] text-white hover:bg-[#521426] font-semibold text-sm flex items-center justify-center gap-2 transition-colors text-center"
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              <span>Pay with UPI App (GPay / PhonePe / Paytm / BHIM)</span>
            </a>

            <div className="text-xs text-[#524449] dark:text-[#CBBBC1] space-y-1.5 leading-relaxed">
              <div className="font-semibold text-[#1C1618] dark:text-[#F6F1EC]">
                Payment Instructions:
              </div>
              <p>
                1. Tap the button above on mobile or transfer exact{' '}
                {formatInr(placedOrder.upiPayment.amountInr)} to{' '}
                <span className="font-mono font-semibold">
                  {placedOrder.upiPayment.merchantUpiId}
                </span>{' '}
                in Google Pay, PhonePe, Paytm, or BHIM.
              </p>
              <p>
                2. Keep Order ID{' '}
                <span className="font-mono font-semibold">{placedOrder.order.orderNumber}</span> in
                the payment note.
              </p>
              <p>
                3. Opening a UPI app does not mark your order as paid automatically. Submit your
                12-digit UPI UTR reference below for verification.
              </p>
            </div>

            {utrNotice && (
              <div className="p-3 rounded-lg text-xs bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
                {utrNotice}
              </div>
            )}

            <form
              onSubmit={handleSubmitUtr}
              className="space-y-3 border-t border-[#E6DDD5] dark:border-[#2E2328] pt-4"
            >
              <label className="block text-xs font-semibold">
                Submit UPI Transaction / UTR Reference ID (After Paying)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  required
                  minLength={8}
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value)}
                  placeholder="e.g., 432910482910"
                  className="flex-1 min-h-[44px] px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                />
                <button
                  disabled={utrBusy}
                  type="submit"
                  className="min-h-[44px] px-4 py-2 text-xs font-semibold rounded-lg border border-[#681B32] text-[#681B32] dark:text-[#F3B7C7] hover:bg-[#681B32] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  {utrBusy ? 'Saving...' : 'Submit UTR'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Track Order & Payment Status Modal */}
      {trackOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold">Track Order & Payment Status</h2>
              <button
                onClick={() => setTrackOpen(false)}
                aria-label="Close tracker"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleTrackOrder} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  value={trackOrderNum}
                  onChange={(e) => setTrackOrderNum(e.target.value)}
                  placeholder="Order Number (VYP-2026-...)"
                  className="min-h-[44px] px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                />
                <input
                  required
                  value={trackPhone}
                  onChange={(e) => setTrackPhone(e.target.value)}
                  placeholder="Registered Phone Number"
                  className="min-h-[44px] px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
                />
              </div>
              <button
                disabled={trackBusy}
                type="submit"
                className="w-full min-h-[44px] py-2.5 text-xs font-semibold rounded-lg bg-[#681B32] text-white cursor-pointer"
              >
                {trackBusy ? 'Checking...' : 'Check Status'}
              </button>
            </form>

            {trackError && (
              <div className="p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
                {trackError}
              </div>
            )}

            {trackResult && (
              <div className="border-t border-[#E6DDD5] dark:border-[#2E2328] pt-4 space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="font-mono font-bold">{trackResult.order.orderNumber}</span>
                  <span className="text-xs text-[#6B5B61]">
                    {formatShortDate(trackResult.order.createdAt)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 bg-[#FAF6F1] dark:bg-[#140E11] p-3 rounded-lg text-xs">
                  <div>
                    <div className="text-[#6B5B61]">Order Fulfillment</div>
                    <div className="font-semibold capitalize mt-0.5">{trackResult.order.status}</div>
                  </div>
                  <div>
                    <div className="text-[#6B5B61]">UPI Payment Status</div>
                    <div className="font-semibold capitalize mt-0.5">
                      {trackResult.order.paymentStatus}
                    </div>
                  </div>
                </div>
                {trackResult.order.trackingCode && (
                  <div className="text-xs">
                    Courier: {trackResult.order.deliveryPartner} · Tracking:{' '}
                    <span className="font-mono font-semibold">{trackResult.order.trackingCode}</span>
                  </div>
                )}
                {trackResult.upiPayment && trackResult.order.paymentStatus === 'pending' && (
                  <a
                    href={trackResult.upiPayment.upiIntentUri}
                    className="block text-center min-h-[42px] py-2.5 px-4 rounded-lg bg-[#681B32] text-white text-xs font-semibold"
                  >
                    Open UPI App to Pay {formatInr(trackResult.upiPayment.amountInr)}
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Signed-in Customer My Orders History Modal */}
      {myOrdersOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E6DDD5] dark:border-[#2E2328] pb-3">
              <div className="min-w-0">
                <h2 className="text-lg font-display font-bold">My Orders</h2>
                {customer && (
                  <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] truncate">
                    {customer.name} · {customer.googleEmail} ({customer.customerCode})
                  </p>
                )}
              </div>
              <button
                onClick={() => setMyOrdersOpen(false)}
                aria-label="Close my orders"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {myOrdersLoading ? (
              <div className="py-10 text-center text-xs text-[#6B5B61]">Loading your orders...</div>
            ) : myOrders.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6B5B61]">
                You have not placed any orders with this Google account yet.
              </div>
            ) : (
              <div className="space-y-3">
                {myOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="p-4 rounded-xl bg-[#FAF6F1] dark:bg-[#140E11] border border-[#E6DDD5] dark:border-[#2E2328] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-bold">{ord.orderNumber}</span>
                        <span className="text-[11px] text-[#6B5B61] ml-2">
                          {formatShortDate(ord.createdAt)}
                        </span>
                      </div>
                      <div className="text-sm font-mono font-bold tabular-nums text-[#681B32] dark:text-[#F3B7C7]">
                        {formatInr(ord.totalInr)}
                      </div>
                    </div>
                    <div className="text-xs text-[#524449] dark:text-[#CBBBC1]">
                      {(ord.items || [])
                        .map((it: any) => `${it.productName} × ${it.quantity}`)
                        .join(', ')}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                      <div className="flex items-center gap-3">
                        <span className="capitalize">
                          Order: <span className="font-semibold">{ord.status}</span>
                        </span>
                        <span className="capitalize">
                          UPI Payment: <span className="font-semibold">{ord.paymentStatus}</span>
                        </span>
                      </div>
                      {ord.upiPayment?.upiIntentUri && ord.paymentStatus === 'pending' && (
                        <a
                          href={ord.upiPayment.upiIntentUri}
                          className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded bg-[#681B32] text-white text-[11px] font-semibold"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Pay via UPI
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
