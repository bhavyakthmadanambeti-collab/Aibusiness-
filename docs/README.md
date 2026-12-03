# VyapaarOS — Architecture, UPI Payments, Owner Portal, Deployment & Testing Guide

## 1. Project Structure
- `server.ts` — Express + Vite full-stack server on port 3000 with security headers and static build serving.
- `src/db/schema.ts` & `src/db/index.ts` — PostgreSQL schema & pooled Drizzle ORM connection (`businesses`, `owner_accounts`, `owner_login_history`, `users`, `products`, `inventory_logs`, `customers`, `customer_sessions`, `customer_login_history`, `customer_account_status`, `customer_orders`, `customer_cart_items`, `customer_saved_products`, `orders`, `order_items`, `upi_payments`, `whatsapp_notifications`, `subscriptions`, `support_requests`, `audit_logs`, `app_settings`).
- `src/server/customer-routes.ts` — Mandatory Customer Google OAuth 2.0 / OIDC sign-in router (`/api/customer/auth/*`), non-invasive device/OS/browser parsing, SHA-256 hashed HttpOnly cookie sessions (`vyapaar_cust_session`), CSRF protection, duplicate-safe customer upserts, login history audit trail, and self-deletion.
- `src/server/upi.ts` — Standard `upi://pay` intent builder (`9030957387@axl`, `VyapaarOS`, `INR`) and automatic server-side bootstrap (seeding storefront catalog & hashing initial Owner credentials securely with salted `scrypt`).
- `src/server/owner-routes.ts` — Storefront & UPI Checkout APIs (`/api/storefront/*`, including PostgreSQL cross-device Cart & Saved Products sync), Razorpay HMAC-SHA256 webhook verification (`/api/payments/webhook/razorpay`), and Protected Owner Portal endpoints (`/api/owner/*`, including Customer Management & Device Activity).
- `src/server/routes.ts` — Multi-tenant merchant SaaS APIs (`/api/auth/*`, `/api/dashboard`, `/api/products`, `/api/inventory/*`, `/api/orders`, `/api/customers`, `/api/whatsapp/*`, `/api/ai/*`, `/api/subscriptions/*`, `/api/admin/*`).
- `src/pages/*` — Single unified responsive React + Tailwind codebase adapting across Mobile (2-col grid, drawer nav, 44px touch targets, full-screen zoom lightbox), Tablet (2–3 cols), Laptop (3–4 cols), and Desktop (4–5 cols), including Mandatory Google Sign-In with mobile redirect fallback (`CustomerSignInPage.tsx`), Storefront (`StorefrontPage.tsx`), and Collapsible-Sidebar Owner Portal (`OwnerPortalPage.tsx` + `OwnerCustomersTab.tsx` + `OwnerDevicesTab.tsx`).
- `flutter_app/` — Companion Flutter/Dart app supporting both Customer Storefront + UPI App Intent launching (`url_launcher`) and Protected Owner Portal verification/management.

## 2. Installation & Google OAuth Setup
1. Install Node.js 20+ and PostgreSQL (or use the provisioned Cloud SQL instance).
2. Copy `.env.example` to `.env` and fill in `GEMINI_API_KEY`, `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`.
   - Default Merchant UPI ID: `DEFAULT_MERCHANT_UPI_ID="9030957387@axl"`.
   - Initial Owner Portal development credentials are seeded server-side with salted `scrypt` hashing (`mustChangePassword: true`); change the temporary owner password inside **Owner Portal -> Security & Settings** before deploying to production.
3. **Configure Google OAuth 2.0 / OpenID Connect** (required before customers can complete live Google sign-in across desktop & mobile browsers):
   - Open Google Cloud Console / Firebase Authentication (`firebase-applet-config.json` project) -> **Sign-in method -> Google -> Enable**.
   - Add your local & production hostnames (`localhost`, your `*.run.app` service URL, and custom domain) to Firebase Auth **Authorized domains** and Google Cloud OAuth 2.0 Client **Authorized JavaScript origins** and **Authorized redirect URIs** (`https://<project-authDomain>/__/auth/handler`).
   - Mobile browsers that block OAuth popups automatically fall back to `signInWithRedirect` and resume via `getRedirectResult` cleanly.
4. Install dependencies: `npm install`
5. Push schema to PostgreSQL: `npx drizzle-kit push --config=src/db/drizzle.config.ts`
6. Run development server: `npm run dev` (starts on `http://localhost:3000`).
7. Run Flutter mobile app: `cd flutter_app && flutter pub get && flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000`

## 3. Customer Google Sign-In, Cross-Device Sync & UPI Checkout API
- `POST /api/customer/auth/google` — Verifies Google/Firebase OIDC ID token server-side (`firebase.sign_in_provider === 'google.com'`, `email_verified === true`), rejects blocked accounts (`403`), upserts `customers` without duplicates (`google_subject_id` / `google_email`), logs device type (`Mobile`/`Tablet`/`Laptop`/`Desktop`), OS, and browser non-invasively, and issues a hashed `HttpOnly` cookie session.
- `GET /api/customer/auth/me` — Automatically recognizes returning customers from their HttpOnly session cookie, returning recent orders, `cartCount`, and `savedProductIds`.
- `POST /api/customer/auth/logout` & `DELETE /api/customer/auth/me` — Session logout / self-service account deletion.
- `GET /api/storefront/catalog` — Public storefront products (`isAvailableOnStorefront = true`) and configured merchant UPI ID (`9030957387@axl`).
- `GET /api/storefront/cart`, `PUT /api/storefront/cart/item`, `DELETE /api/storefront/cart` — PostgreSQL-backed cross-device shopping cart synced across all devices signed into the same Google account.
- `GET /api/storefront/saved`, `POST /api/storefront/saved/toggle` — PostgreSQL-backed cross-device saved/wishlist products synced across all customer devices.
- `POST /api/storefront/orders` — Requires authenticated Google customer session + CSRF header (`X-Requested-With: VyapaarOS`), calculates subtotal + GST in INR, decrements stock atomically, clears synced cart, writes `customer_orders` + `customers.orders_count`, and creates `upi_payments` ledger row.
- `GET /api/storefront/my-orders`, `POST /api/storefront/orders/:orderNumber/utr`, `GET /api/storefront/orders/track` — Protected order history, UTR submission, and tracking.
- `POST /api/payments/webhook/razorpay` — Verifies `x-razorpay-signature` using HMAC-SHA256 against `RAZORPAY_WEBHOOK_SECRET` and reconciles `payment.captured` idempotently.

## 4. Protected Owner Portal API (`/api/owner/*`)
- `POST /api/owner/login` & `POST /api/owner/logout` — Rate-limited authentication with login history audit trail.
- `POST /api/owner/change-credentials` — Update Owner username and password (hashes with salted `scrypt`, clears `mustChangePassword`).
- `GET /api/owner/dashboard` — Total website sales, received/pending/failed/refunded UPI totals, daily/monthly/annual revenue charts, and recent transactions.
- `GET /api/owner/payments`, `POST /api/owner/payments/:id/verify`, `POST /api/owner/payments/:id/refund` — Manual UTR verification (`mark_paid` / `mark_failed`) with duplicate-confirmation & duplicate-UTR protection, plus refund recording.
- `GET /api/owner/customers`, `GET /api/owner/customers/export`, `GET /api/owner/customers/:id`, `PATCH /api/owner/customers/:id/status`, `DELETE /api/owner/customers/:id` — Customer Management KPIs, filters, CSV export, instant Block/Unblock, and Delete controls.
- `GET /api/owner/devices` — Customer Device Activity insights (summary breakdown across Mobile/Tablet/Laptop/Desktop, distinct devices per customer, OS & browser insights, and recent login feed).
- `GET/POST/PATCH/DELETE /api/owner/products` — Live storefront catalog, image upload, pricing, stock, and visibility controls.
- `GET/PATCH /api/owner/orders` — Fulfillment stages, tracking codes, stock restoration on cancel, and GST invoices.
- `GET /api/owner/security` — Owner login history and audit trail.

## 5. Production Deployment (Cloud Run / Render)
- Build frontend bundle: `npm run build`
- Start production server: `NODE_ENV=production npm start`
- Configure secrets in your cloud secret manager: `GEMINI_API_KEY`, `SESSION_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `WHATSAPP_BUSINESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`.
- Ensure your production URL is registered in Firebase Authentication Authorized Domains & Google Cloud OAuth 2.0 Redirect URIs/Origins.
- Log into `/owner-portal` (Owner Portal) immediately on first deploy to replace the temporary owner password.

## 6. Testing Checklist
1. Verify responsive layout with zero horizontal overflow at Mobile (`390px`), Tablet (`768px`), Laptop (`1280px`), and Desktop (`1600px`) widths, and verify full-screen product zoom lightbox.
2. Verify `GET/PUT/DELETE /api/storefront/cart` and `GET/POST /api/storefront/saved*` persist across sessions/devices for the same Google customer and automatically clear cart upon placing an order.
3. Log into Owner Portal (`/owner-portal`) -> verify collapsible sidebar on mobile, **Customer Management**, and **Device Activity** (`/api/owner/devices`) showing distinct device types, OS, and browsers per customer.
4. Run `npm run lint` and `npm run build` to verify TypeScript and production bundle integrity.
