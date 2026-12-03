import crypto from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { businesses, ownerAccounts, products, subscriptions, users } from '../db/schema.ts';
import { hashPassword } from '../lib/auth-crypto.ts';
import { seedSampleCatalogForBusiness } from './seed-business.ts';

export function getAllowedBusinessPortalEmail(): string {
  return (process.env.BUSINESS_PORTAL_EMAIL || 'bhavyakthmadanambeti@gmail.com')
    .trim()
    .toLowerCase();
}

export const DEFAULT_MERCHANT_UPI_ID =
  (process.env.DEFAULT_MERCHANT_UPI_ID || '9030957387@axl').trim();
export const DEFAULT_MERCHANT_NAME = 'VyapaarOS';

export function buildUpiIntentUri(params: {
  merchantUpiId?: string;
  merchantName?: string;
  orderNumber: string;
  amountInr: number;
  transactionNote?: string;
}): string {
  const pa = (params.merchantUpiId || DEFAULT_MERCHANT_UPI_ID).trim();
  const pn = (params.merchantName || DEFAULT_MERCHANT_NAME).trim();
  const tr = params.orderNumber.trim();
  const tn = (params.transactionNote || `VyapaarOS Order Payment - ${tr}`).trim();
  const am = Number(params.amountInr).toFixed(2);

  const query = new URLSearchParams({
    pa,
    pn,
    tr,
    tn,
    am,
    cu: 'INR',
  });
  return `upi://pay?${query.toString()}`;
}

let bootstrapPromise: Promise<{ businessId: number; merchantUpiId: string }> | null = null;

export async function ensureStorefrontAndOwnerBootstrap(): Promise<{
  businessId: number;
  merchantUpiId: string;
}> {
  if (bootstrapPromise) return bootstrapPromise;

  bootstrapPromise = (async () => {
    // 1. Ensure flagship storefront business exists
    let existingBiz = await db.select().from(businesses).orderBy(asc(businesses.id)).limit(1);
    let biz = existingBiz[0];

    if (!biz) {
      const inserted = await db
        .insert(businesses)
        .values({
          ownerUid: 'platform_owner',
          name: 'VyapaarOS Flagship Store',
          category: 'Jewellery',
          gstin: '08AABCV9030R1ZM',
          phone: '+91 90309 57387',
          email: 'store@vyapaaros.in',
          address: '14 Johari Bazar Heritage Arcade',
          city: 'Jaipur',
          state: 'Rajasthan',
          merchantUpiId: DEFAULT_MERCHANT_UPI_ID,
          subscriptionPlan: 'BUSINESS_PRO',
          subscriptionStatus: 'active',
          whatsappOptIn: true,
        })
        .returning();
      biz = inserted[0];
    } else if (!biz.merchantUpiId) {
      const [updated] = await db
        .update(businesses)
        .set({ merchantUpiId: DEFAULT_MERCHANT_UPI_ID })
        .where(eq(businesses.id, biz.id))
        .returning();
      biz = updated;
    }

    // 2. Ensure storefront has initial products if catalog is completely empty
    const existingProds = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.businessId, biz.id))
      .limit(1);
    if (existingProds.length === 0) {
      await seedSampleCatalogForBusiness(biz.id, 'platform_owner', biz.email || 'store@vyapaaros.in');
    }

    // 3. Ensure initial Owner Portal account exists with scrypt-hashed password
    const existingOwners = await db.select({ id: ownerAccounts.id }).from(ownerAccounts).limit(1);
    if (existingOwners.length === 0) {
      const initialUsername = (process.env.OWNER_INITIAL_USERNAME || 'owner').trim().toLowerCase();
      const initialPass = process.env.OWNER_INITIAL_PASSWORD || 'bhavyakth';
      await db
        .insert(ownerAccounts)
        .values({
          username: initialUsername,
          passwordHash: hashPassword(initialPass),
          fullName: 'VyapaarOS Store Owner',
          businessId: biz.id,
          mustChangePassword: true,
        })
        .onConflictDoNothing();
    }

    // 4. Ensure authorized Business Portal user exists with scrypt-hashed password
    const allowedEmail = getAllowedBusinessPortalEmail();
    const portalPass = process.env.BUSINESS_PORTAL_PASSWORD || 'bhavyakth';
    const existingPortalUsers = await db
      .select()
      .from(users)
      .where(eq(users.email, allowedEmail))
      .limit(1);

    if (existingPortalUsers.length === 0) {
      const uid = `biz_${crypto.randomUUID()}`;
      const [newBiz] = await db
        .insert(businesses)
        .values({
          ownerUid: uid,
          name: 'VyapaarOS Business Enterprise',
          category: 'Jewellery',
          email: allowedEmail,
          city: 'Jaipur',
          state: 'Rajasthan',
          merchantUpiId: DEFAULT_MERCHANT_UPI_ID,
          subscriptionPlan: 'FREE',
          subscriptionStatus: 'active',
        })
        .returning();
      await db.insert(subscriptions).values({
        businessId: newBiz.id,
        planCode: 'FREE',
        amountInr: 0,
        billingCycle: 'monthly',
        status: 'active',
        provider: 'free_tier',
      });
      await db.insert(users).values({
        uid,
        email: allowedEmail,
        passwordHash: hashPassword(portalPass),
        fullName: 'Bhavyakth Madanambeti',
        role: 'super_admin',
        businessId: newBiz.id,
      });
    } else {
      const portalUser = existingPortalUsers[0];
      if (!portalUser.passwordHash || process.env.BUSINESS_PORTAL_PASSWORD) {
        await db
          .update(users)
          .set({
            passwordHash: hashPassword(portalPass),
            role: 'super_admin',
            isSuspended: false,
          })
          .where(eq(users.id, portalUser.id));
      }
    }

    return {
      businessId: biz.id,
      merchantUpiId: biz.merchantUpiId || DEFAULT_MERCHANT_UPI_ID,
    };
  })().catch((err) => {
    bootstrapPromise = null;
    throw err;
  });

  return bootstrapPromise;
}
