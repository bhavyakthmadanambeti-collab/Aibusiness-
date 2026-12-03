import React, { useEffect, useRef, useState } from 'react';
import { Heart, Package, RotateCcw, ShoppingBag, X, ZoomIn, ZoomOut } from 'lucide-react';
import { formatInr, formatShortDate, Order, BusinessProfile } from '../types/vyapaar.ts';

export const ResilientImage: React.FC<{
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  loading?: 'lazy' | 'eager';
}> = ({ src, alt, className = '', fallbackLabel, loading = 'lazy' }) => {
  const [errored, setErrored] = useState(false);

  if (!src || errored) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#F4ECE6] dark:bg-[#23191D] text-[#681B32] dark:text-[#E8B4C2] border border-[#E6DDD5] dark:border-[#34262B] ${className}`}
      >
        <Package className="w-6 h-6 opacity-70 mb-1.5" />
        <span className="text-[11px] font-medium text-center px-2 truncate max-w-full opacity-80">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      className={className}
    />
  );
};

export interface LightboxProduct {
  id: number;
  sku: string;
  name: string;
  category: string;
  description: string;
  priceInr: number;
  stockQuantity: number;
  imageUrl: string;
}

export const ProductLightboxModal: React.FC<{
  product: LightboxProduct;
  isSaved: boolean;
  onToggleSave: (productId: number) => void;
  onAddToCart: (product: LightboxProduct) => void;
  onClose: () => void;
}> = ({ product, isSaved, onToggleSave, onAddToCart, onClose }) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragStartRef = useRef<{ x: number; y: number; originX: number; originY: number } | null>(
    null,
  );
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleZoomStep = (delta: number) => {
    setZoom((z) => {
      const next = Math.min(3, Math.max(1, Number((z + delta).toFixed(2))));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const resetZoom = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const toggleZoomTap = () => {
    if (zoom > 1) {
      resetZoom();
    } else {
      setZoom(2);
    }
  };

  const outOfStock = product.stockQuantity <= 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex flex-col lg:flex-row"
      role="dialog"
      aria-modal="true"
      aria-label={`${product.name} full-screen view`}
    >
      {/* Full-Screen Zoomable Image Canvas */}
      <div className="relative flex-1 min-h-[52vh] lg:min-h-screen flex items-center justify-center overflow-hidden select-none p-4 sm:p-8">
        {/* Top Floating Controls */}
        <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 bg-black/65 border border-white/15 rounded-lg p-1 text-white">
            <button
              type="button"
              onClick={() => handleZoomStep(-0.5)}
              disabled={zoom <= 1}
              aria-label="Zoom out"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded hover:bg-white/15 disabled:opacity-40 cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-mono tabular-nums">{zoom.toFixed(1)}×</span>
            <button
              type="button"
              onClick={() => handleZoomStep(0.5)}
              disabled={zoom >= 3}
              aria-label="Zoom in"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded hover:bg-white/15 disabled:opacity-40 cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            {zoom > 1 && (
              <button
                type="button"
                onClick={resetZoom}
                aria-label="Reset zoom"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded hover:bg-white/15 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close full-screen viewer"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-black/65 border border-white/15 text-white hover:bg-white/20 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Zoom / Pan Canvas */}
        <div
          className={`w-full h-full flex items-center justify-center ${
            zoom > 1 ? 'cursor-grab active:cursor-grabbing touch-none' : 'cursor-zoom-in'
          }`}
          onDoubleClick={toggleZoomTap}
          onPointerDown={(e) => {
            if (zoom <= 1) return;
            dragStartRef.current = {
              x: e.clientX,
              y: e.clientY,
              originX: pan.x,
              originY: pan.y,
            };
          }}
          onPointerMove={(e) => {
            if (!dragStartRef.current || zoom <= 1) return;
            const dx = e.clientX - dragStartRef.current.x;
            const dy = e.clientY - dragStartRef.current.y;
            setPan({
              x: Math.max(-240, Math.min(240, dragStartRef.current.originX + dx)),
              y: Math.max(-240, Math.min(240, dragStartRef.current.originY + dy)),
            });
          }}
          onPointerUp={() => {
            dragStartRef.current = null;
          }}
          onPointerCancel={() => {
            dragStartRef.current = null;
          }}
        >
          {!product.imageUrl || errored ? (
            <div className="w-64 h-64 rounded-2xl bg-[#23191D] border border-white/15 flex flex-col items-center justify-center text-[#F3B7C7]">
              <Package className="w-10 h-10 mb-2 opacity-80" />
              <span className="text-xs font-medium">{product.category}</span>
            </div>
          ) : (
            <img
              src={product.imageUrl}
              alt={product.name}
              referrerPolicy="no-referrer"
              onError={() => setErrored(true)}
              onClick={() => {
                if (zoom === 1) setZoom(2);
              }}
              draggable={false}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transition: dragStartRef.current ? 'none' : 'transform 160ms ease-out',
              }}
              className="max-h-[46vh] lg:max-h-[84vh] max-w-full object-contain rounded-xl shadow-2xl"
            />
          )}
        </div>

        <div className="hidden sm:block absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-md bg-black/60 text-[11px] text-white/80 pointer-events-none">
          {zoom > 1 ? 'Drag image to inspect details · Esc to close' : 'Tap or double-click image to zoom'}
        </div>
      </div>

      {/* Product Details Drawer / Panel */}
      <aside className="w-full lg:w-[400px] xl:w-[440px] bg-white dark:bg-[#1B1417] text-[#1C1618] dark:text-[#F6F1EC] border-t lg:border-t-0 lg:border-l border-[#E6DDD5] dark:border-[#2E2328] p-5 sm:p-7 flex flex-col justify-between max-h-[48vh] lg:max-h-screen overflow-y-auto">
        <div className="space-y-4">
          <div className="text-xs font-mono text-[#681B32] dark:text-[#F3B7C7]">
            {product.category} · SKU {product.sku}
          </div>
          <h2 className="text-xl sm:text-2xl font-display font-bold leading-snug">
            {product.name}
          </h2>
          <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-[#E6DDD5] dark:border-[#2E2328]">
            <div className="text-2xl font-mono font-bold tabular-nums text-[#681B32] dark:text-[#F3B7C7]">
              {formatInr(product.priceInr)}
            </div>
            <div className="text-xs font-mono text-[#6B5B61] dark:text-[#B7A6AC] tabular-nums">
              {outOfStock ? 'Out of stock' : `${product.stockQuantity} units available`}
            </div>
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-[#6B5B61] dark:text-[#B7A6AC] mb-1.5">
              Product Details
            </div>
            <p className="text-sm text-[#524449] dark:text-[#CBBBC1] leading-relaxed whitespace-pre-line">
              {product.description || 'Quality verified Indian retail & jewellery item from VyapaarOS.'}
            </p>
          </div>
        </div>

        <div className="pt-5 mt-5 border-t border-[#E6DDD5] dark:border-[#2E2328] flex items-center gap-3">
          <button
            type="button"
            onClick={() => onToggleSave(product.id)}
            aria-label={isSaved ? 'Remove from saved products' : 'Save product'}
            className={`min-h-[46px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              isSaved
                ? 'border-[#681B32] bg-[#681B32]/10 text-[#681B32] dark:border-[#F3B7C7] dark:text-[#F3B7C7]'
                : 'border-[#DDD1C7] dark:border-[#34262B] hover:border-[#681B32]'
            }`}
          >
            <Heart className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
            <span>{isSaved ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            disabled={outOfStock}
            onClick={() => {
              onAddToCart(product);
              onClose();
            }}
            className="flex-1 min-h-[46px] px-5 rounded-xl bg-[#681B32] text-white hover:bg-[#521426] disabled:opacity-40 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>{outOfStock ? 'Unavailable' : 'Add to Cart'}</span>
          </button>
        </div>
      </aside>
    </div>
  );
};

export const RevenueBarChart: React.FC<{
  data: Array<{ label: string; revenue: number; orders: number }>;
  title: string;
  subtitle: string;
}> = ({ data, title, subtitle }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const maxVal = Math.max(...data.map((d) => d.revenue), 1);

  return (
    <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-4 mb-6">
        <div>
          <h3 className="text-base font-semibold text-[#1C1618] dark:text-[#F6F1EC]">{title}</h3>
          <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">{subtitle}</p>
        </div>
        {hoverIdx !== null && data[hoverIdx] && (
          <div className="text-right tabular-nums">
            <div className="text-sm font-semibold font-mono text-[#681B32] dark:text-[#F3B7C7]">
              {formatInr(data[hoverIdx].revenue)}
            </div>
            <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
              {data[hoverIdx].label} · {data[hoverIdx].orders} orders
            </div>
          </div>
        )}
      </div>

      <div className="h-48 sm:h-52 flex items-end gap-2 sm:gap-3 pt-4">
        {data.map((item, idx) => {
          const heightPct = Math.max((item.revenue / maxVal) * 100, item.revenue > 0 ? 8 : 3);
          const isHovered = hoverIdx === idx;
          return (
            <div
              key={item.label}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              onClick={() => setHoverIdx(idx)}
              className="flex-1 flex flex-col items-center gap-2 h-full justify-end group cursor-pointer"
            >
              <div className="w-full flex-1 flex items-end">
                <div
                  style={{ height: `${heightPct}%` }}
                  className={`w-full rounded-t-md transition-all duration-200 ${
                    item.revenue === 0
                      ? 'bg-[#EDE5DE] dark:bg-[#2B2025]'
                      : isHovered
                        ? 'bg-[#681B32] dark:bg-[#C84B6E]'
                        : 'bg-[#681B32]/80 dark:bg-[#9E3554]'
                  }`}
                />
              </div>
              <span className="text-[11px] sm:text-xs font-medium text-[#6B5B61] dark:text-[#B7A6AC] whitespace-nowrap">
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const InvoiceModal: React.FC<{
  order: Order;
  business: BusinessProfile | null;
  onClose: () => void;
}> = ({ order, business, onClose }) => {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-8 text-[#1C1618] dark:text-[#F6F1EC]">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#E6DDD5] dark:border-[#2E2328] pb-5">
          <div>
            <div className="text-xl font-display font-bold text-[#681B32] dark:text-[#F3B7C7]">
              {business?.name || 'VyapaarOS Merchant'}
            </div>
            <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-1">
              {[business?.address, business?.city, business?.state].filter(Boolean).join(', ')}
            </p>
            {business?.gstin && (
              <p className="text-xs font-mono text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
                GSTIN: {business.gstin}
              </p>
            )}
          </div>
          <div className="sm:text-right">
            <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">Tax Invoice</div>
            <div className="text-base font-mono font-semibold mt-0.5">{order.orderNumber}</div>
            <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
              {formatShortDate(order.createdAt)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 py-5 border-b border-[#E6DDD5] dark:border-[#2E2328] text-sm">
          <div>
            <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mb-1">Billed To</div>
            <div className="font-semibold">{order.customerName}</div>
            <div className="text-xs font-mono text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
              {order.customerPhone}
            </div>
          </div>
          <div className="sm:text-right">
            <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mb-1">Payment & Dispatch</div>
            <div className="font-medium">
              {order.paymentMethod} · {order.paymentStatus}
            </div>
            {order.deliveryPartner && (
              <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
                {order.deliveryPartner} {order.trackingCode ? `(${order.trackingCode})` : ''}
              </div>
            )}
          </div>
        </div>

        <div className="overflow-x-auto my-5">
          <table className="w-full text-sm min-w-[440px]">
            <thead>
              <tr className="border-b border-[#E6DDD5] dark:border-[#2E2328] text-xs text-[#6B5B61] dark:text-[#B7A6AC]">
                <th className="text-left py-2 font-medium">Item</th>
                <th className="text-left py-2 font-medium">SKU</th>
                <th className="text-right py-2 font-medium">Qty</th>
                <th className="text-right py-2 font-medium">Rate</th>
                <th className="text-right py-2 font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0E8E1] dark:divide-[#271D21]">
              {(order.items || []).map((it) => (
                <tr key={it.id}>
                  <td className="py-3 font-medium">{it.productName}</td>
                  <td className="py-3 font-mono text-xs text-[#6B5B61] dark:text-[#B7A6AC]">{it.sku}</td>
                  <td className="py-3 text-right font-mono tabular-nums">{it.quantity}</td>
                  <td className="py-3 text-right font-mono tabular-nums">{formatInr(it.unitPriceInr)}</td>
                  <td className="py-3 text-right font-mono tabular-nums font-medium">
                    {formatInr(it.lineTotalInr)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end border-t border-[#E6DDD5] dark:border-[#2E2328] pt-4">
          <div className="w-full sm:w-64 space-y-2 text-sm">
            <div className="flex justify-between text-[#6B5B61] dark:text-[#B7A6AC]">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">{formatInr(order.subtotalInr)}</span>
            </div>
            <div className="flex justify-between text-[#6B5B61] dark:text-[#B7A6AC]">
              <span>GST</span>
              <span className="font-mono tabular-nums">{formatInr(order.gstAmountInr)}</span>
            </div>
            <div className="flex justify-between text-base font-bold pt-2 border-t border-[#E6DDD5] dark:border-[#2E2328]">
              <span>Total Payable</span>
              <span className="font-mono tabular-nums text-[#681B32] dark:text-[#F3B7C7]">
                {formatInr(order.totalInr)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 mt-8 pt-4 border-t border-[#E6DDD5] dark:border-[#2E2328] no-print">
          <button
            onClick={() => window.print()}
            className="min-h-[42px] px-4 py-2 text-sm font-medium rounded-lg border border-[#E6DDD5] dark:border-[#2E2328] hover:bg-[#F7F1EB] dark:hover:bg-[#261C20] transition-colors whitespace-nowrap cursor-pointer"
          >
            Print / Save PDF
          </button>
          <button
            onClick={onClose}
            className="min-h-[42px] px-5 py-2 text-sm font-medium rounded-lg bg-[#681B32] text-white hover:bg-[#521426] transition-colors whitespace-nowrap cursor-pointer"
          >
            Close Invoice
          </button>
        </div>
      </div>
    </div>
  );
};
