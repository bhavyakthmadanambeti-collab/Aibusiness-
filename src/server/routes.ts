import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { and, desc, eq, ilike, lte, or, sql } from 'drizzle-orm';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  appSettings,
  auditLogs,
  businesses,
  customers,
  inventoryLogs,
  orderItems,
  orders,
  products,
  subscriptions,
  supportRequests,
  users,
  whatsappNotifications,
} from '../db/schema.ts';
import {
  hashPassword,
  hashToken,
  signSessionToken,
  verifyPassword,
} from '../lib/auth-crypto.ts';
import {
  type AuthRequest,
  createDefaultBusiness,
  requireAuth,
  requireSuperAdmin,
} from '../middleware/auth.ts';
import { seedSampleCatalogForBusiness } from './seed-business.ts';
import {
  ensureStorefrontAndOwnerBootstrap,
  getAllowedBusinessPortalEmail,
} from './upi.ts';

export const PLANS = [
  {
    code: 'FREE',
    name: 'Free Starter',
    audience: 'For new solo shopkeepers',
    monthlyInr: 0,
    annualInr: 0,
    productLimit: 50,
    staffLimit: 1,
    aiMonthlyQueries: 20,
    whatsappTemplates: false,
    features: [
      'Up to 50 SKU items & stock alerts',
      'GST invoice generation & PDF print',
      'Up to 100 customer profiles',
      '20 AI Business Assistant queries / month',
    ],
  },
  {
    code: 'BASIC',
    name: 'Basic',
    audience: 'For single-store retail & boutiques',
    monthlyInr: 299,
    annualInr: 2990,
    productLimit: 500,
    staffLimit: 3,
    aiMonthlyQueries: 150,
    whatsappTemplates: true,
    features: [
      'Up to 500 SKU items with barcode & SKU tracking',
      'Supplier purchase registers & stock history',
      'Customer segmentation (VIP, Repeat, Wholesale)',
      'WhatsApp order & payment template preparation',
    ],
  },
  {
    code: 'PROFESSIONAL',
    name: 'Professional',
    audience: 'For growing jewellery & multi-counter stores',
    monthlyInr: 799,
    annualInr: 7990,
    productLimit: 5000,
    staffLimit: 10,
    aiMonthlyQueries: 1000,
    whatsappTemplates: true,
    features: [
      'Up to 5,000 SKUs & batch stock adjustments',
      'Weekly & monthly sales velocity analytics',
      'Full Gemini AI catalog copywriter & insights',
      'Automated WhatsApp delivery & reminder triggers',
    ],
  },
  {
    code: 'BUSINESS_PRO',
    name: 'Business Pro',
    audience: 'For wholesale distributors & multi-branch brands',
    monthlyInr: 1499,
    annualInr: 14990,
    productLimit: 50000,
    staffLimit: 50,
    aiMonthlyQueries: 10000,
    whatsappTemplates: true,
    features: [
      'Unlimited SKUs & high-volume order ledger',
      'Audit trail exports & role-based staff access',
      'Priority WhatsApp Cloud API broadcast queue',
      'Dedicated onboarding & custom GST workflows',
    ],
  },
] as const;

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please wait a few minutes and try again.' },
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 400,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit reached. Please slow down requests.' },
});

function parseId(raw: string | string[] | undefined): number | null {
  if (typeof raw !== 'string') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function isSafeImageUrl(url: string | undefined): boolean {
  if (!url || url.trim() === '') return true;
  const trimmed = url.trim();
  if (trimmed.startsWith('/src/assets/')) return true;
  if (trimmed.startsWith('https://')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 2_500_000;
  }
  return false;
}

async function logAudit(params: {
  businessId: number | null;
  actorUid: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  details?: string;
  req?: Request;
}) {
  try {
    await db.insert(auditLogs).values({
      businessId: params.businessId,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId || '',
      details: params.details || '',
      ipAddress: params.req?.ip || '',
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function createApiRouter() {
  const router = express.Router();
  router.use(apiLimiter);

  // Health endpoint (non-sensitive)
  router.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'VyapaarOS API' });
  });

  // Public subscription plans
  router.get('/plans', (_req: Request, res: Response) => {
    res.json({ plans: PLANS });
  });

  // Public support/contact submission
  router.post('/support', async (req: Request, res: Response) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(180),
      subject: z.string().trim().min(3).max(200),
      category: z.string().trim().min(2).max(60).optional(),
      message: z.string().trim().min(10).max(3000),
      businessId: z.number().int().positive().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please complete all required fields with valid details.' });
    }
    try {
      const created = await db
        .insert(supportRequests)
        .values({
          businessId: parsed.data.businessId ?? null,
          userEmail: parsed.data.email.toLowerCase(),
          name: parsed.data.name,
          subject: parsed.data.subject,
          category: parsed.data.category || 'Sales & Support',
          message: parsed.data.message,
          status: 'open',
        })
        .returning();
      return res.status(201).json({ request: created[0] });
    } catch (err) {
      console.error('Support request error:', err);
      return res.status(500).json({ error: 'Could not submit your inquiry right now.' });
    }
  });

  // Public registration disabled — Business Portal restricted to authorized account
  router.post('/auth/register', authLimiter, async (_req: Request, res: Response) => {
    return res.status(403).json({
      error: 'Public registration is disabled. Business Portal access is restricted to the authorized business account.',
    });
  });

  // Unused schema placeholder kept out of route handler to prevent open account creation
  router.post('/auth/register-legacy-disabled', async (_req: Request, res: Response) => {
    return res.status(403).json({ error: 'Registration disabled.' });
  });

  // Legacy code bypassed above; keeping block clean:
  const _disabledRegisterGuard = async (req: Request, res: Response) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(180),
      password: z.string().min(8).max(128),
      businessName: z.string().trim().min(2).max(140),
      category: z.string().trim().min(2).max(60).default('Jewellery'),
      city: z.string().trim().min(2).max(80).default('Jaipur'),
      phone: z.string().trim().max(30).optional(),
      loadStarterCatalog: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid registration details. Password must be at least 8 characters.' });
    }

    try {
      const normalizedEmail = parsed.data.email.toLowerCase();
      const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, normalizedEmail)).limit(1);
      if (existing.length > 0) {
        return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      }

      const uid = `local_${crypto.randomUUID()}`;
      const passwordHash = hashPassword(parsed.data.password);
      const adminEmail = (process.env.OWNER_ADMIN_EMAIL || 'madanambetiprasuna@gmail.com').trim().toLowerCase();
      const role = normalizedEmail === adminEmail ? 'super_admin' : 'owner';

      const biz = await createDefaultBusiness(uid, normalizedEmail, parsed.data.fullName);
      await db
        .update(businesses)
        .set({
          name: parsed.data.businessName,
          category: parsed.data.category,
          city: parsed.data.city,
          phone: parsed.data.phone || '',
        })
        .where(eq(businesses.id, biz.id));

      const insertedUsers = await db
        .insert(users)
        .values({
          uid,
          email: normalizedEmail,
          passwordHash,
          fullName: parsed.data.fullName,
          role,
          businessId: biz.id,
        })
        .returning();

      const u = insertedUsers[0];
      if (parsed.data.loadStarterCatalog) {
        await seedSampleCatalogForBusiness(biz.id, u.uid, u.email);
      }

      await logAudit({
        businessId: biz.id,
        actorUid: u.uid,
        actorEmail: u.email,
        action: 'USER_REGISTERED',
        resourceType: 'user',
        resourceId: String(u.id),
        details: `Registered business "${parsed.data.businessName}" (${parsed.data.category})`,
        req,
      });

      const updatedBiz = await db.select().from(businesses).where(eq(businesses.id, biz.id)).limit(1);
      const token = signSessionToken({ uid: u.uid, email: u.email, role: u.role });

      return res.status(201).json({
        token,
        user: {
          id: u.id,
          uid: u.uid,
          email: u.email,
          fullName: u.fullName,
          role: u.role,
          businessId: u.businessId,
        },
        business: updatedBiz[0],
      });
    } catch (err) {
      console.error('Register failed:', err);
      return res.status(500).json({ error: 'Registration failed. Please try again.' });
    }
  };
  void _disabledRegisterGuard;

  // Email + Password Login (Restricted exclusively to authorized Business Portal account)
  router.post('/auth/login', authLimiter, async (req: Request, res: Response) => {
    const schema = z.object({
      email: z.string().trim().email(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a valid email and password.' });
    }

    try {
      await ensureStorefrontAndOwnerBootstrap();
      const normalizedEmail = parsed.data.email.toLowerCase();
      if (normalizedEmail !== getAllowedBusinessPortalEmail()) {
        return res.status(403).json({
          error: 'Access denied. Only the authorized business account can sign in to the Business Portal.',
        });
      }

      const rows = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
      const u = rows[0];
      if (!u || !u.passwordHash) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
      if (!verifyPassword(parsed.data.password, u.passwordHash)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
      if (u.isSuspended) {
        return res.status(403).json({ error: 'This account has been suspended by the administrator.' });
      }

      const bizRows = u.businessId
        ? await db.select().from(businesses).where(eq(businesses.id, u.businessId)).limit(1)
        : [];
      if (bizRows[0]?.isSuspended) {
        return res.status(403).json({ error: 'This business workspace has been suspended.' });
      }

      const token = signSessionToken({ uid: u.uid, email: u.email, role: u.role });
      await logAudit({
        businessId: u.businessId,
        actorUid: u.uid,
        actorEmail: u.email,
        action: 'USER_LOGIN',
        resourceType: 'session',
        req,
      });

      return res.json({
        token,
        user: {
          id: u.id,
          uid: u.uid,
          email: u.email,
          fullName: u.fullName,
          role: u.role,
          businessId: u.businessId,
        },
        business: bizRows[0] || null,
      });
    } catch (err) {
      console.error('Login failed:', err);
      return res.status(500).json({ error: 'Sign-in failed. Please try again.' });
    }
  });

  // Forgot Password Request
  router.post('/auth/forgot-password', authLimiter, async (req: Request, res: Response) => {
    const schema = z.object({
      email: z.string().trim().email(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    try {
      const normalizedEmail = parsed.data.email.toLowerCase();
      if (normalizedEmail !== getAllowedBusinessPortalEmail()) {
        return res.status(403).json({
          error: 'Password reset is restricted to the authorized Business Portal account.',
        });
      }
      const rows = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
      if (rows.length > 0 && rows[0].passwordHash) {
        const rawReset = crypto.randomBytes(24).toString('hex');
        const tokenHash = hashToken(rawReset);
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
        await db
          .update(users)
          .set({ resetTokenHash: tokenHash, resetTokenExpiresAt: expiresAt })
          .where(eq(users.id, rows[0].id));
        await logAudit({
          businessId: rows[0].businessId,
          actorUid: rows[0].uid,
          actorEmail: rows[0].email,
          action: 'PASSWORD_RESET_REQUESTED',
          resourceType: 'user',
          resourceId: String(rows[0].id),
          req,
        });
      }
      // Generic response prevents account enumeration
      return res.json({
        message:
          'If a password-based account matches that email, a reset verification token has been recorded. Configure an SMTP provider to dispatch reset emails automatically.',
      });
    } catch (err) {
      console.error('Forgot password error:', err);
      return res.status(500).json({ error: 'Unable to process password reset request.' });
    }
  });

  // Reset Password using valid token
  router.post('/auth/reset-password', authLimiter, async (req: Request, res: Response) => {
    const schema = z.object({
      email: z.string().trim().email(),
      resetToken: z.string().trim().min(16),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Provide a valid email, reset token, and 8+ character password.' });
    }

    try {
      const normalizedEmail = parsed.data.email.toLowerCase();
      if (normalizedEmail !== getAllowedBusinessPortalEmail()) {
        return res.status(403).json({
          error: 'Password reset is restricted to the authorized Business Portal account.',
        });
      }
      const rows = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
      const u = rows[0];
      if (!u || !u.resetTokenHash || !u.resetTokenExpiresAt) {
        return res.status(400).json({ error: 'Invalid or expired reset token.' });
      }
      if (u.resetTokenExpiresAt.getTime() < Date.now()) {
        return res.status(400).json({ error: 'Reset token has expired.' });
      }
      const submittedHash = hashToken(parsed.data.resetToken);
      if (!crypto.timingSafeEqual(Buffer.from(submittedHash), Buffer.from(u.resetTokenHash))) {
        return res.status(400).json({ error: 'Invalid or expired reset token.' });
      }

      await db
        .update(users)
        .set({
          passwordHash: hashPassword(parsed.data.newPassword),
          resetTokenHash: null,
          resetTokenExpiresAt: null,
        })
        .where(eq(users.id, u.id));

      return res.json({ message: 'Your password has been updated. You can now sign in.' });
    } catch (err) {
      console.error('Reset password error:', err);
      return res.status(500).json({ error: 'Could not reset password.' });
    }
  });

  // Authenticated User & Business Profile
  router.get('/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const authUser = req.authUser!;
      const bizRows = authUser.businessId
        ? await db.select().from(businesses).where(eq(businesses.id, authUser.businessId)).limit(1)
        : [];
      return res.json({
        user: {
          id: authUser.id,
          uid: authUser.uid,
          email: authUser.email,
          fullName: authUser.fullName,
          role: authUser.role,
          businessId: authUser.businessId,
          adminVerified: authUser.adminVerified,
        },
        business: bizRows[0] || null,
      });
    } catch (err) {
      console.error('Fetch /auth/me failed:', err);
      return res.status(500).json({ error: 'Failed to load account profile.' });
    }
  });

  // Update Account & Business Settings
  router.patch('/account/profile', requireAuth, async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100).optional(),
      businessName: z.string().trim().min(2).max(140).optional(),
      category: z.string().trim().min(2).max(60).optional(),
      gstin: z.string().trim().max(25).optional(),
      phone: z.string().trim().max(30).optional(),
      email: z.string().trim().email().max(180).optional(),
      address: z.string().trim().max(300).optional(),
      city: z.string().trim().max(80).optional(),
      state: z.string().trim().max(80).optional(),
      whatsappOptIn: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile update payload.' });
    }

    const authUser = req.authUser!;
    if (!authUser.businessId) {
      return res.status(400).json({ error: 'No business workspace associated with account.' });
    }

    try {
      if (parsed.data.fullName) {
        await db.update(users).set({ fullName: parsed.data.fullName }).where(eq(users.id, authUser.id));
      }

      const bizUpdate: Partial<typeof businesses.$inferInsert> = {};
      if (parsed.data.businessName !== undefined) bizUpdate.name = parsed.data.businessName;
      if (parsed.data.category !== undefined) bizUpdate.category = parsed.data.category;
      if (parsed.data.gstin !== undefined) bizUpdate.gstin = parsed.data.gstin;
      if (parsed.data.phone !== undefined) bizUpdate.phone = parsed.data.phone;
      if (parsed.data.email !== undefined) bizUpdate.email = parsed.data.email;
      if (parsed.data.address !== undefined) bizUpdate.address = parsed.data.address;
      if (parsed.data.city !== undefined) bizUpdate.city = parsed.data.city;
      if (parsed.data.state !== undefined) bizUpdate.state = parsed.data.state;
      if (parsed.data.whatsappOptIn !== undefined) bizUpdate.whatsappOptIn = parsed.data.whatsappOptIn;

      const updatedBiz =
        Object.keys(bizUpdate).length > 0
          ? await db
              .update(businesses)
              .set(bizUpdate)
              .where(eq(businesses.id, authUser.businessId))
              .returning()
          : await db.select().from(businesses).where(eq(businesses.id, authUser.businessId)).limit(1);

      const updatedUser = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);

      await logAudit({
        businessId: authUser.businessId,
        actorUid: authUser.uid,
        actorEmail: authUser.email,
        action: 'UPDATE_BUSINESS_PROFILE',
        resourceType: 'business',
        resourceId: String(authUser.businessId),
        req,
      });

      return res.json({
        user: {
          id: updatedUser[0].id,
          uid: updatedUser[0].uid,
          email: updatedUser[0].email,
          fullName: updatedUser[0].fullName,
          role: updatedUser[0].role,
          businessId: updatedUser[0].businessId,
        },
        business: updatedBiz[0],
      });
    } catch (err) {
      console.error('Profile update failed:', err);
      return res.status(500).json({ error: 'Could not update business settings.' });
    }
  });

  // Load sample Indian retail catalog into empty workspace
  router.post('/workspace/load-sample', requireAuth, async (req: AuthRequest, res: Response) => {
    const authUser = req.authUser!;
    if (!authUser.businessId) {
      return res.status(400).json({ error: 'No business workspace found.' });
    }
    try {
      const result = await seedSampleCatalogForBusiness(authUser.businessId, authUser.uid, authUser.email);
      return res.json(result);
    } catch (err) {
      console.error('Sample catalog load failed:', err);
      return res.status(500).json({ error: 'Could not load starter catalog.' });
    }
  });

  // Dashboard & Analytics (strictly isolated to req.authUser.businessId)
  router.get('/dashboard', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    try {
      const [allProducts, allOrders, allCustomers, allOrderItems] = await Promise.all([
        db.select().from(products).where(and(eq(products.businessId, businessId), eq(products.isActive, true))),
        db
          .select()
          .from(orders)
          .where(eq(orders.businessId, businessId))
          .orderBy(desc(orders.createdAt)),
        db.select().from(customers).where(eq(customers.businessId, businessId)),
        db.select().from(orderItems).where(eq(orderItems.businessId, businessId)),
      ]);

      const activeOrders = allOrders.filter((o) => o.status !== 'cancelled');
      const totalRevenueInr = activeOrders.reduce((sum, o) => sum + Number(o.totalInr || 0), 0);

      const now = Date.now();
      const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
      const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;

      const weeklySalesInr = activeOrders
        .filter((o) => new Date(o.createdAt).getTime() >= sevenDaysAgo)
        .reduce((sum, o) => sum + Number(o.totalInr || 0), 0);

      const monthlySalesInr = activeOrders
        .filter((o) => new Date(o.createdAt).getTime() >= thirtyDaysAgo)
        .reduce((sum, o) => sum + Number(o.totalInr || 0), 0);

      const lowStockProducts = allProducts.filter((p) => p.stockQuantity <= p.lowStockThreshold);

      // Build 6-month revenue trend
      const monthlyTrendMap = new Map<string, { label: string; revenue: number; orders: number }>();
      for (let i = 5; i >= 0; i--) {
        const d = new Date();
        d.setMonth(d.getMonth() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleDateString('en-IN', { month: 'short' });
        monthlyTrendMap.set(key, { label, revenue: 0, orders: 0 });
      }
      for (const ord of activeOrders) {
        const d = new Date(ord.createdAt);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const bucket = monthlyTrendMap.get(key);
        if (bucket) {
          bucket.revenue += Number(ord.totalInr || 0);
          bucket.orders += 1;
        }
      }

      // Build 7-day weekly sales chart
      const weeklyTrendMap = new Map<string, { label: string; revenue: number; orders: number }>();
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now - i * 24 * 60 * 60 * 1000);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString('en-IN', { weekday: 'short' });
        weeklyTrendMap.set(key, { label, revenue: 0, orders: 0 });
      }
      for (const ord of activeOrders) {
        const key = new Date(ord.createdAt).toISOString().slice(0, 10);
        const bucket = weeklyTrendMap.get(key);
        if (bucket) {
          bucket.revenue += Number(ord.totalInr || 0);
          bucket.orders += 1;
        }
      }

      // Aggregate best-selling products
      const cancelledOrderIds = new Set(allOrders.filter((o) => o.status === 'cancelled').map((o) => o.id));
      const productPerf = new Map<
        number,
        { productId: number; name: string; sku: string; unitsSold: number; revenueInr: number }
      >();
      for (const item of allOrderItems) {
        if (cancelledOrderIds.has(item.orderId)) continue;
        const curr = productPerf.get(item.productId) || {
          productId: item.productId,
          name: item.productName,
          sku: item.sku,
          unitsSold: 0,
          revenueInr: 0,
        };
        curr.unitsSold += item.quantity;
        curr.revenueInr += Number(item.lineTotalInr || 0);
        productPerf.set(item.productId, curr);
      }

      const bestSellingProducts = Array.from(productPerf.values())
        .sort((a, b) => b.revenueInr - a.revenueInr)
        .slice(0, 5);

      // Category inventory & valuation breakdown
      const categoryMap = new Map<string, { category: string; count: number; stockValueInr: number }>();
      for (const p of allProducts) {
        const curr = categoryMap.get(p.category) || { category: p.category, count: 0, stockValueInr: 0 };
        curr.count += 1;
        curr.stockValueInr += p.priceInr * p.stockQuantity;
        categoryMap.set(p.category, curr);
      }

      return res.json({
        kpis: {
          totalRevenueInr,
          totalOrders: activeOrders.length,
          totalProducts: allProducts.length,
          lowStockCount: lowStockProducts.length,
          totalCustomers: allCustomers.length,
          monthlySalesInr,
          weeklySalesInr,
          inventoryValuationInr: allProducts.reduce((s, p) => s + p.priceInr * p.stockQuantity, 0),
        },
        lowStockProducts: lowStockProducts.slice(0, 8),
        recentTransactions: allOrders.slice(0, 8),
        bestSellingProducts,
        monthlyRevenueSeries: Array.from(monthlyTrendMap.values()),
        weeklyRevenueSeries: Array.from(weeklyTrendMap.values()),
        categoryBreakdown: Array.from(categoryMap.values()),
      });
    } catch (err) {
      console.error('Dashboard fetch failed:', err);
      return res.status(500).json({ error: 'Unable to load dashboard analytics.' });
    }
  });

  // Products CRUD
  router.get('/products', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const lowStockOnly = req.query.lowStock === 'true';

    try {
      const conditions = [eq(products.businessId, businessId), eq(products.isActive, true)];
      if (category && category !== 'All') {
        conditions.push(eq(products.category, category));
      }
      if (q) {
        conditions.push(or(ilike(products.name, `%${q}%`), ilike(products.sku, `%${q}%`))!);
      }
      if (lowStockOnly) {
        conditions.push(lte(products.stockQuantity, products.lowStockThreshold));
      }

      const list = await db
        .select()
        .from(products)
        .where(and(...conditions))
        .orderBy(desc(products.updatedAt));

      return res.json({ products: list });
    } catch (err) {
      console.error('Fetch products failed:', err);
      return res.status(500).json({ error: 'Could not load products.' });
    }
  });

  router.post('/products', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    const schema = z.object({
      sku: z.string().trim().min(2).max(60),
      name: z.string().trim().min(2).max(160),
      category: z.string().trim().min(2).max(60),
      description: z.string().trim().max(2000).optional(),
      priceInr: z.number().nonnegative(),
      costInr: z.number().nonnegative().optional(),
      stockQuantity: z.number().int().min(0),
      lowStockThreshold: z.number().int().min(0).default(5),
      imageUrl: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !isSafeImageUrl(parsed.data.imageUrl)) {
      return res.status(400).json({ error: 'Invalid product data or unsupported image format.' });
    }

    try {
      const duplicate = await db
        .select({ id: products.id })
        .from(products)
        .where(
          and(
            eq(products.businessId, businessId),
            eq(products.sku, parsed.data.sku),
            eq(products.isActive, true),
          ),
        )
        .limit(1);
      if (duplicate.length > 0) {
        return res.status(409).json({ error: `SKU "${parsed.data.sku}" already exists in your catalog.` });
      }

      const created = await db.transaction(async (tx) => {
        const [prod] = await tx
          .insert(products)
          .values({
            businessId,
            sku: parsed.data.sku,
            name: parsed.data.name,
            category: parsed.data.category,
            description: parsed.data.description || '',
            priceInr: parsed.data.priceInr,
            costInr: parsed.data.costInr ?? 0,
            stockQuantity: parsed.data.stockQuantity,
            lowStockThreshold: parsed.data.lowStockThreshold,
            imageUrl: parsed.data.imageUrl || '',
          })
          .returning();

        if (prod.stockQuantity > 0) {
          await tx.insert(inventoryLogs).values({
            businessId,
            productId: prod.id,
            changeType: 'purchase',
            quantityDelta: prod.stockQuantity,
            previousStock: 0,
            newStock: prod.stockQuantity,
            unitCostInr: prod.costInr,
            supplierName: 'Initial Catalog Entry',
            referenceNote: `Added product ${prod.sku}`,
            createdByUid: req.authUser!.uid,
          });
        }
        return prod;
      });

      await logAudit({
        businessId,
        actorUid: req.authUser!.uid,
        actorEmail: req.authUser!.email,
        action: 'CREATE_PRODUCT',
        resourceType: 'product',
        resourceId: String(created.id),
        details: `${created.sku} — ${created.name}`,
        req,
      });

      return res.status(201).json({ product: created });
    } catch (err) {
      console.error('Create product failed:', err);
      return res.status(500).json({ error: 'Failed to save product.' });
    }
  });

  router.patch('/products/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    const productId = parseId(req.params.id);
    if (!businessId || !productId) return res.status(400).json({ error: 'Invalid product request.' });

    const schema = z.object({
      sku: z.string().trim().min(2).max(60).optional(),
      name: z.string().trim().min(2).max(160).optional(),
      category: z.string().trim().min(2).max(60).optional(),
      description: z.string().trim().max(2000).optional(),
      priceInr: z.number().nonnegative().optional(),
      costInr: z.number().nonnegative().optional(),
      lowStockThreshold: z.number().int().min(0).optional(),
      imageUrl: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !isSafeImageUrl(parsed.data.imageUrl)) {
      return res.status(400).json({ error: 'Invalid product update fields.' });
    }

    try {
      const updated = await db
        .update(products)
        .set({
          ...parsed.data,
          updatedAt: new Date(),
        })
        .where(and(eq(products.id, productId), eq(products.businessId, businessId)))
        .returning();

      if (updated.length === 0) {
        return res.status(404).json({ error: 'Product not found in your business catalog.' });
      }

      await logAudit({
        businessId,
        actorUid: req.authUser!.uid,
        actorEmail: req.authUser!.email,
        action: 'UPDATE_PRODUCT',
        resourceType: 'product',
        resourceId: String(productId),
        req,
      });

      return res.json({ product: updated[0] });
    } catch (err) {
      console.error('Update product failed:', err);
      return res.status(500).json({ error: 'Failed to update product.' });
    }
  });

  router.delete('/products/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    const productId = parseId(req.params.id);
    if (!businessId || !productId) return res.status(400).json({ error: 'Invalid product ID.' });

    try {
      const updated = await db
        .update(products)
        .set({ isActive: false, updatedAt: new Date() })
        .where(and(eq(products.id, productId), eq(products.businessId, businessId)))
        .returning();

      if (updated.length === 0) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      await logAudit({
        businessId,
        actorUid: req.authUser!.uid,
        actorEmail: req.authUser!.email,
        action: 'ARCHIVE_PRODUCT',
        resourceType: 'product',
        resourceId: String(productId),
        req,
      });

      return res.json({ deleted: true, id: productId });
    } catch (err) {
      console.error('Delete product failed:', err);
      return res.status(500).json({ error: 'Could not delete product.' });
    }
  });

  // Inventory Management
  router.get('/inventory/logs', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    try {
      const logs = await db
        .select({
          id: inventoryLogs.id,
          productId: inventoryLogs.productId,
          productName: products.name,
          sku: products.sku,
          changeType: inventoryLogs.changeType,
          quantityDelta: inventoryLogs.quantityDelta,
          previousStock: inventoryLogs.previousStock,
          newStock: inventoryLogs.newStock,
          unitCostInr: inventoryLogs.unitCostInr,
          supplierName: inventoryLogs.supplierName,
          referenceNote: inventoryLogs.referenceNote,
          createdByUid: inventoryLogs.createdByUid,
          createdAt: inventoryLogs.createdAt,
        })
        .from(inventoryLogs)
        .innerJoin(products, eq(inventoryLogs.productId, products.id))
        .where(eq(inventoryLogs.businessId, businessId))
        .orderBy(desc(inventoryLogs.createdAt))
        .limit(100);

      return res.json({ logs });
    } catch (err) {
      console.error('Fetch inventory logs failed:', err);
      return res.status(500).json({ error: 'Could not load stock history.' });
    }
  });

  router.post('/inventory/adjust', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    const schema = z.object({
      productId: z.number().int().positive(),
      changeType: z.enum(['purchase', 'adjustment', 'return']),
      quantityDelta: z.number().int().refine((n) => n !== 0, 'Quantity change cannot be zero'),
      unitCostInr: z.number().nonnegative().optional(),
      supplierName: z.string().trim().max(120).optional(),
      referenceNote: z.string().trim().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid stock adjustment request.' });
    }

    try {
      const result = await db.transaction(async (tx) => {
        const [prod] = await tx
          .select()
          .from(products)
          .where(and(eq(products.id, parsed.data.productId), eq(products.businessId, businessId)))
          .limit(1);

        if (!prod) {
          throw new Error('NOT_FOUND');
        }
        const nextStock = prod.stockQuantity + parsed.data.quantityDelta;
        if (nextStock < 0) {
          throw new Error('NEGATIVE_STOCK');
        }

        const [updatedProd] = await tx
          .update(products)
          .set({ stockQuantity: nextStock, updatedAt: new Date() })
          .where(eq(products.id, prod.id))
          .returning();

        const [log] = await tx
          .insert(inventoryLogs)
          .values({
            businessId,
            productId: prod.id,
            changeType: parsed.data.changeType,
            quantityDelta: parsed.data.quantityDelta,
            previousStock: prod.stockQuantity,
            newStock: nextStock,
            unitCostInr: parsed.data.unitCostInr ?? prod.costInr,
            supplierName: parsed.data.supplierName || '',
            referenceNote: parsed.data.referenceNote || '',
            createdByUid: req.authUser!.uid,
          })
          .returning();

        return { product: updatedProd, log };
      });

      await logAudit({
        businessId,
        actorUid: req.authUser!.uid,
        actorEmail: req.authUser!.email,
        action: 'INVENTORY_ADJUSTMENT',
        resourceType: 'product',
        resourceId: String(parsed.data.productId),
        details: `${parsed.data.changeType} (${parsed.data.quantityDelta > 0 ? '+' : ''}${parsed.data.quantityDelta})`,
        req,
      });

      return res.status(201).json(result);
    } catch (err: any) {
      if (err?.message === 'NOT_FOUND') {
        return res.status(404).json({ error: 'Product not found in workspace.' });
      }
      if (err?.message === 'NEGATIVE_STOCK') {
        return res.status(400).json({ error: 'Adjustment would reduce available stock below zero.' });
      }
      console.error('Inventory adjust failed:', err);
      return res.status(500).json({ error: 'Could not adjust stock.' });
    }
  });

  // Customers CRUD & Profile
  router.get('/customers', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const segment = typeof req.query.segment === 'string' ? req.query.segment.trim() : '';

    try {
      const conditions = [eq(customers.businessId, businessId)];
      if (segment && segment !== 'All') {
        conditions.push(eq(customers.segment, segment));
      }
      if (q) {
        conditions.push(or(ilike(customers.name, `%${q}%`), ilike(customers.phone, `%${q}%`), ilike(customers.city, `%${q}%`))!);
      }

      const list = await db
        .select()
        .from(customers)
        .where(and(...conditions))
        .orderBy(desc(customers.totalSpentInr));

      return res.json({ customers: list });
    } catch (err) {
      console.error('Fetch customers failed:', err);
      return res.status(500).json({ error: 'Could not load customers.' });
    }
  });

  router.get('/customers/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    const customerId = parseId(req.params.id);
    if (!businessId || !customerId) return res.status(400).json({ error: 'Invalid customer request.' });

    try {
      const [cust] = await db
        .select()
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.businessId, businessId)))
        .limit(1);
      if (!cust) return res.status(404).json({ error: 'Customer not found.' });

      const history = await db
        .select()
        .from(orders)
        .where(and(eq(orders.customerId, customerId), eq(orders.businessId, businessId)))
        .orderBy(desc(orders.createdAt));

      return res.json({ customer: cust, orders: history });
    } catch (err) {
      console.error('Fetch customer profile failed:', err);
      return res.status(500).json({ error: 'Could not load customer profile.' });
    }
  });

  router.post('/customers', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      phone: z.string().trim().min(6).max(30),
      email: z.string().trim().email().optional().or(z.literal('')),
      city: z.string().trim().max(80).optional(),
      segment: z.enum(['VIP', 'Repeat', 'Regular', 'Wholesale']).default('Regular'),
      whatsappOptIn: z.boolean().default(false),
      notes: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid customer details.' });
    }

    try {
      const [created] = await db
        .insert(customers)
        .values({
          businessId,
          name: parsed.data.name,
          phone: parsed.data.phone,
          email: parsed.data.email || '',
          city: parsed.data.city || '',
          segment: parsed.data.segment,
          whatsappOptIn: parsed.data.whatsappOptIn,
          notes: parsed.data.notes || '',
        })
        .returning();

      return res.status(201).json({ customer: created });
    } catch (err) {
      console.error('Create customer failed:', err);
      return res.status(500).json({ error: 'Could not register customer.' });
    }
  });

  router.patch('/customers/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    const customerId = parseId(req.params.id);
    if (!businessId || !customerId) return res.status(400).json({ error: 'Invalid customer update.' });

    const schema = z.object({
      name: z.string().trim().min(2).max(120).optional(),
      phone: z.string().trim().min(6).max(30).optional(),
      email: z.string().trim().email().optional().or(z.literal('')),
      city: z.string().trim().max(80).optional(),
      segment: z.enum(['VIP', 'Repeat', 'Regular', 'Wholesale']).optional(),
      whatsappOptIn: z.boolean().optional(),
      notes: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid customer update payload.' });

    try {
      const updated = await db
        .update(customers)
        .set(parsed.data)
        .where(and(eq(customers.id, customerId), eq(customers.businessId, businessId)))
        .returning();
      if (updated.length === 0) return res.status(404).json({ error: 'Customer not found.' });
      return res.json({ customer: updated[0] });
    } catch (err) {
      console.error('Update customer failed:', err);
      return res.status(500).json({ error: 'Could not update customer.' });
    }
  });

  // Orders & GST Billing
  router.get('/orders', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    try {
      const conditions = [eq(orders.businessId, businessId)];
      if (statusFilter && statusFilter !== 'all') {
        conditions.push(eq(orders.status, statusFilter));
      }
      if (q) {
        conditions.push(
          or(ilike(orders.orderNumber, `%${q}%`), ilike(orders.customerName, `%${q}%`), ilike(orders.customerPhone, `%${q}%`))!,
        );
      }

      const orderList = await db
        .select()
        .from(orders)
        .where(and(...conditions))
        .orderBy(desc(orders.createdAt));

      const allItems = await db.select().from(orderItems).where(eq(orderItems.businessId, businessId));
      const itemsByOrder = new Map<number, typeof allItems>();
      for (const it of allItems) {
        const arr = itemsByOrder.get(it.orderId) || [];
        arr.push(it);
        itemsByOrder.set(it.orderId, arr);
      }

      const enriched = orderList.map((o) => ({
        ...o,
        items: itemsByOrder.get(o.id) || [],
      }));

      return res.json({ orders: enriched });
    } catch (err) {
      console.error('Fetch orders failed:', err);
      return res.status(500).json({ error: 'Could not load orders.' });
    }
  });

  router.post('/orders', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    const schema = z.object({
      customerId: z.number().int().positive().optional(),
      customerName: z.string().trim().min(2).max(120),
      customerPhone: z.string().trim().min(6).max(30),
      paymentMethod: z.enum(['UPI', 'Cash', 'Card', 'Bank Transfer']).default('UPI'),
      paymentStatus: z.enum(['paid', 'unpaid']).default('paid'),
      gstRatePercent: z.number().min(0).max(28).default(3),
      deliveryPartner: z.string().trim().max(80).optional(),
      trackingCode: z.string().trim().max(80).optional(),
      notes: z.string().trim().max(400).optional(),
      items: z
        .array(
          z.object({
            productId: z.number().int().positive(),
            quantity: z.number().int().positive().max(10000),
          }),
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide valid customer details and at least one line item.' });
    }

    try {
      const created = await db.transaction(async (tx) => {
        let subtotal = 0;
        const resolvedItems: Array<{
          productId: number;
          productName: string;
          sku: string;
          quantity: number;
          unitPriceInr: number;
          lineTotalInr: number;
          previousStock: number;
        }> = [];

        for (const item of parsed.data.items) {
          const [prod] = await tx
            .select()
            .from(products)
            .where(and(eq(products.id, item.productId), eq(products.businessId, businessId), eq(products.isActive, true)))
            .limit(1);

          if (!prod) {
            throw new Error(`PRODUCT_NOT_FOUND:${item.productId}`);
          }
          if (prod.stockQuantity < item.quantity) {
            throw new Error(`INSUFFICIENT_STOCK:${prod.name}`);
          }

          const lineTotal = prod.priceInr * item.quantity;
          subtotal += lineTotal;
          resolvedItems.push({
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            quantity: item.quantity,
            unitPriceInr: prod.priceInr,
            lineTotalInr: lineTotal,
            previousStock: prod.stockQuantity,
          });
        }

        const gstAmount = Math.round((subtotal * parsed.data.gstRatePercent) / 100);
        const totalInr = subtotal + gstAmount;
        const orderNumber = `VYP-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

        let customerId = parsed.data.customerId ?? null;
        if (customerId) {
          const [cust] = await tx
            .select()
            .from(customers)
            .where(and(eq(customers.id, customerId), eq(customers.businessId, businessId)))
            .limit(1);
          if (!cust) {
            customerId = null;
          } else {
            const newTotal = cust.totalSpentInr + totalInr;
            const newCount = cust.ordersCount + 1;
            const nextSegment =
              cust.segment === 'Wholesale'
                ? 'Wholesale'
                : newTotal >= 50000
                  ? 'VIP'
                  : newCount >= 2
                    ? 'Repeat'
                    : cust.segment;
            await tx
              .update(customers)
              .set({
                totalSpentInr: newTotal,
                ordersCount: newCount,
                segment: nextSegment,
              })
              .where(eq(customers.id, cust.id));
          }
        }

        const [ord] = await tx
          .insert(orders)
          .values({
            businessId,
            orderNumber,
            customerId,
            customerName: parsed.data.customerName,
            customerPhone: parsed.data.customerPhone,
            status: 'confirmed',
            paymentStatus: parsed.data.paymentStatus,
            paymentMethod: parsed.data.paymentMethod,
            subtotalInr: subtotal,
            gstAmountInr: gstAmount,
            totalInr,
            deliveryPartner: parsed.data.deliveryPartner || 'Store Counter',
            trackingCode: parsed.data.trackingCode || '',
            notes: parsed.data.notes || '',
          })
          .returning();

        for (const ri of resolvedItems) {
          await tx.insert(orderItems).values({
            orderId: ord.id,
            businessId,
            productId: ri.productId,
            productName: ri.productName,
            sku: ri.sku,
            quantity: ri.quantity,
            unitPriceInr: ri.unitPriceInr,
            lineTotalInr: ri.lineTotalInr,
          });

          const newStock = ri.previousStock - ri.quantity;
          await tx
            .update(products)
            .set({ stockQuantity: newStock, updatedAt: new Date() })
            .where(eq(products.id, ri.productId));

          await tx.insert(inventoryLogs).values({
            businessId,
            productId: ri.productId,
            changeType: 'sale',
            quantityDelta: -ri.quantity,
            previousStock: ri.previousStock,
            newStock,
            referenceNote: `Order ${orderNumber}`,
            createdByUid: req.authUser!.uid,
          });
        }

        return { ...ord, items: resolvedItems };
      });

      await logAudit({
        businessId,
        actorUid: req.authUser!.uid,
        actorEmail: req.authUser!.email,
        action: 'CREATE_ORDER',
        resourceType: 'order',
        resourceId: String(created.id),
        details: `${created.orderNumber} — ₹${created.totalInr}`,
        req,
      });

      return res.status(201).json({ order: created });
    } catch (err: any) {
      if (typeof err?.message === 'string' && err.message.startsWith('INSUFFICIENT_STOCK:')) {
        const name = err.message.split(':')[1];
        return res.status(400).json({ error: `Insufficient stock available for "${name}".` });
      }
      if (typeof err?.message === 'string' && err.message.startsWith('PRODUCT_NOT_FOUND:')) {
        return res.status(404).json({ error: 'Selected product was not found in your catalog.' });
      }
      console.error('Create order failed:', err);
      return res.status(500).json({ error: 'Failed to create order.' });
    }
  });

  router.patch('/orders/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    const orderId = parseId(req.params.id);
    if (!businessId || !orderId) return res.status(400).json({ error: 'Invalid order update.' });

    const schema = z.object({
      status: z.enum(['pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled']).optional(),
      paymentStatus: z.enum(['unpaid', 'paid', 'refunded']).optional(),
      trackingCode: z.string().trim().max(80).optional(),
      deliveryPartner: z.string().trim().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid order status update.' });

    try {
      const updated = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(orders)
          .where(and(eq(orders.id, orderId), eq(orders.businessId, businessId)))
          .limit(1);
        if (!existing) throw new Error('NOT_FOUND');

        const isCancelling = parsed.data.status === 'cancelled' && existing.status !== 'cancelled';
        if (isCancelling) {
          const items = await tx
            .select()
            .from(orderItems)
            .where(and(eq(orderItems.orderId, existing.id), eq(orderItems.businessId, businessId)));
          for (const it of items) {
            const [prod] = await tx.select().from(products).where(eq(products.id, it.productId)).limit(1);
            if (prod) {
              const restored = prod.stockQuantity + it.quantity;
              await tx
                .update(products)
                .set({ stockQuantity: restored, updatedAt: new Date() })
                .where(eq(products.id, prod.id));
              await tx.insert(inventoryLogs).values({
                businessId,
                productId: prod.id,
                changeType: 'return',
                quantityDelta: it.quantity,
                previousStock: prod.stockQuantity,
                newStock: restored,
                referenceNote: `Cancelled Order ${existing.orderNumber}`,
                createdByUid: req.authUser!.uid,
              });
            }
          }
        }

        const [row] = await tx
          .update(orders)
          .set({
            ...parsed.data,
            paymentStatus: isCancelling && existing.paymentStatus === 'paid' ? 'refunded' : parsed.data.paymentStatus ?? existing.paymentStatus,
            updatedAt: new Date(),
          })
          .where(eq(orders.id, existing.id))
          .returning();

        return row;
      });

      await logAudit({
        businessId,
        actorUid: req.authUser!.uid,
        actorEmail: req.authUser!.email,
        action: 'UPDATE_ORDER',
        resourceType: 'order',
        resourceId: String(orderId),
        details: `Status: ${updated.status}`,
        req,
      });

      return res.json({ order: updated });
    } catch (err: any) {
      if (err?.message === 'NOT_FOUND') return res.status(404).json({ error: 'Order not found.' });
      console.error('Update order failed:', err);
      return res.status(500).json({ error: 'Failed to update order.' });
    }
  });

  // Official WhatsApp Business Cloud API Integration & Consent Enforcement
  router.get('/whatsapp/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    try {
      const notifications = await db
        .select()
        .from(whatsappNotifications)
        .where(eq(whatsappNotifications.businessId, businessId))
        .orderBy(desc(whatsappNotifications.createdAt))
        .limit(50);

      const configured = Boolean(
        process.env.WHATSAPP_BUSINESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID,
      );

      return res.json({ notifications, configured });
    } catch (err) {
      console.error('Fetch WhatsApp logs failed:', err);
      return res.status(500).json({ error: 'Could not fetch WhatsApp notifications.' });
    }
  });

  router.post('/whatsapp/send', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    const schema = z.object({
      customerId: z.number().int().positive(),
      orderId: z.number().int().positive().optional(),
      templateType: z.enum(['order_confirmation', 'payment_reminder', 'delivery_update', 'promotional']),
      messageBody: z.string().trim().min(5).max(1000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid WhatsApp message payload.' });

    try {
      const [cust] = await db
        .select()
        .from(customers)
        .where(and(eq(customers.id, parsed.data.customerId), eq(customers.businessId, businessId)))
        .limit(1);

      if (!cust) return res.status(404).json({ error: 'Customer not found.' });
      if (!cust.whatsappOptIn) {
        return res.status(403).json({
          error:
            'Consent required: This customer has not opted in to WhatsApp Business notifications. Enable opt-in consent on their profile first.',
        });
      }

      const token = process.env.WHATSAPP_BUSINESS_TOKEN;
      const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
      let status: 'prepared' | 'dispatched' | 'failed' = 'prepared';
      let externalMessageId = '';
      let notice =
        'Message recorded with verified customer opt-in. Live WhatsApp delivery requires setting WHATSAPP_BUSINESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in Secrets.';

      if (token && phoneNumberId) {
        const cleanPhone = cust.phone.replace(/[^\d]/g, '');
        const waResp = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: cleanPhone,
            type: 'text',
            text: { body: parsed.data.messageBody },
          }),
        });
        if (waResp.ok) {
          const waData = (await waResp.json()) as { messages?: Array<{ id?: string }> };
          status = 'dispatched';
          externalMessageId = waData.messages?.[0]?.id || '';
          notice = 'Dispatched via official Meta WhatsApp Business Cloud API.';
        } else {
          const errText = await waResp.text();
          console.error('WhatsApp Graph API error:', errText);
          status = 'failed';
          notice = 'WhatsApp Business API returned an error. Verify token and approved template settings.';
        }
      }

      const [saved] = await db
        .insert(whatsappNotifications)
        .values({
          businessId,
          customerId: cust.id,
          orderId: parsed.data.orderId ?? null,
          recipientPhone: cust.phone,
          templateType: parsed.data.templateType,
          messageBody: parsed.data.messageBody,
          consentVerified: true,
          status,
          externalMessageId,
        })
        .returning();

      return res.status(201).json({ notification: saved, notice, liveConfigured: Boolean(token && phoneNumberId) });
    } catch (err) {
      console.error('WhatsApp send failed:', err);
      return res.status(500).json({ error: 'Could not process WhatsApp notification.' });
    }
  });

  // AI Business Assistant (@google/genai server-side)
  router.post('/ai/chat', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    const schema = z.object({
      message: z.string().trim().min(2).max(2000),
      history: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']),
            text: z.string().max(4000),
          }),
        )
        .max(12)
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please enter a valid business question.' });

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Gemini AI key is not configured. Please check GEMINI_API_KEY in Settings > Secrets.',
      });
    }

    try {
      const [bizRows, prodRows, orderRows, custRows] = await Promise.all([
        db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1),
        db.select().from(products).where(and(eq(products.businessId, businessId), eq(products.isActive, true))),
        db.select().from(orders).where(eq(orders.businessId, businessId)).orderBy(desc(orders.createdAt)).limit(25),
        db.select().from(customers).where(eq(customers.businessId, businessId)).limit(25),
      ]);

      const biz = bizRows[0];
      const activeOrders = orderRows.filter((o) => o.status !== 'cancelled');
      const totalRevenue = activeOrders.reduce((s, o) => s + o.totalInr, 0);
      const lowStock = prodRows.filter((p) => p.stockQuantity <= p.lowStockThreshold);

      const contextSummary = {
        businessName: biz?.name,
        category: biz?.category,
        city: biz?.city,
        subscriptionPlan: biz?.subscriptionPlan,
        totalProducts: prodRows.length,
        recentOrdersCount: activeOrders.length,
        recentRevenueInr: totalRevenue,
        lowStockItems: lowStock.map((p) => ({
          sku: p.sku,
          name: p.name,
          stock: p.stockQuantity,
          threshold: p.lowStockThreshold,
          priceInr: p.priceInr,
        })),
        topCatalogItems: prodRows.slice(0, 12).map((p) => ({
          sku: p.sku,
          name: p.name,
          category: p.category,
          priceInr: p.priceInr,
          stock: p.stockQuantity,
        })),
        customerSegments: custRows.map((c) => ({
          name: c.name,
          segment: c.segment,
          totalSpentInr: c.totalSpentInr,
          ordersCount: c.ordersCount,
        })),
      };

      const historyText = (parsed.data.history || [])
        .map((m) => `${m.role === 'user' ? 'Owner' : 'VyapaarOS AI'}: ${m.text}`)
        .join('\n');

      const prompt = [
        historyText ? `Previous conversation:\n${historyText}\n` : '',
        `Current Live Business Snapshot (INR):\n${JSON.stringify(contextSummary)}`,
        `\nOwner Question: ${parsed.data.message}`,
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are VyapaarOS Business Advisor, a crisp, practical Indian commerce and retail strategy advisor. Always format currency in INR (₹) using Indian numbering where helpful, reference actual SKUs, stock numbers, and customer segments from the provided live snapshot, and give actionable recommendations on inventory, pricing, festive promotions, and cashflow. Keep responses structured and concise.',
        },
      });

      const reply = response.text?.trim();
      if (!reply) {
        return res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
      }

      return res.json({ reply });
    } catch (err: any) {
      console.error('Gemini AI chat failed:', err);
      return res.status(502).json({
        error: err?.message || 'AI Business Assistant could not reach Gemini right now.',
      });
    }
  });

  router.post('/ai/generate-copy', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    const schema = z.object({
      mode: z.enum(['product_description', 'marketing_whatsapp', 'marketing_instagram', 'business_summary']),
      productName: z.string().trim().max(160).optional(),
      category: z.string().trim().max(80).optional(),
      priceInr: z.number().nonnegative().optional(),
      tone: z.string().trim().max(60).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid copy generation parameters.' });

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Gemini AI key is not configured. Please check GEMINI_API_KEY in Settings > Secrets.',
      });
    }

    try {
      const [biz] = await db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1);
      const promptMap: Record<string, string> = {
        product_description: `Write a crisp, high-converting 2-paragraph e-commerce & showroom product description for "${parsed.data.productName || 'Handcrafted Product'}" in category "${parsed.data.category || biz?.category || 'Retail'}" priced at ₹${parsed.data.priceInr ?? 0}. Store: ${biz?.name}. Tone: ${parsed.data.tone || 'warm luxury Indian retail'}.`,
        marketing_whatsapp: `Write a short, compliant WhatsApp Business broadcast message (under 90 words, no spammy all-caps) for "${biz?.name}" promoting "${parsed.data.productName || 'New Festive Collection'}" (${parsed.data.category || biz?.category}). Include an opt-out line like "Reply STOP to opt out".`,
        marketing_instagram: `Write an engaging Instagram & catalogue caption with 5 relevant Indian retail hashtags for "${parsed.data.productName || 'Featured Piece'}" by "${biz?.name}" in ${biz?.city || 'India'}.`,
        business_summary: `Provide a 4-bullet executive operational checklist for "${biz?.name}" (${biz?.category}) covering stock rotation, festival demand prep, repeat VIP retention, and UPI/GST reconciliation.`,
      };

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptMap[parsed.data.mode],
      });

      return res.json({ content: response.text?.trim() || '' });
    } catch (err: any) {
      console.error('AI copy generation failed:', err);
      return res.status(502).json({ error: err?.message || 'AI copy generation failed.' });
    }
  });

  // Subscriptions & Plan Management
  router.get('/subscriptions', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    try {
      const [bizRows, history] = await Promise.all([
        db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1),
        db
          .select()
          .from(subscriptions)
          .where(eq(subscriptions.businessId, businessId))
          .orderBy(desc(subscriptions.startedAt)),
      ]);

      const paymentGatewayConfigured = Boolean(
        process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET,
      );

      return res.json({
        currentPlan: bizRows[0]?.subscriptionPlan || 'FREE',
        status: bizRows[0]?.subscriptionStatus || 'active',
        history,
        plans: PLANS,
        paymentGatewayConfigured,
      });
    } catch (err) {
      console.error('Subscriptions fetch failed:', err);
      return res.status(500).json({ error: 'Could not load subscription details.' });
    }
  });

  router.post('/subscriptions/change', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });

    const schema = z.object({
      planCode: z.enum(['FREE', 'BASIC', 'PROFESSIONAL', 'BUSINESS_PRO']),
      billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
      razorpayOrderId: z.string().optional(),
      razorpayPaymentId: z.string().optional(),
      razorpaySignature: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid subscription plan selection.' });

    const plan = PLANS.find((p) => p.code === parsed.data.planCode)!;
    const amountInr = parsed.data.billingCycle === 'annual' ? plan.annualInr : plan.monthlyInr;

    try {
      if (plan.code === 'FREE') {
        await db
          .update(businesses)
          .set({ subscriptionPlan: 'FREE', subscriptionStatus: 'active' })
          .where(eq(businesses.id, businessId));
        const [sub] = await db
          .insert(subscriptions)
          .values({
            businessId,
            planCode: 'FREE',
            amountInr: 0,
            billingCycle: parsed.data.billingCycle,
            status: 'downgraded',
            provider: 'free_tier',
          })
          .returning();
        await logAudit({
          businessId,
          actorUid: req.authUser!.uid,
          actorEmail: req.authUser!.email,
          action: 'CHANGE_SUBSCRIPTION',
          resourceType: 'subscription',
          resourceId: String(sub.id),
          details: 'Switched to FREE plan',
          req,
        });
        return res.json({ activated: true, planCode: 'FREE', subscription: sub });
      }

      const keyId = process.env.RAZORPAY_KEY_ID;
      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      if (!keyId || !keySecret) {
        return res.status(402).json({
          requiresPaymentProvider: true,
          error:
            `Paid upgrade to ${plan.name} (₹${amountInr}) requires configuring RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server so transactions can be verified cryptographically before activation.`,
        });
      }

      // If Razorpay signature is submitted, verify it server-side with HMAC-SHA256
      if (parsed.data.razorpayOrderId && parsed.data.razorpayPaymentId && parsed.data.razorpaySignature) {
        const expectedSig = crypto
          .createHmac('sha256', keySecret)
          .update(`${parsed.data.razorpayOrderId}|${parsed.data.razorpayPaymentId}`)
          .digest('hex');

        if (!crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(parsed.data.razorpaySignature))) {
          return res.status(400).json({ error: 'Payment signature verification failed.' });
        }

        const renewsAt = new Date(
          Date.now() + (parsed.data.billingCycle === 'annual' ? 365 : 30) * 24 * 60 * 60 * 1000,
        );
        await db
          .update(businesses)
          .set({ subscriptionPlan: plan.code, subscriptionStatus: 'active' })
          .where(eq(businesses.id, businessId));
        const [sub] = await db
          .insert(subscriptions)
          .values({
            businessId,
            planCode: plan.code,
            amountInr,
            billingCycle: parsed.data.billingCycle,
            status: 'active',
            provider: 'razorpay_verified',
            paymentReference: parsed.data.razorpayPaymentId,
            renewsAt,
          })
          .returning();
        await logAudit({
          businessId,
          actorUid: req.authUser!.uid,
          actorEmail: req.authUser!.email,
          action: 'UPGRADE_SUBSCRIPTION',
          resourceType: 'subscription',
          resourceId: String(sub.id),
          details: `Verified upgrade to ${plan.code} (₹${amountInr})`,
          req,
        });
        return res.json({ activated: true, planCode: plan.code, subscription: sub });
      }

      // Otherwise create a verified Razorpay Order server-side
      const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountInr * 100,
          currency: 'INR',
          receipt: `vyp_${businessId}_${Date.now()}`,
        }),
      });
      if (!rzpRes.ok) {
        return res.status(502).json({ error: 'Could not initialize Razorpay checkout order.' });
      }
      const orderData = await rzpRes.json();
      return res.json({
        checkoutRequired: true,
        keyId,
        razorpayOrder: orderData,
        planCode: plan.code,
        amountInr,
      });
    } catch (err) {
      console.error('Subscription change failed:', err);
      return res.status(500).json({ error: 'Subscription update failed.' });
    }
  });

  // Audit logs for the current business
  router.get('/audit-logs', requireAuth, async (req: AuthRequest, res: Response) => {
    const businessId = req.authUser!.businessId;
    if (!businessId) return res.status(400).json({ error: 'Business workspace missing.' });
    try {
      const logs = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.businessId, businessId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(50);
      return res.json({ logs });
    } catch (err) {
      console.error('Audit logs fetch failed:', err);
      return res.status(500).json({ error: 'Could not load audit trail.' });
    }
  });

  // =========================================================================
  // OWNER ADMINISTRATION PORTAL (Separate Super-Admin Authorization)
  // =========================================================================
  router.get('/admin/status', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const envPasscodeSet = Boolean(process.env.OWNER_ADMIN_PASSCODE && process.env.OWNER_ADMIN_PASSCODE.length > 0);
      const claimed = await db
        .select()
        .from(appSettings)
        .where(eq(appSettings.settingKey, 'owner_admin_passcode_hash'))
        .limit(1);

      const adminEmail = (process.env.OWNER_ADMIN_EMAIL || 'madanambetiprasuna@gmail.com').trim().toLowerCase();
      const isAuthorized =
        req.authUser!.role === 'super_admin' ||
        req.authUser!.adminVerified ||
        req.authUser!.email.toLowerCase() === adminEmail;

      return res.json({
        envPasscodeSet,
        passcodeClaimed: claimed.length > 0,
        isAuthorized,
      });
    } catch (err) {
      console.error('Admin status error:', err);
      return res.status(500).json({ error: 'Could not verify admin status.' });
    }
  });

  router.post('/admin/claim-or-verify', requireAuth, authLimiter, async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      passcode: z.string().trim().min(6).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Passcode must be at least 6 characters.' });
    }

    try {
      const envPasscode = process.env.OWNER_ADMIN_PASSCODE;
      if (envPasscode && envPasscode.length > 0) {
        const a = Buffer.from(parsed.data.passcode);
        const b = Buffer.from(envPasscode);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          return res.status(403).json({ error: 'Invalid Owner Admin passcode.' });
        }
      } else {
        const existing = await db
          .select()
          .from(appSettings)
          .where(eq(appSettings.settingKey, 'owner_admin_passcode_hash'))
          .limit(1);

        if (existing.length === 0) {
          const newHash = hashPassword(parsed.data.passcode);
          await db
            .insert(appSettings)
            .values({
              settingKey: 'owner_admin_passcode_hash',
              settingValue: newHash,
            })
            .onConflictDoNothing();
        } else if (!verifyPassword(parsed.data.passcode, existing[0].settingValue)) {
          return res.status(403).json({ error: 'Invalid Owner Admin passcode.' });
        }
      }

      await db.update(users).set({ role: 'super_admin' }).where(eq(users.id, req.authUser!.id));
      const adminToken = signSessionToken({
        uid: req.authUser!.uid,
        email: req.authUser!.email,
        role: 'super_admin',
        adminVerified: true,
      });

      await logAudit({
        businessId: req.authUser!.businessId,
        actorUid: req.authUser!.uid,
        actorEmail: req.authUser!.email,
        action: 'SUPER_ADMIN_AUTHORIZED',
        resourceType: 'admin_portal',
        req,
      });

      return res.json({ authorized: true, token: adminToken });
    } catch (err) {
      console.error('Admin verify failed:', err);
      return res.status(500).json({ error: 'Owner Admin verification failed.' });
    }
  });

  router.get('/admin/overview', requireAuth, requireSuperAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const [allBusinesses, allUsers, allOrders, allSupport, recentAudit] = await Promise.all([
        db.select().from(businesses).orderBy(desc(businesses.createdAt)),
        db
          .select({
            id: users.id,
            uid: users.uid,
            email: users.email,
            fullName: users.fullName,
            role: users.role,
            businessId: users.businessId,
            isSuspended: users.isSuspended,
            createdAt: users.createdAt,
          })
          .from(users)
          .orderBy(desc(users.createdAt)),
        db.select({ totalInr: orders.totalInr, status: orders.status }).from(orders),
        db.select().from(supportRequests).orderBy(desc(supportRequests.createdAt)).limit(50),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(60),
      ]);

      const planPrices: Record<string, number> = {
        FREE: 0,
        BASIC: 299,
        PROFESSIONAL: 799,
        BUSINESS_PRO: 1499,
      };
      const estimatedMrrInr = allBusinesses
        .filter((b) => !b.isSuspended)
        .reduce((sum, b) => sum + (planPrices[b.subscriptionPlan] || 0), 0);

      const platformGmvInr = allOrders
        .filter((o) => o.status !== 'cancelled')
        .reduce((sum, o) => sum + Number(o.totalInr || 0), 0);

      const planDistribution = ['FREE', 'BASIC', 'PROFESSIONAL', 'BUSINESS_PRO'].map((code) => ({
        planCode: code,
        count: allBusinesses.filter((b) => b.subscriptionPlan === code).length,
      }));

      return res.json({
        metrics: {
          totalBusinesses: allBusinesses.length,
          activeBusinesses: allBusinesses.filter((b) => !b.isSuspended).length,
          totalUsers: allUsers.length,
          estimatedMrrInr,
          platformGmvInr,
          openSupportTickets: allSupport.filter((s) => s.status !== 'resolved').length,
        },
        planDistribution,
        businesses: allBusinesses,
        users: allUsers,
        supportRequests: allSupport,
        auditLogs: recentAudit,
        plans: PLANS,
      });
    } catch (err) {
      console.error('Admin overview failed:', err);
      return res.status(500).json({ error: 'Could not load Owner Administration data.' });
    }
  });

  router.patch('/admin/businesses/:id/suspend', requireAuth, requireSuperAdmin, async (req: AuthRequest, res: Response) => {
    const bizId = parseId(req.params.id);
    if (!bizId) return res.status(400).json({ error: 'Invalid business ID.' });
    const schema = z.object({ isSuspended: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid suspension toggle.' });

    try {
      const updated = await db
        .update(businesses)
        .set({
          isSuspended: parsed.data.isSuspended,
          subscriptionStatus: parsed.data.isSuspended ? 'suspended' : 'active',
        })
        .where(eq(businesses.id, bizId))
        .returning();
      if (updated.length === 0) return res.status(404).json({ error: 'Business not found.' });

      await logAudit({
        businessId: bizId,
        actorUid: req.authUser!.uid,
        actorEmail: req.authUser!.email,
        action: parsed.data.isSuspended ? 'ADMIN_SUSPEND_BUSINESS' : 'ADMIN_RESTORE_BUSINESS',
        resourceType: 'business',
        resourceId: String(bizId),
        req,
      });
      return res.json({ business: updated[0] });
    } catch (err) {
      console.error('Admin suspend business failed:', err);
      return res.status(500).json({ error: 'Could not update business status.' });
    }
  });

  router.patch('/admin/businesses/:id/plan', requireAuth, requireSuperAdmin, async (req: AuthRequest, res: Response) => {
    const bizId = parseId(req.params.id);
    if (!bizId) return res.status(400).json({ error: 'Invalid business ID.' });
    const schema = z.object({ planCode: z.enum(['FREE', 'BASIC', 'PROFESSIONAL', 'BUSINESS_PRO']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid plan code.' });

    try {
      const updated = await db
        .update(businesses)
        .set({ subscriptionPlan: parsed.data.planCode })
        .where(eq(businesses.id, bizId))
        .returning();
      if (updated.length === 0) return res.status(404).json({ error: 'Business not found.' });

      await logAudit({
        businessId: bizId,
        actorUid: req.authUser!.uid,
        actorEmail: req.authUser!.email,
        action: 'ADMIN_OVERRIDE_PLAN',
        resourceType: 'business',
        resourceId: String(bizId),
        details: `Assigned plan ${parsed.data.planCode}`,
        req,
      });
      return res.json({ business: updated[0] });
    } catch (err) {
      console.error('Admin plan override failed:', err);
      return res.status(500).json({ error: 'Could not update plan.' });
    }
  });

  router.patch('/admin/users/:id/suspend', requireAuth, requireSuperAdmin, async (req: AuthRequest, res: Response) => {
    const userId = parseId(req.params.id);
    if (!userId) return res.status(400).json({ error: 'Invalid user ID.' });
    const schema = z.object({ isSuspended: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid user suspension payload.' });
    if (userId === req.authUser!.id) {
      return res.status(400).json({ error: 'You cannot suspend your own super-admin account.' });
    }

    try {
      const updated = await db
        .update(users)
        .set({ isSuspended: parsed.data.isSuspended })
        .where(eq(users.id, userId))
        .returning({
          id: users.id,
          email: users.email,
          isSuspended: users.isSuspended,
        });
      if (updated.length === 0) return res.status(404).json({ error: 'User not found.' });
      return res.json({ user: updated[0] });
    } catch (err) {
      console.error('Admin suspend user failed:', err);
      return res.status(500).json({ error: 'Could not update user.' });
    }
  });

  router.patch('/admin/support/:id', requireAuth, requireSuperAdmin, async (req: AuthRequest, res: Response) => {
    const ticketId = parseId(req.params.id);
    if (!ticketId) return res.status(400).json({ error: 'Invalid support ticket ID.' });
    const schema = z.object({
      status: z.enum(['open', 'in_progress', 'resolved']),
      adminNotes: z.string().trim().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid ticket update.' });

    try {
      const updated = await db
        .update(supportRequests)
        .set({
          status: parsed.data.status,
          adminNotes: parsed.data.adminNotes ?? '',
        })
        .where(eq(supportRequests.id, ticketId))
        .returning();
      if (updated.length === 0) return res.status(404).json({ error: 'Ticket not found.' });
      return res.json({ request: updated[0] });
    } catch (err) {
      console.error('Support update failed:', err);
      return res.status(500).json({ error: 'Could not update support ticket.' });
    }
  });

  // SQL count check helper used internally if needed
  router.get('/admin/db-summary', requireAuth, requireSuperAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(businesses);
      return res.json({ businessCount: count });
    } catch (err) {
      console.error('DB summary error:', err);
      return res.status(500).json({ error: 'Database summary failed.' });
    }
  });

  return router;
}
