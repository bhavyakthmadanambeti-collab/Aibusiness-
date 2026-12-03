export type PageRoute =
  | 'home'
  | 'shop'
  | 'about'
  | 'features'
  | 'pricing'
  | 'contact'
  | 'signup'
  | 'login'
  | 'forgot-password'
  | 'dashboard'
  | 'products'
  | 'inventory'
  | 'orders'
  | 'customers'
  | 'analytics'
  | 'assistant'
  | 'settings'
  | 'subscription'
  | 'admin'
  | 'owner-portal';

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: string;
  businessId: number | null;
  adminVerified?: boolean;
}

export interface BusinessProfile {
  id: number;
  ownerUid: string;
  name: string;
  category: string;
  gstin: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  subscriptionPlan: 'FREE' | 'BASIC' | 'PROFESSIONAL' | 'BUSINESS_PRO';
  subscriptionStatus: string;
  whatsappOptIn: boolean;
  isSuspended: boolean;
  createdAt: string;
}

export interface Product {
  id: number;
  businessId: number;
  sku: string;
  name: string;
  category: string;
  description: string;
  priceInr: number;
  costInr: number;
  stockQuantity: number;
  lowStockThreshold: number;
  imageUrl: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryLog {
  id: number;
  productId: number;
  productName: string;
  sku: string;
  changeType: 'purchase' | 'sale' | 'adjustment' | 'return';
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  unitCostInr: number;
  supplierName: string;
  referenceNote: string;
  createdAt: string;
}

export interface Customer {
  id: number;
  businessId: number;
  name: string;
  phone: string;
  email: string;
  city: string;
  segment: 'VIP' | 'Repeat' | 'Regular' | 'Wholesale';
  whatsappOptIn: boolean;
  totalSpentInr: number;
  ordersCount: number;
  notes: string;
  createdAt: string;
}

export interface OrderItem {
  id: number;
  orderId: number;
  productId: number;
  productName: string;
  sku: string;
  quantity: number;
  unitPriceInr: number;
  lineTotalInr: number;
}

export interface Order {
  id: number;
  businessId: number;
  orderNumber: string;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  status: 'pending' | 'confirmed' | 'packed' | 'shipped' | 'delivered' | 'cancelled';
  paymentStatus: 'unpaid' | 'paid' | 'refunded';
  paymentMethod: string;
  subtotalInr: number;
  gstAmountInr: number;
  totalInr: number;
  trackingCode: string;
  deliveryPartner: string;
  notes: string;
  createdAt: string;
  items?: OrderItem[];
}

export interface SubscriptionPlan {
  code: 'FREE' | 'BASIC' | 'PROFESSIONAL' | 'BUSINESS_PRO';
  name: string;
  audience: string;
  monthlyInr: number;
  annualInr: number;
  productLimit: number;
  staffLimit: number;
  aiMonthlyQueries: number;
  whatsappTemplates: boolean;
  features: string[];
}

export interface DashboardData {
  kpis: {
    totalRevenueInr: number;
    totalOrders: number;
    totalProducts: number;
    lowStockCount: number;
    totalCustomers: number;
    monthlySalesInr: number;
    weeklySalesInr: number;
    inventoryValuationInr: number;
  };
  lowStockProducts: Product[];
  recentTransactions: Order[];
  bestSellingProducts: Array<{
    productId: number;
    name: string;
    sku: string;
    unitsSold: number;
    revenueInr: number;
  }>;
  monthlyRevenueSeries: Array<{ label: string; revenue: number; orders: number }>;
  weeklyRevenueSeries: Array<{ label: string; revenue: number; orders: number }>;
  categoryBreakdown: Array<{ category: string; count: number; stockValueInr: number }>;
}

export function formatInr(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
