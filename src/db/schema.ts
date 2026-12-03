import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const businesses = pgTable('businesses', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  name: text('name').notNull(),
  category: text('category').notNull().default('Jewellery'),
  gstin: text('gstin').default(''),
  phone: text('phone').default(''),
  email: text('email').default(''),
  address: text('address').default(''),
  city: text('city').default('Jaipur'),
  state: text('state').default('Rajasthan'),
  merchantUpiId: text('merchant_upi_id').notNull().default('9030957387@axl'),
  subscriptionPlan: text('subscription_plan').notNull().default('FREE'),
  subscriptionStatus: text('subscription_status').notNull().default('active'),
  whatsappOptIn: boolean('whatsapp_opt_in').notNull().default(false),
  isSuspended: boolean('is_suspended').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const ownerAccounts = pgTable('owner_accounts', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  fullName: text('full_name').notNull().default('VyapaarOS Store Owner'),
  businessId: integer('business_id').references(() => businesses.id),
  mustChangePassword: boolean('must_change_password').notNull().default(true),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const ownerLoginHistory = pgTable('owner_login_history', {
  id: serial('id').primaryKey(),
  ownerId: integer('owner_id').references(() => ownerAccounts.id),
  username: text('username').notNull(),
  status: text('status').notNull(), // success | failed | logout
  ipAddress: text('ip_address').default(''),
  userAgent: text('user_agent').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull().default('Business Owner'),
  role: text('role').notNull().default('owner'), // owner | manager | staff | super_admin
  businessId: integer('business_id').references(() => businesses.id),
  isSuspended: boolean('is_suspended').notNull().default(false),
  resetTokenHash: text('reset_token_hash'),
  resetTokenExpiresAt: timestamp('reset_token_expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  sku: text('sku').notNull(),
  name: text('name').notNull(),
  category: text('category').notNull().default('General'),
  description: text('description').default(''),
  priceInr: doublePrecision('price_inr').notNull(),
  costInr: doublePrecision('cost_inr').notNull().default(0),
  stockQuantity: integer('stock_quantity').notNull().default(0),
  lowStockThreshold: integer('low_stock_threshold').notNull().default(5),
  imageUrl: text('image_url').default(''),
  isAvailableOnStorefront: boolean('is_available_on_storefront').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const inventoryLogs = pgTable('inventory_logs', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  changeType: text('change_type').notNull(), // purchase | sale | adjustment | return
  quantityDelta: integer('quantity_delta').notNull(),
  previousStock: integer('previous_stock').notNull(),
  newStock: integer('new_stock').notNull(),
  unitCostInr: doublePrecision('unit_cost_inr').default(0),
  supplierName: text('supplier_name').default(''),
  referenceNote: text('reference_note').default(''),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  customerCode: text('customer_code'),
  googleSubjectId: text('google_subject_id'),
  name: text('name').notNull(),
  phone: text('phone').notNull().default(''),
  email: text('email').default(''),
  googleEmail: text('google_email').default(''),
  profilePictureUrl: text('profile_picture_url').default(''),
  city: text('city').default(''),
  segment: text('segment').notNull().default('Regular'), // VIP | Repeat | Regular | Wholesale
  whatsappOptIn: boolean('whatsapp_opt_in').notNull().default(false),
  accountStatus: text('account_status').notNull().default('active'), // active | blocked
  authProvider: text('auth_provider').notNull().default('google'),
  loginCount: integer('login_count').notNull().default(0),
  lastLoginAt: timestamp('last_login_at'),
  lastOrderAt: timestamp('last_order_at'),
  totalSpentInr: doublePrecision('total_spent_inr').notNull().default(0),
  ordersCount: integer('orders_count').notNull().default(0),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const customerSessions = pgTable('customer_sessions', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  sessionTokenHash: text('session_token_hash').notNull().unique(),
  deviceType: text('device_type').notNull().default('Desktop'),
  osName: text('os_name').notNull().default('Unknown'),
  browserName: text('browser_name').notNull().default('Unknown'),
  ipAddress: text('ip_address').default(''),
  userAgent: text('user_agent').default(''),
  expiresAt: timestamp('expires_at').notNull(),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
});

export const customerLoginHistory = pgTable('customer_login_history', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  googleEmail: text('google_email').notNull(),
  googleSubjectId: text('google_subject_id').notNull(),
  eventType: text('event_type').notNull().default('login'), // login | logout | blocked_attempt | account_switched
  deviceType: text('device_type').notNull().default('Desktop'), // Mobile | Tablet | Laptop | Desktop
  osName: text('os_name').notNull().default('Unknown'),
  browserName: text('browser_name').notNull().default('Unknown'),
  ipAddress: text('ip_address').default(''),
  userAgent: text('user_agent').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customerAccountStatus = pgTable('customer_account_status', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  status: text('status').notNull().default('active'), // active | blocked
  reason: text('reason').default(''),
  updatedBy: text('updated_by').notNull().default('system'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  orderNumber: text('order_number').notNull(),
  customerId: integer('customer_id').references(() => customers.id),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  customerEmail: text('customer_email').default(''),
  deliveryAddress: text('delivery_address').default(''),
  status: text('status').notNull().default('pending'), // pending | confirmed | packed | shipped | delivered | cancelled
  paymentStatus: text('payment_status').notNull().default('pending'), // pending | paid | failed | refunded
  paymentMethod: text('payment_method').notNull().default('UPI'),
  subtotalInr: doublePrecision('subtotal_inr').notNull(),
  gstAmountInr: doublePrecision('gst_amount_inr').notNull().default(0),
  totalInr: doublePrecision('total_inr').notNull(),
  trackingCode: text('tracking_code').default(''),
  deliveryPartner: text('delivery_partner').default(''),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  productName: text('product_name').notNull(),
  sku: text('sku').notNull(),
  quantity: integer('quantity').notNull(),
  unitPriceInr: doublePrecision('unit_price_inr').notNull(),
  lineTotalInr: doublePrecision('line_total_inr').notNull(),
});

export const customerOrders = pgTable('customer_orders', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  orderNumber: text('order_number').notNull(),
  amountInr: doublePrecision('amount_inr').notNull(),
  paymentStatus: text('payment_status').notNull().default('pending'),
  orderStatus: text('order_status').notNull().default('pending'),
  orderedAt: timestamp('ordered_at').defaultNow().notNull(),
});

export const customerCartItems = pgTable('customer_cart_items', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  quantity: integer('quantity').notNull().default(1),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const customerSavedProducts = pgTable('customer_saved_products', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  savedAt: timestamp('saved_at').defaultNow().notNull(),
});

export const upiPayments = pgTable('upi_payments', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull()
    .unique(),
  orderNumber: text('order_number').notNull(),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  merchantUpiId: text('merchant_upi_id').notNull().default('9030957387@axl'),
  merchantName: text('merchant_name').notNull().default('VyapaarOS'),
  amountInr: doublePrecision('amount_inr').notNull(),
  currency: text('currency').notNull().default('INR'),
  transactionNote: text('transaction_note').notNull().default('VyapaarOS Order Payment'),
  upiIntentUri: text('upi_intent_uri').notNull(),
  customerSubmittedUtr: text('customer_submitted_utr').default(''),
  utrReference: text('utr_reference').default(''),
  paymentStatus: text('payment_status').notNull().default('pending'), // pending | paid | failed | refunded
  verificationMethod: text('verification_method').notNull().default('pending'), // pending | manual_owner_reconciliation | razorpay_webhook
  verifiedBy: text('verified_by').default(''),
  verifiedAt: timestamp('verified_at'),
  refundedAt: timestamp('refunded_at'),
  refundNote: text('refund_note').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const whatsappNotifications = pgTable('whatsapp_notifications', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  customerId: integer('customer_id').references(() => customers.id),
  orderId: integer('order_id').references(() => orders.id),
  recipientPhone: text('recipient_phone').notNull(),
  templateType: text('template_type').notNull(),
  messageBody: text('message_body').notNull(),
  consentVerified: boolean('consent_verified').notNull().default(false),
  status: text('status').notNull().default('prepared'),
  externalMessageId: text('external_message_id').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subscriptions = pgTable('subscriptions', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id)
    .notNull(),
  planCode: text('plan_code').notNull().default('FREE'),
  amountInr: integer('amount_inr').notNull().default(0),
  billingCycle: text('billing_cycle').notNull().default('monthly'),
  status: text('status').notNull().default('active'),
  provider: text('provider').notNull().default('free_tier'),
  paymentReference: text('payment_reference').default(''),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  renewsAt: timestamp('renews_at'),
});

export const supportRequests = pgTable('support_requests', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id').references(() => businesses.id),
  userEmail: text('user_email').notNull(),
  name: text('name').notNull(),
  subject: text('subject').notNull(),
  category: text('category').notNull().default('General'),
  message: text('message').notNull(),
  status: text('status').notNull().default('open'),
  adminNotes: text('admin_notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id').references(() => businesses.id),
  actorUid: text('actor_uid').notNull(),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  resourceType: text('resource_type').notNull(),
  resourceId: text('resource_id').default(''),
  details: text('details').default(''),
  ipAddress: text('ip_address').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  id: serial('id').primaryKey(),
  settingKey: text('setting_key').notNull().unique(),
  settingValue: text('setting_value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const businessesRelations = relations(businesses, ({ many }) => ({
  users: many(users),
  products: many(products),
  customers: many(customers),
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ many, one }) => ({
  items: many(orderItems),
  upiPayment: one(upiPayments, {
    fields: [orders.id],
    references: [upiPayments.orderId],
  }),
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
}));
