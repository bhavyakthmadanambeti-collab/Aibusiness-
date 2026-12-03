import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { and, desc, eq, gt, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  auditLogs,
  customerAccountStatus,
  customerCartItems,
  customerLoginHistory,
  customerOrders,
  customers,
  customerSavedProducts,
  customerSessions,
  orders,
  whatsappNotifications,
} from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { hashToken } from '../lib/auth-crypto.ts';
import { ensureStorefrontAndOwnerBootstrap } from './upi.ts';

export const CUSTOMER_SESSION_COOKIE = 'vyapaar_cust_session';
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

const customerAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Please try again in a few minutes.' },
});

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isSecureCookieRequest(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || xfProto.includes('https') || process.env.NODE_ENV === 'production';
}

export function setCustomerSessionCookie(req: Request, res: Response, rawToken: string) {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${CUSTOMER_SESSION_COOKIE}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isSecureCookieRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearCustomerSessionCookie(req: Request, res: Response) {
  const parts = [
    `${CUSTOMER_SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isSecureCookieRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function parseDeviceInfo(
  req: Request,
  screenClass?: 'Mobile' | 'Tablet' | 'Laptop' | 'Desktop',
): { deviceType: string; osName: string; browserName: string } {
  const ua = String(req.headers['user-agent'] || '');
  const chPlatform = String(req.headers['sec-ch-ua-platform'] || '').replace(/"/g, '');
  const chMobile = String(req.headers['sec-ch-ua-mobile'] || '');

  let osName = 'Unknown';
  if (/iPhone|iPod/i.test(ua)) osName = 'iOS';
  else if (/iPad/i.test(ua)) osName = 'iPadOS';
  else if (/Android/i.test(ua) || chPlatform === 'Android') osName = 'Android';
  else if (/Windows/i.test(ua) || chPlatform === 'Windows') osName = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua) || chPlatform === 'macOS') {
    osName = screenClass === 'Tablet' ? 'iPadOS' : 'macOS';
  } else if (/CrOS/i.test(ua) || chPlatform === 'Chrome OS') osName = 'ChromeOS';
  else if (/Linux/i.test(ua) || chPlatform === 'Linux') osName = 'Linux';

  let browserName = 'Unknown';
  if (/EdgA?|EdgiOS/i.test(ua)) browserName = 'Edge';
  else if (/OPR|Opera/i.test(ua)) browserName = 'Opera';
  else if (/Firefox|FxiOS/i.test(ua)) browserName = 'Firefox';
  else if (/Chrome|CriOS/i.test(ua)) browserName = 'Chrome';
  else if (/Safari/i.test(ua)) browserName = 'Safari';

  let deviceType = screenClass || 'Desktop';
  if (!screenClass) {
    if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
      deviceType = 'Tablet';
    } else if (/Mobile|iPhone|iPod|Android.*Mobile/i.test(ua) || chMobile === '?1') {
      deviceType = 'Mobile';
    } else if (/Macintosh|Windows NT/i.test(ua)) {
      deviceType = 'Laptop';
    } else {
      deviceType = 'Desktop';
    }
  } else if (osName === 'iOS') {
    deviceType = 'Mobile';
  } else if (osName === 'iPadOS') {
    deviceType = 'Tablet';
  }

  return { deviceType, osName, browserName };
}

export function verifyCookieMutationCsrf(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'VyapaarOS') {
    return true;
  }
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export interface AuthenticatedCustomer {
  id: number;
  businessId: number;
  customerCode: string;
  googleSubjectId: string;
  name: string;
  googleEmail: string;
  profilePictureUrl: string;
  phone: string;
  accountStatus: string;
  loginCount: number;
  ordersCount: number;
  totalSpentInr: number;
  createdAt: Date;
  lastLoginAt: Date | null;
  lastOrderAt: Date | null;
  sessionId: number;
}

export async function resolveActiveCustomerFromRequest(
  req: Request,
): Promise<{ customer: AuthenticatedCustomer | null; blocked: boolean }> {
  const cookies = parseCookies(req);
  const rawToken = cookies[CUSTOMER_SESSION_COOKIE];
  if (!rawToken) return { customer: null, blocked: false };

  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const rows = await db
    .select({
      sessionId: customerSessions.id,
      revokedAt: customerSessions.revokedAt,
      customer: customers,
    })
    .from(customerSessions)
    .innerJoin(customers, eq(customerSessions.customerId, customers.id))
    .where(
      and(
        eq(customerSessions.sessionTokenHash, tokenHash),
        gt(customerSessions.expiresAt, now),
      ),
    )
    .limit(1);

  if (rows.length === 0) return { customer: null, blocked: false };

  const { sessionId, revokedAt, customer } = rows[0];
  if (customer.accountStatus === 'blocked') {
    if (!revokedAt) {
      await db
        .update(customerSessions)
        .set({ revokedAt: now })
        .where(eq(customerSessions.id, sessionId));
    }
    return { customer: null, blocked: true };
  }
  if (revokedAt) {
    return { customer: null, blocked: false };
  }

  // Update lastSeenAt asynchronously
  db.update(customerSessions)
    .set({ lastSeenAt: now })
    .where(eq(customerSessions.id, sessionId))
    .catch(() => {});

  return {
    blocked: false,
    customer: {
      id: customer.id,
      businessId: customer.businessId,
      customerCode: customer.customerCode || `CUST-${String(customer.id).padStart(5, '0')}`,
      googleSubjectId: customer.googleSubjectId || '',
      name: customer.name,
      googleEmail: customer.googleEmail || customer.email || '',
      profilePictureUrl: customer.profilePictureUrl || '',
      phone: customer.phone || '',
      accountStatus: customer.accountStatus,
      loginCount: customer.loginCount,
      ordersCount: customer.ordersCount,
      totalSpentInr: customer.totalSpentInr,
      createdAt: customer.createdAt,
      lastLoginAt: customer.lastLoginAt,
      lastOrderAt: customer.lastOrderAt,
      sessionId,
    },
  };
}

function serializeCustomerProfile(c: AuthenticatedCustomer) {
  return {
    id: c.id,
    customerCode: c.customerCode,
    name: c.name,
    googleEmail: c.googleEmail,
    profilePictureUrl: c.profilePictureUrl,
    phone: c.phone,
    accountStatus: c.accountStatus,
    loginCount: c.loginCount,
    ordersCount: c.ordersCount,
    totalSpentInr: c.totalSpentInr,
    createdAt: c.createdAt,
    lastLoginAt: c.lastLoginAt,
    lastOrderAt: c.lastOrderAt,
  };
}

export function createCustomerAuthRouter() {
  const router = express.Router();

  // Official Google OAuth 2.0 / OIDC ID Token Verification -> HttpOnly Cookie Session
  router.post('/google', customerAuthLimiter, async (req: Request, res: Response) => {
    if (!verifyCookieMutationCsrf(req)) {
      return res.status(403).json({ error: 'Invalid request origin or missing security header.' });
    }

    const schema = z.object({
      idToken: z.string().min(20).max(8000),
      switchAccount: z.boolean().optional(),
      screenClass: z.enum(['Mobile', 'Tablet', 'Laptop', 'Desktop']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid Google ID token is required.' });
    }

    try {
      const decoded = await adminAuth.verifyIdToken(parsed.data.idToken, true);
      const signInProvider = decoded.firebase?.sign_in_provider;
      if (signInProvider !== 'google.com') {
        return res.status(403).json({ error: 'Authentication must use a verified Google account.' });
      }
      if (!decoded.email || decoded.email_verified === false) {
        return res.status(403).json({ error: 'A verified Google email address is required.' });
      }

      const googleSubjectId =
        decoded.firebase?.identities?.['google.com']?.[0] || decoded.uid;
      const googleEmail = decoded.email.trim().toLowerCase();
      const displayName =
        (typeof decoded.name === 'string' && decoded.name.trim()) ||
        googleEmail.split('@')[0] ||
        'Customer';
      const pictureUrl = typeof decoded.picture === 'string' ? decoded.picture.trim() : '';

      const ip = req.ip || '';
      const ua = String(req.headers['user-agent'] || '').slice(0, 220);
      const device = parseDeviceInfo(req, parsed.data.screenClass);

      const boot = await ensureStorefrontAndOwnerBootstrap();

      // Revoke any prior session on this browser if switching Google account
      const priorCookies = parseCookies(req);
      if (priorCookies[CUSTOMER_SESSION_COOKIE]) {
        const priorHash = hashToken(priorCookies[CUSTOMER_SESSION_COOKIE]);
        await db
          .update(customerSessions)
          .set({ revokedAt: new Date() })
          .where(eq(customerSessions.sessionTokenHash, priorHash));
      }

      const outcome = await db.transaction(async (tx) => {
        const existingRows = await tx
          .select()
          .from(customers)
          .where(
            and(
              eq(customers.businessId, boot.businessId),
              or(
                eq(customers.googleSubjectId, googleSubjectId),
                eq(customers.googleEmail, googleEmail),
              )!,
            ),
          )
          .limit(1);

        const now = new Date();
        let customerRow = existingRows[0];

        if (customerRow) {
          if (customerRow.accountStatus === 'blocked') {
            await tx.insert(customerLoginHistory).values({
              customerId: customerRow.id,
              businessId: boot.businessId,
              googleEmail,
              googleSubjectId,
              eventType: 'blocked_attempt',
              deviceType: device.deviceType,
              osName: device.osName,
              browserName: device.browserName,
              ipAddress: ip,
              userAgent: ua,
            });
            throw new Error('ACCOUNT_BLOCKED');
          }

          const code =
            customerRow.customerCode || `CUST-${String(customerRow.id).padStart(5, '0')}`;
          const [updated] = await tx
            .update(customers)
            .set({
              customerCode: code,
              googleSubjectId,
              googleEmail,
              email: googleEmail,
              name: displayName,
              profilePictureUrl: pictureUrl || customerRow.profilePictureUrl,
              authProvider: 'google',
              loginCount: customerRow.loginCount + 1,
              lastLoginAt: now,
              updatedAt: now,
            })
            .where(eq(customers.id, customerRow.id))
            .returning();
          customerRow = updated;
        } else {
          const [inserted] = await tx
            .insert(customers)
            .values({
              businessId: boot.businessId,
              googleSubjectId,
              name: displayName,
              phone: '',
              email: googleEmail,
              googleEmail,
              profilePictureUrl: pictureUrl,
              segment: 'Regular',
              accountStatus: 'active',
              authProvider: 'google',
              loginCount: 1,
              lastLoginAt: now,
            })
            .returning();

          const code = `CUST-${String(inserted.id).padStart(5, '0')}`;
          const [withCode] = await tx
            .update(customers)
            .set({ customerCode: code })
            .where(eq(customers.id, inserted.id))
            .returning();
          customerRow = withCode;

          await tx.insert(customerAccountStatus).values({
            customerId: customerRow.id,
            businessId: boot.businessId,
            status: 'active',
            reason: 'Initial Google OAuth verification',
            updatedBy: 'google_oauth',
          });
        }

        await tx.insert(customerLoginHistory).values({
          customerId: customerRow.id,
          businessId: boot.businessId,
          googleEmail,
          googleSubjectId,
          eventType: parsed.data.switchAccount ? 'account_switched' : 'login',
          deviceType: device.deviceType,
          osName: device.osName,
          browserName: device.browserName,
          ipAddress: ip,
          userAgent: ua,
        });

        const rawSessionToken = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

        const [sessionRow] = await tx
          .insert(customerSessions)
          .values({
            customerId: customerRow.id,
            businessId: boot.businessId,
            sessionTokenHash: hashToken(rawSessionToken),
            deviceType: device.deviceType,
            osName: device.osName,
            browserName: device.browserName,
            ipAddress: ip,
            userAgent: ua,
            expiresAt,
          })
          .returning();

        return { customerRow, rawSessionToken, sessionId: sessionRow.id };
      });

      setCustomerSessionCookie(req, res, outcome.rawSessionToken);

      const safe: AuthenticatedCustomer = {
        id: outcome.customerRow.id,
        businessId: outcome.customerRow.businessId,
        customerCode:
          outcome.customerRow.customerCode ||
          `CUST-${String(outcome.customerRow.id).padStart(5, '0')}`,
        googleSubjectId: outcome.customerRow.googleSubjectId || '',
        name: outcome.customerRow.name,
        googleEmail: outcome.customerRow.googleEmail || outcome.customerRow.email || '',
        profilePictureUrl: outcome.customerRow.profilePictureUrl || '',
        phone: outcome.customerRow.phone || '',
        accountStatus: outcome.customerRow.accountStatus,
        loginCount: outcome.customerRow.loginCount,
        ordersCount: outcome.customerRow.ordersCount,
        totalSpentInr: outcome.customerRow.totalSpentInr,
        createdAt: outcome.customerRow.createdAt,
        lastLoginAt: outcome.customerRow.lastLoginAt,
        lastOrderAt: outcome.customerRow.lastOrderAt,
        sessionId: outcome.sessionId,
      };

      return res.json({
        authenticated: true,
        customer: serializeCustomerProfile(safe),
      });
    } catch (err: any) {
      if (err?.message === 'ACCOUNT_BLOCKED') {
        clearCustomerSessionCookie(req, res);
        return res.status(403).json({
          error: 'This customer account is blocked. Please contact the store owner for assistance.',
        });
      }
      console.error('Google customer auth failed:', err);
      return res.status(401).json({
        error: 'Google sign-in verification failed. Ensure Google OAuth credentials and authorized domain are configured.',
      });
    }
  });

  // Auto-recognize existing HttpOnly session when customer reopens website
  router.get('/me', async (req: Request, res: Response) => {
    try {
      const { customer, blocked } = await resolveActiveCustomerFromRequest(req);
      if (blocked) {
        clearCustomerSessionCookie(req, res);
        return res.status(403).json({
          authenticated: false,
          blocked: true,
          error: 'Your customer account has been blocked by the store owner.',
        });
      }
      if (!customer) {
        return res.json({ authenticated: false, customer: null });
      }

      const [recentOrders, cartRows, savedRows] = await Promise.all([
        db
          .select({
            orderId: customerOrders.orderId,
            orderNumber: customerOrders.orderNumber,
            amountInr: customerOrders.amountInr,
            paymentStatus: customerOrders.paymentStatus,
            orderStatus: customerOrders.orderStatus,
            orderedAt: customerOrders.orderedAt,
          })
          .from(customerOrders)
          .where(eq(customerOrders.customerId, customer.id))
          .orderBy(desc(customerOrders.orderedAt))
          .limit(20),
        db
          .select({ quantity: customerCartItems.quantity })
          .from(customerCartItems)
          .where(eq(customerCartItems.customerId, customer.id)),
        db
          .select({ productId: customerSavedProducts.productId })
          .from(customerSavedProducts)
          .where(eq(customerSavedProducts.customerId, customer.id)),
      ]);

      return res.json({
        authenticated: true,
        customer: serializeCustomerProfile(customer),
        orders: recentOrders,
        cartCount: cartRows.reduce((s, r) => s + Number(r.quantity || 0), 0),
        savedProductIds: savedRows.map((r) => r.productId),
      });
    } catch (err) {
      console.error('Customer session lookup error:', err);
      return res.status(500).json({ error: 'Could not verify customer session.' });
    }
  });

  // Sign Out (revokes DB session + clears HttpOnly cookie)
  router.post('/logout', async (req: Request, res: Response) => {
    if (!verifyCookieMutationCsrf(req)) {
      return res.status(403).json({ error: 'Invalid request origin.' });
    }
    try {
      const { customer } = await resolveActiveCustomerFromRequest(req);
      if (customer) {
        const device = parseDeviceInfo(req);
        await db
          .update(customerSessions)
          .set({ revokedAt: new Date() })
          .where(eq(customerSessions.id, customer.sessionId));
        await db.insert(customerLoginHistory).values({
          customerId: customer.id,
          businessId: customer.businessId,
          googleEmail: customer.googleEmail,
          googleSubjectId: customer.googleSubjectId,
          eventType: 'logout',
          deviceType: device.deviceType,
          osName: device.osName,
          browserName: device.browserName,
          ipAddress: req.ip || '',
          userAgent: String(req.headers['user-agent'] || '').slice(0, 220),
        });
      }
    } catch (err) {
      console.error('Customer logout error:', err);
    }
    clearCustomerSessionCookie(req, res);
    return res.json({ loggedOut: true });
  });

  // Privacy & Data Deletion Right (Customer requests account deletion)
  router.delete('/me', async (req: Request, res: Response) => {
    if (!verifyCookieMutationCsrf(req)) {
      return res.status(403).json({ error: 'Invalid request origin.' });
    }
    try {
      const { customer } = await resolveActiveCustomerFromRequest(req);
      if (!customer) {
        return res.status(401).json({ error: 'Customer authentication required.' });
      }

      await db.transaction(async (tx) => {
        // Detach financial order ledger & redact email while retaining statutory tax/UPI records
        await tx
          .update(orders)
          .set({ customerId: null, customerEmail: '' })
          .where(eq(orders.customerId, customer.id));
        await tx
          .update(whatsappNotifications)
          .set({ customerId: null })
          .where(eq(whatsappNotifications.customerId, customer.id));

        await tx.insert(auditLogs).values({
          businessId: customer.businessId,
          actorUid: `customer:${customer.customerCode}`,
          actorEmail: customer.googleEmail,
          action: 'CUSTOMER_SELF_DELETE_ACCOUNT',
          resourceType: 'customer',
          resourceId: String(customer.id),
          details: `Deleted customer profile ${customer.customerCode}`,
          ipAddress: req.ip || '',
        });

        await tx.delete(customers).where(eq(customers.id, customer.id));
      });

      clearCustomerSessionCookie(req, res);
      return res.json({ deleted: true });
    } catch (err) {
      console.error('Customer self-delete error:', err);
      return res.status(500).json({ error: 'Could not delete customer account.' });
    }
  });

  return router;
}
