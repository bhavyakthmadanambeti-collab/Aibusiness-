import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { verifySessionToken } from '../lib/auth-crypto.ts';
import { db } from '../db/index.ts';
import { businesses, subscriptions, users } from '../db/schema.ts';
import { getAllowedBusinessPortalEmail } from '../server/upi.ts';

export interface AuthContextUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: string;
  businessId: number | null;
  isSuspended: boolean;
  adminVerified: boolean;
}

export interface AuthRequest extends Request {
  authUser?: AuthContextUser;
}

function getDefaultAdminEmail(): string {
  return (process.env.OWNER_ADMIN_EMAIL || 'madanambetiprasuna@gmail.com').trim().toLowerCase();
}

export async function ensureUserAndBusiness(
  uid: string,
  email: string,
  fullName?: string,
): Promise<AuthContextUser> {
  const normalizedEmail = email.trim().toLowerCase();
  const isPlatformOwnerEmail = normalizedEmail === getDefaultAdminEmail();

  const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (existing.length > 0) {
    const row = existing[0];
    if (!row.businessId) {
      const biz = await createDefaultBusiness(uid, normalizedEmail, row.fullName);
      const updated = await db
        .update(users)
        .set({ businessId: biz.id })
        .where(eq(users.id, row.id))
        .returning();
      const u = updated[0];
      return {
        id: u.id,
        uid: u.uid,
        email: u.email,
        fullName: u.fullName,
        role: u.role,
        businessId: u.businessId,
        isSuspended: u.isSuspended,
        adminVerified: u.role === 'super_admin',
      };
    }
    return {
      id: row.id,
      uid: row.uid,
      email: row.email,
      fullName: row.fullName,
      role: row.role,
      businessId: row.businessId,
      isSuspended: row.isSuspended,
      adminVerified: row.role === 'super_admin',
    };
  }

  const resolvedName = fullName?.trim() || normalizedEmail.split('@')[0] || 'Business Owner';
  const biz = await createDefaultBusiness(uid, normalizedEmail, resolvedName);
  const role = isPlatformOwnerEmail ? 'super_admin' : 'owner';

  const inserted = await db
    .insert(users)
    .values({
      uid,
      email: normalizedEmail,
      fullName: resolvedName,
      role,
      businessId: biz.id,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: normalizedEmail,
      },
    })
    .returning();

  const u = inserted[0];
  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    businessId: u.businessId,
    isSuspended: u.isSuspended,
    adminVerified: u.role === 'super_admin',
  };
}

export async function createDefaultBusiness(ownerUid: string, email: string, ownerName: string) {
  const inserted = await db
    .insert(businesses)
    .values({
      ownerUid,
      name: `${ownerName}'s Enterprise`,
      category: 'Jewellery',
      email,
      city: 'Jaipur',
      state: 'Rajasthan',
      subscriptionPlan: 'FREE',
      subscriptionStatus: 'active',
    })
    .returning();

  const biz = inserted[0];
  await db.insert(subscriptions).values({
    businessId: biz.id,
    planCode: 'FREE',
    amountInr: 0,
    billingCycle: 'monthly',
    status: 'active',
    provider: 'free_tier',
  });

  return biz;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication token is missing.' });
  }

  try {
    // Only signed session tokens issued by email+password Business Portal login are accepted
    const customSession = verifySessionToken(token);
    if (!customSession) {
      return res.status(401).json({
        error: 'Invalid or expired Business Portal session. Please sign in with your authorized email and password.',
      });
    }

    const rows = await db.select().from(users).where(eq(users.uid, customSession.uid)).limit(1);
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Account session is no longer valid.' });
    }
    const u = rows[0];
    if (u.email.trim().toLowerCase() !== getAllowedBusinessPortalEmail()) {
      return res.status(403).json({
        error: 'Access denied. Business Portal access is restricted to the authorized business account.',
      });
    }
    if (u.isSuspended) {
      return res.status(403).json({ error: 'This user account has been suspended by the platform administrator.' });
    }
    if (u.businessId) {
      const biz = await db.select().from(businesses).where(eq(businesses.id, u.businessId)).limit(1);
      if (biz[0]?.isSuspended) {
        return res.status(403).json({ error: 'This business workspace has been suspended. Contact support.' });
      }
    }
    req.authUser = {
      id: u.id,
      uid: u.uid,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      businessId: u.businessId,
      isSuspended: u.isSuspended,
      adminVerified: Boolean(customSession.adminVerified || u.role === 'super_admin'),
    };
    return next();
  } catch (err) {
    console.error('Authentication verification failed:', err);
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};

export const requireSuperAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const isOwnerEmail = req.authUser.email.toLowerCase() === getDefaultAdminEmail();
  if (req.authUser.role === 'super_admin' || req.authUser.adminVerified || isOwnerEmail) {
    return next();
  }
  return res.status(403).json({ error: 'Owner Administration Portal requires verified super-admin authorization.' });
};
