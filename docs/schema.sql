-- VyapaarOS PostgreSQL Database Schema Reference
-- Managed in production via Drizzle ORM (src/db/schema.ts)

CREATE TABLE businesses (
  id SERIAL PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Jewellery',
  gstin TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  city TEXT DEFAULT 'Jaipur',
  state TEXT DEFAULT 'Rajasthan',
  merchant_upi_id TEXT NOT NULL DEFAULT '9030957387@axl',
  subscription_plan TEXT NOT NULL DEFAULT 'FREE',
  subscription_status TEXT NOT NULL DEFAULT 'active',
  whatsapp_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE owner_accounts (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT 'VyapaarOS Store Owner',
  business_id INTEGER REFERENCES businesses(id),
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE owner_login_history (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER REFERENCES owner_accounts(id),
  username TEXT NOT NULL,
  status TEXT NOT NULL,
  ip_address TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  full_name TEXT NOT NULL DEFAULT 'Business Owner',
  role TEXT NOT NULL DEFAULT 'owner',
  business_id INTEGER REFERENCES businesses(id),
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  reset_token_hash TEXT,
  reset_token_expires_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE products (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  description TEXT DEFAULT '',
  price_inr DOUBLE PRECISION NOT NULL,
  cost_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
  stock_quantity INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER NOT NULL DEFAULT 5,
  image_url TEXT DEFAULT '',
  is_available_on_storefront BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE inventory_logs (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  change_type TEXT NOT NULL,
  quantity_delta INTEGER NOT NULL,
  previous_stock INTEGER NOT NULL,
  new_stock INTEGER NOT NULL,
  unit_cost_inr DOUBLE PRECISION DEFAULT 0,
  supplier_name TEXT DEFAULT '',
  reference_note TEXT DEFAULT '',
  created_by_uid TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE customers (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  customer_code TEXT,
  google_subject_id TEXT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT DEFAULT '',
  google_email TEXT DEFAULT '',
  profile_picture_url TEXT DEFAULT '',
  city TEXT DEFAULT '',
  segment TEXT NOT NULL DEFAULT 'Regular',
  whatsapp_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  account_status TEXT NOT NULL DEFAULT 'active',
  auth_provider TEXT NOT NULL DEFAULT 'google',
  login_count INTEGER NOT NULL DEFAULT 0,
  last_login_at TIMESTAMP,
  last_order_at TIMESTAMP,
  total_spent_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
  orders_count INTEGER NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE customer_sessions (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  session_token_hash TEXT NOT NULL UNIQUE,
  device_type TEXT NOT NULL DEFAULT 'Desktop',
  os_name TEXT NOT NULL DEFAULT 'Unknown',
  browser_name TEXT NOT NULL DEFAULT 'Unknown',
  ip_address TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  expires_at TIMESTAMP NOT NULL,
  revoked_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE customer_login_history (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  google_email TEXT NOT NULL,
  google_subject_id TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'login',
  device_type TEXT NOT NULL DEFAULT 'Desktop',
  os_name TEXT NOT NULL DEFAULT 'Unknown',
  browser_name TEXT NOT NULL DEFAULT 'Unknown',
  ip_address TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE customer_account_status (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL UNIQUE REFERENCES customers(id) ON DELETE CASCADE,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  status TEXT NOT NULL DEFAULT 'active',
  reason TEXT DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT 'system',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  order_number TEXT NOT NULL,
  customer_id INTEGER REFERENCES customers(id),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_email TEXT DEFAULT '',
  delivery_address TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  payment_status TEXT NOT NULL DEFAULT 'pending',
  payment_method TEXT NOT NULL DEFAULT 'UPI',
  subtotal_inr DOUBLE PRECISION NOT NULL,
  gst_amount_inr DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_inr DOUBLE PRECISION NOT NULL,
  tracking_code TEXT DEFAULT '',
  delivery_partner TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  product_name TEXT NOT NULL,
  sku TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price_inr DOUBLE PRECISION NOT NULL,
  line_total_inr DOUBLE PRECISION NOT NULL
);

CREATE TABLE customer_orders (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  order_number TEXT NOT NULL,
  amount_inr DOUBLE PRECISION NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending',
  order_status TEXT NOT NULL DEFAULT 'pending',
  ordered_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE customer_cart_items (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE customer_saved_products (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  saved_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE upi_payments (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
  order_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  merchant_upi_id TEXT NOT NULL DEFAULT '9030957387@axl',
  merchant_name TEXT NOT NULL DEFAULT 'VyapaarOS',
  amount_inr DOUBLE PRECISION NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  transaction_note TEXT NOT NULL DEFAULT 'VyapaarOS Order Payment',
  upi_intent_uri TEXT NOT NULL,
  customer_submitted_utr TEXT DEFAULT '',
  utr_reference TEXT DEFAULT '',
  payment_status TEXT NOT NULL DEFAULT 'pending',
  verification_method TEXT NOT NULL DEFAULT 'pending',
  verified_by TEXT DEFAULT '',
  verified_at TIMESTAMP,
  refunded_at TIMESTAMP,
  refund_note TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE whatsapp_notifications (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  customer_id INTEGER REFERENCES customers(id),
  order_id INTEGER REFERENCES orders(id),
  recipient_phone TEXT NOT NULL,
  template_type TEXT NOT NULL,
  message_body TEXT NOT NULL,
  consent_verified BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'prepared',
  external_message_id TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE subscriptions (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  plan_code TEXT NOT NULL DEFAULT 'FREE',
  amount_inr INTEGER NOT NULL DEFAULT 0,
  billing_cycle TEXT NOT NULL DEFAULT 'monthly',
  status TEXT NOT NULL DEFAULT 'active',
  provider TEXT NOT NULL DEFAULT 'free_tier',
  payment_reference TEXT DEFAULT '',
  started_at TIMESTAMP NOT NULL DEFAULT NOW(),
  renews_at TIMESTAMP
);

CREATE TABLE support_requests (
  id SERIAL PRIMARY KEY,
  business_id INTEGER REFERENCES businesses(id),
  user_email TEXT NOT NULL,
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  admin_notes TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  business_id INTEGER REFERENCES businesses(id),
  actor_uid TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT DEFAULT '',
  details TEXT DEFAULT '',
  ip_address TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE app_settings (
  id SERIAL PRIMARY KEY,
  setting_key TEXT NOT NULL UNIQUE,
  setting_value TEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
