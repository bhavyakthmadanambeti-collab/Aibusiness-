import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { and, desc, eq, gt, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  auditLogs,
  businesses,
  customerAccountStatus,
  customerCartItems,
  customerLoginHistory,
  customerOrders,
  customers,
  customerSavedProducts,
  customerSessions,
  inventoryLogs,
  orderItems,
  orders,
  ownerAccounts,
  ownerLoginHistory,
  products,
  upiPayments,
  whatsappNotifications,
} from '../db/schema.ts';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../lib/auth-crypto.ts';
import {
  resolveActiveCustomerFromRequest,
  verifyCookieMutationCsrf,
} from './customer-routes.ts';
import {
  buildUpiIntentUri,
  DEFAULT_MERCHANT_NAME,
  DEFAULT_MERCHANT_UPI_ID,
  ensureStorefrontAndOwnerBootstrap,
} from './upi.ts';

interface OwnerAuthRequest extends Request {
  owner?: {
    id: number;
    username: string;
    fullName: string;
    businessId: number;
    mustChangePassword: boolean;
  };
}

const ownerAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait a few minutes and try again.' },
});

const storefrontOrderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many checkout requests. Please wait briefly.' },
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

async function writeOwnerAudit(params: {
  businessId: number;
  username: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  details?: string;
  req?: Request;
}) {
  try {
    await db.insert(auditLogs).values({
      businessId: params.businessId,
      actorUid: `owner:${params.username}`,
      actorEmail: `${params.username}@owner.vyapaaros`,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId || '',
      details: params.details || '',
      ipAddress: params.req?.ip || '',
    });
  } catch (err) {
    console.error('Owner audit log failed:', err);
  }
}

export const requireOwnerPortalAuth = async (
  req: OwnerAuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Owner Portal authentication required.' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload || payload.role !== 'platform_owner' || !payload.ownerId) {
    return res.status(403).json({ error: 'Access denied. Owner Portal authorization required.' });
  }

  try {
    const rows = await db
      .select()
      .from(ownerAccounts)
      .where(eq(ownerAccounts.id, payload.ownerId))
      .limit(1);
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Owner account not found.' });
    }
    const owner = rows[0];
    const boot = await ensureStorefrontAndOwnerBootstrap();
    req.owner = {
      id: owner.id,
      username: owner.username,
      fullName: owner.fullName,
      businessId: owner.businessId || boot.businessId,
      mustChangePassword: owner.mustChangePassword,
    };
    return next();
  } catch (err) {
    console.error('Owner auth verification failed:', err);
    return res.status(500).json({ error: 'Could not verify owner session.' });
  }
};

// ============================================================================
// PUBLIC CUSTOMER STOREFRONT & UPI CHECKOUT ROUTER
// ============================================================================
export function createStorefrontRouter() {
  const router = express.Router();

  router.get('/catalog', async (req: Request, res: Response) => {
    try {
      const boot = await ensureStorefrontAndOwnerBootstrap();
      const [biz] = await db
        .select()
        .from(businesses)
        .where(eq(businesses.id, boot.businessId))
        .limit(1);

      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';

      const conditions = [
        eq(products.businessId, boot.businessId),
        eq(products.isActive, true),
        eq(products.isAvailableOnStorefront, true),
      ];
      if (category && category !== 'All') {
        conditions.push(eq(products.category, category));
      }
      if (q) {
        conditions.push(
          or(
            ilike(products.name, `%${q}%`),
            ilike(products.sku, `%${q}%`),
            ilike(products.description, `%${q}%`),
          )!,
        );
      }

      const items = await db
        .select({
          id: products.id,
          sku: products.sku,
          name: products.name,
          category: products.category,
          description: products.description,
          priceInr: products.priceInr,
          stockQuantity: products.stockQuantity,
          imageUrl: products.imageUrl,
        })
        .from(products)
        .where(and(...conditions))
        .orderBy(desc(products.updatedAt));

      return res.json({
        storeName: biz?.name || 'VyapaarOS Store',
        merchantUpiId: biz?.merchantUpiId || DEFAULT_MERCHANT_UPI_ID,
        merchantName: DEFAULT_MERCHANT_NAME,
        products: items,
      });
    } catch (err) {
      console.error('Storefront catalog error:', err);
      return res.status(500).json({ error: 'Could not load store catalog.' });
    }
  });

  // Customer Checkout -> Requires Authenticated Google Customer Session, Creates Pending Order + UPI Payment Intent
  router.post('/orders', storefrontOrderLimiter, async (req: Request, res: Response) => {
    if (!verifyCookieMutationCsrf(req)) {
      return res.status(403).json({ error: 'Invalid request origin or security header.' });
    }

    const { customer: authCustomer, blocked } = await resolveActiveCustomerFromRequest(req);
    if (blocked) {
      return res.status(403).json({ error: 'Your customer account is blocked. Contact the store owner.' });
    }
    if (!authCustomer) {
      return res.status(401).json({ error: 'Please sign in with Google before placing an order.' });
    }

    const schema = z.object({
      customerName: z.string().trim().min(2).max(120),
      customerPhone: z.string().trim().min(8).max(25),
      customerEmail: z.string().trim().email().optional().or(z.literal('')),
      deliveryAddress: z.string().trim().min(6).max(350),
      notes: z.string().trim().max(300).optional(),
      items: z
        .array(
          z.object({
            productId: z.number().int().positive(),
            quantity: z.number().int().positive().max(100),
          }),
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Please enter valid name, phone number, delivery address, and at least one item.',
      });
    }

    try {
      const boot = await ensureStorefrontAndOwnerBootstrap();
      const [biz] = await db
        .select()
        .from(businesses)
        .where(eq(businesses.id, boot.businessId))
        .limit(1);
      const merchantUpiId = biz?.merchantUpiId || DEFAULT_MERCHANT_UPI_ID;

      const created = await db.transaction(async (tx) => {
        let subtotal = 0;
        let gstAmount = 0;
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
            .where(
              and(
                eq(products.id, item.productId),
                eq(products.businessId, boot.businessId),
                eq(products.isActive, true),
                eq(products.isAvailableOnStorefront, true),
              ),
            )
            .limit(1);

          if (!prod) {
            throw new Error(`UNAVAILABLE:${item.productId}`);
          }
          if (prod.stockQuantity < item.quantity) {
            throw new Error(`INSUFFICIENT_STOCK:${prod.name}`);
          }

          const lineTotal = prod.priceInr * item.quantity;
          const itemGstRate = prod.category === 'Jewellery' ? 0.03 : 0.05;
          subtotal += lineTotal;
          gstAmount += Math.round(lineTotal * itemGstRate);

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

        const totalInr = Math.round((subtotal + gstAmount) * 100) / 100;
        const orderNumber = `VYP-${new Date().getFullYear()}-${String(Math.floor(10000 + Math.random() * 89999))}`;

        const customerId = authCustomer.id;
        const verifiedEmail = authCustomer.googleEmail || parsed.data.customerEmail || '';
        const now = new Date();

        await tx
          .update(customers)
          .set({
            ordersCount: sql`${customers.ordersCount} + 1`,
            lastOrderAt: now,
            updatedAt: now,
            ...(authCustomer.phone ? {} : { phone: parsed.data.customerPhone }),
          })
          .where(eq(customers.id, customerId));

        const [ord] = await tx
          .insert(orders)
          .values({
            businessId: boot.businessId,
            orderNumber,
            customerId,
            customerName: parsed.data.customerName,
            customerPhone: parsed.data.customerPhone,
            customerEmail: verifiedEmail,
            deliveryAddress: parsed.data.deliveryAddress,
            status: 'pending',
            paymentStatus: 'pending',
            paymentMethod: 'UPI',
            subtotalInr: subtotal,
            gstAmountInr: gstAmount,
            totalInr,
            deliveryPartner: 'Courier Dispatch',
            notes: parsed.data.notes || '',
          })
          .returning();

        await tx.insert(customerOrders).values({
          customerId,
          orderId: ord.id,
          businessId: boot.businessId,
          orderNumber,
          amountInr: totalInr,
          paymentStatus: 'pending',
          orderStatus: 'pending',
          orderedAt: now,
        });

        for (const ri of resolvedItems) {
          await tx.insert(orderItems).values({
            orderId: ord.id,
            businessId: boot.businessId,
            productId: ri.productId,
            productName: ri.productName,
            sku: ri.sku,
            quantity: ri.quantity,
            unitPriceInr: ri.unitPriceInr,
            lineTotalInr: ri.lineTotalInr,
          });

          const nextStock = ri.previousStock - ri.quantity;
          await tx
            .update(products)
            .set({ stockQuantity: nextStock, updatedAt: new Date() })
            .where(eq(products.id, ri.productId));

          await tx.insert(inventoryLogs).values({
            businessId: boot.businessId,
            productId: ri.productId,
            changeType: 'sale',
            quantityDelta: -ri.quantity,
            previousStock: ri.previousStock,
            newStock: nextStock,
            referenceNote: `Storefront Order ${orderNumber} (Payment Pending)`,
            createdByUid: `customer:${authCustomer.customerCode}`,
          });
        }

        const transactionNote = `VyapaarOS Order Payment - ${orderNumber}`;
        const upiIntentUri = buildUpiIntentUri({
          merchantUpiId,
          merchantName: DEFAULT_MERCHANT_NAME,
          orderNumber,
          amountInr: totalInr,
          transactionNote,
        });

        const [payment] = await tx
          .insert(upiPayments)
          .values({
            businessId: boot.businessId,
            orderId: ord.id,
            orderNumber,
            customerName: parsed.data.customerName,
            customerPhone: parsed.data.customerPhone,
            merchantUpiId,
            merchantName: DEFAULT_MERCHANT_NAME,
            amountInr: totalInr,
            currency: 'INR',
            transactionNote,
            upiIntentUri,
            paymentStatus: 'pending',
            verificationMethod: 'pending',
          })
          .returning();

        // Clear synced cart across all devices once checkout succeeds
        await tx
          .delete(customerCartItems)
          .where(eq(customerCartItems.customerId, customerId));

        return {
          order: { ...ord, items: resolvedItems },
          upiPayment: {
            id: payment.id,
            orderNumber: payment.orderNumber,
            merchantUpiId: payment.merchantUpiId,
            merchantName: payment.merchantName,
            amountInr: payment.amountInr,
            currency: payment.currency,
            transactionNote: payment.transactionNote,
            upiIntentUri: payment.upiIntentUri,
            paymentStatus: payment.paymentStatus,
          },
        };
      });

      return res.status(201).json(created);
    } catch (err: any) {
      if (typeof err?.message === 'string' && err.message.startsWith('INSUFFICIENT_STOCK:')) {
        return res.status(400).json({ error: `Insufficient stock for ${err.message.split(':')[1]}.` });
      }
      if (typeof err?.message === 'string' && err.message.startsWith('UNAVAILABLE:')) {
        return res.status(400).json({ error: 'One or more products in your cart are currently unavailable.' });
      }
      console.error('Storefront order error:', err);
      return res.status(500).json({ error: 'Could not place order.' });
    }
  });

  // Signed-in Customer's Own Order History
  router.get('/my-orders', async (req: Request, res: Response) => {
    const { customer, blocked } = await resolveActiveCustomerFromRequest(req);
    if (blocked) {
      return res.status(403).json({ error: 'Your customer account is blocked.' });
    }
    if (!customer) {
      return res.status(401).json({ error: 'Customer authentication required.' });
    }

    try {
      const custOrderRows = await db
        .select()
        .from(orders)
        .where(eq(orders.customerId, customer.id))
        .orderBy(desc(orders.createdAt))
        .limit(50);

      if (custOrderRows.length === 0) {
        return res.json({ orders: [] });
      }

      const orderIds = custOrderRows.map((o) => o.id);
      const [items, payments] = await Promise.all([
        db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
        db.select().from(upiPayments).where(inArray(upiPayments.orderId, orderIds)),
      ]);

      const itemsByOrder = new Map<number, typeof items>();
      for (const it of items) {
        const list = itemsByOrder.get(it.orderId) || [];
        list.push(it);
        itemsByOrder.set(it.orderId, list);
      }
      const payByOrder = new Map(payments.map((p) => [p.orderId, p]));

      return res.json({
        orders: custOrderRows.map((ord) => {
          const p = payByOrder.get(ord.id);
          return {
            id: ord.id,
            orderNumber: ord.orderNumber,
            status: ord.status,
            paymentStatus: p?.paymentStatus || ord.paymentStatus,
            subtotalInr: ord.subtotalInr,
            gstAmountInr: ord.gstAmountInr,
            totalInr: ord.totalInr,
            deliveryPartner: ord.deliveryPartner,
            trackingCode: ord.trackingCode,
            createdAt: ord.createdAt,
            items: itemsByOrder.get(ord.id) || [],
            upiPayment: p
              ? {
                  merchantUpiId: p.merchantUpiId,
                  amountInr: p.amountInr,
                  upiIntentUri: p.upiIntentUri,
                  paymentStatus: p.paymentStatus,
                  customerSubmittedUtr: p.customerSubmittedUtr,
                  utrReference: p.utrReference,
                }
              : null,
          };
        }),
      });
    } catch (err) {
      console.error('Load customer orders error:', err);
      return res.status(500).json({ error: 'Could not load your orders.' });
    }
  });

  // Customer submits UPI UTR reference for owner verification (NEVER auto-marks as paid!)
  router.post('/orders/:orderNumber/utr', storefrontOrderLimiter, async (req: Request, res: Response) => {
    if (!verifyCookieMutationCsrf(req)) {
      return res.status(403).json({ error: 'Invalid request origin or security header.' });
    }
    const { customer, blocked } = await resolveActiveCustomerFromRequest(req);
    if (blocked) {
      return res.status(403).json({ error: 'Your customer account is blocked.' });
    }
    if (!customer) {
      return res.status(401).json({ error: 'Please sign in with Google to submit a UTR reference.' });
    }

    const orderNumber = typeof req.params.orderNumber === 'string' ? req.params.orderNumber.trim() : '';
    const schema = z.object({
      phone: z.string().trim().min(6).max(25),
      utrReference: z
        .string()
        .trim()
        .min(8, 'Enter a valid 8–32 character UPI UTR / reference ID.')
        .max(32)
        .regex(/^[A-Za-z0-9-]+$/, 'UTR reference must contain only letters, digits, or hyphens.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!orderNumber || !parsed.success) {
      return res.status(400).json({ error: 'Please provide your phone number and a valid UPI UTR reference ID.' });
    }

    try {
      const [ord] = await db
        .select()
        .from(orders)
        .where(eq(orders.orderNumber, orderNumber))
        .limit(1);
      const [payment] = await db
        .select()
        .from(upiPayments)
        .where(eq(upiPayments.orderNumber, orderNumber))
        .limit(1);

      if (!payment || !ord) {
        return res.status(404).json({ error: 'Order not found.' });
      }
      const phoneMatches =
        payment.customerPhone.replace(/\D/g, '').slice(-6) ===
        parsed.data.phone.replace(/\D/g, '').slice(-6);
      if (ord.customerId !== customer.id && !phoneMatches) {
        return res.status(403).json({ error: 'Order does not belong to your account.' });
      }
      if (!phoneMatches) {
        return res.status(404).json({ error: 'Order not found for the provided phone number.' });
      }
      if (payment.paymentStatus === 'paid' || payment.paymentStatus === 'refunded') {
        return res.status(409).json({ error: 'Payment for this order is already finalized.' });
      }

      const [updated] = await db
        .update(upiPayments)
        .set({
          customerSubmittedUtr: parsed.data.utrReference.toUpperCase(),
          updatedAt: new Date(),
        })
        .where(eq(upiPayments.id, payment.id))
        .returning();

      return res.json({
        message:
          'UTR reference submitted for verification. Payment remains Pending until confirmed by our reconciliation system or store owner.',
        paymentStatus: updated.paymentStatus,
        customerSubmittedUtr: updated.customerSubmittedUtr,
      });
    } catch (err) {
      console.error('Submit UTR error:', err);
      return res.status(500).json({ error: 'Could not record UTR reference.' });
    }
  });

  // Customer order & payment status lookup (protected by signed-in customer + orderNumber + phone match)
  router.get('/orders/track', async (req: Request, res: Response) => {
    const { customer, blocked } = await resolveActiveCustomerFromRequest(req);
    if (blocked) {
      return res.status(403).json({ error: 'Your customer account is blocked.' });
    }
    if (!customer) {
      return res.status(401).json({ error: 'Please sign in with Google to track your order.' });
    }

    const orderNumber = typeof req.query.orderNumber === 'string' ? req.query.orderNumber.trim() : '';
    const phone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
    if (!orderNumber || phone.replace(/\D/g, '').length < 6) {
      return res.status(400).json({ error: 'Enter both Order Number and registered Phone Number.' });
    }

    try {
      const [ord] = await db
        .select()
        .from(orders)
        .where(eq(orders.orderNumber, orderNumber))
        .limit(1);
      if (!ord) {
        return res.status(404).json({ error: 'No matching order found.' });
      }
      const ordDigits = ord.customerPhone.replace(/\D/g, '');
      const qDigits = phone.replace(/\D/g, '');
      if (ordDigits.slice(-6) !== qDigits.slice(-6)) {
        return res.status(404).json({ error: 'No matching order found for this phone number.' });
      }

      const [items, paymentRows] = await Promise.all([
        db.select().from(orderItems).where(eq(orderItems.orderId, ord.id)),
        db.select().from(upiPayments).where(eq(upiPayments.orderId, ord.id)).limit(1),
      ]);

      const payment = paymentRows[0];
      return res.json({
        order: {
          orderNumber: ord.orderNumber,
          customerName: ord.customerName,
          deliveryAddress: ord.deliveryAddress,
          status: ord.status,
          paymentStatus: payment?.paymentStatus || ord.paymentStatus,
          subtotalInr: ord.subtotalInr,
          gstAmountInr: ord.gstAmountInr,
          totalInr: ord.totalInr,
          deliveryPartner: ord.deliveryPartner,
          trackingCode: ord.trackingCode,
          createdAt: ord.createdAt,
          items,
        },
        upiPayment: payment
          ? {
              merchantUpiId: payment.merchantUpiId,
              merchantName: payment.merchantName,
              amountInr: payment.amountInr,
              transactionNote: payment.transactionNote,
              upiIntentUri: payment.upiIntentUri,
              paymentStatus: payment.paymentStatus,
              customerSubmittedUtr: payment.customerSubmittedUtr,
              utrReference: payment.utrReference,
              verifiedAt: payment.verifiedAt,
            }
          : null,
      });
    } catch (err) {
      console.error('Order track error:', err);
      return res.status(500).json({ error: 'Could not look up order status.' });
    }
  });

  // Cross-device Cart Synchronization (PostgreSQL-backed per authenticated Google customer)
  async function loadCustomerCart(customerId: number, businessId: number) {
    const rows = await db
      .select({
        cartId: customerCartItems.id,
        quantity: customerCartItems.quantity,
        product: {
          id: products.id,
          sku: products.sku,
          name: products.name,
          category: products.category,
          description: products.description,
          priceInr: products.priceInr,
          stockQuantity: products.stockQuantity,
          imageUrl: products.imageUrl,
          isActive: products.isActive,
          isAvailableOnStorefront: products.isAvailableOnStorefront,
        },
      })
      .from(customerCartItems)
      .innerJoin(products, eq(customerCartItems.productId, products.id))
      .where(
        and(
          eq(customerCartItems.customerId, customerId),
          eq(customerCartItems.businessId, businessId),
        ),
      );

    return rows
      .filter((r) => r.product.isActive && r.product.isAvailableOnStorefront && r.product.stockQuantity > 0)
      .map((r) => ({
        product: {
          id: r.product.id,
          sku: r.product.sku,
          name: r.product.name,
          category: r.product.category,
          description: r.product.description || '',
          priceInr: r.product.priceInr,
          stockQuantity: r.product.stockQuantity,
          imageUrl: r.product.imageUrl || '',
        },
        quantity: Math.min(r.quantity, r.product.stockQuantity),
      }));
  }

  router.get('/cart', async (req: Request, res: Response) => {
    const { customer, blocked } = await resolveActiveCustomerFromRequest(req);
    if (blocked) return res.status(403).json({ error: 'Your customer account is blocked.' });
    if (!customer) return res.status(401).json({ error: 'Customer authentication required.' });

    try {
      const items = await loadCustomerCart(customer.id, customer.businessId);
      return res.json({ items });
    } catch (err) {
      console.error('Load customer cart error:', err);
      return res.status(500).json({ error: 'Could not load synchronized cart.' });
    }
  });

  router.put('/cart/item', async (req: Request, res: Response) => {
    if (!verifyCookieMutationCsrf(req)) {
      return res.status(403).json({ error: 'Invalid request origin or security header.' });
    }
    const { customer, blocked } = await resolveActiveCustomerFromRequest(req);
    if (blocked) return res.status(403).json({ error: 'Your customer account is blocked.' });
    if (!customer) return res.status(401).json({ error: 'Customer authentication required.' });

    const schema = z.object({
      productId: z.number().int().positive(),
      quantity: z.number().int().min(0).max(100),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid cart item payload.' });

    try {
      if (parsed.data.quantity === 0) {
        await db
          .delete(customerCartItems)
          .where(
            and(
              eq(customerCartItems.customerId, customer.id),
              eq(customerCartItems.productId, parsed.data.productId),
            ),
          );
      } else {
        const [prod] = await db
          .select()
          .from(products)
          .where(
            and(
              eq(products.id, parsed.data.productId),
              eq(products.businessId, customer.businessId),
              eq(products.isActive, true),
              eq(products.isAvailableOnStorefront, true),
            ),
          )
          .limit(1);
        if (!prod) return res.status(404).json({ error: 'Product unavailable.' });
        if (prod.stockQuantity <= 0) return res.status(400).json({ error: 'Product is out of stock.' });

        const clampedQty = Math.min(parsed.data.quantity, prod.stockQuantity);
        const existing = await db
          .select()
          .from(customerCartItems)
          .where(
            and(
              eq(customerCartItems.customerId, customer.id),
              eq(customerCartItems.productId, prod.id),
            ),
          )
          .limit(1);

        if (existing.length > 0) {
          await db
            .update(customerCartItems)
            .set({ quantity: clampedQty, updatedAt: new Date() })
            .where(eq(customerCartItems.id, existing[0].id));
        } else {
          await db.insert(customerCartItems).values({
            customerId: customer.id,
            businessId: customer.businessId,
            productId: prod.id,
            quantity: clampedQty,
          });
        }
      }

      const items = await loadCustomerCart(customer.id, customer.businessId);
      return res.json({ items });
    } catch (err) {
      console.error('Update customer cart error:', err);
      return res.status(500).json({ error: 'Could not update synchronized cart.' });
    }
  });

  router.delete('/cart', async (req: Request, res: Response) => {
    if (!verifyCookieMutationCsrf(req)) {
      return res.status(403).json({ error: 'Invalid request origin or security header.' });
    }
    const { customer, blocked } = await resolveActiveCustomerFromRequest(req);
    if (blocked) return res.status(403).json({ error: 'Your customer account is blocked.' });
    if (!customer) return res.status(401).json({ error: 'Customer authentication required.' });

    try {
      await db.delete(customerCartItems).where(eq(customerCartItems.customerId, customer.id));
      return res.json({ items: [] });
    } catch (err) {
      console.error('Clear customer cart error:', err);
      return res.status(500).json({ error: 'Could not clear synchronized cart.' });
    }
  });

  // Cross-device Saved Products / Wishlist Synchronization
  router.get('/saved', async (req: Request, res: Response) => {
    const { customer, blocked } = await resolveActiveCustomerFromRequest(req);
    if (blocked) return res.status(403).json({ error: 'Your customer account is blocked.' });
    if (!customer) return res.status(401).json({ error: 'Customer authentication required.' });

    try {
      const rows = await db
        .select({
          savedAt: customerSavedProducts.savedAt,
          product: {
            id: products.id,
            sku: products.sku,
            name: products.name,
            category: products.category,
            description: products.description,
            priceInr: products.priceInr,
            stockQuantity: products.stockQuantity,
            imageUrl: products.imageUrl,
            isActive: products.isActive,
            isAvailableOnStorefront: products.isAvailableOnStorefront,
          },
        })
        .from(customerSavedProducts)
        .innerJoin(products, eq(customerSavedProducts.productId, products.id))
        .where(
          and(
            eq(customerSavedProducts.customerId, customer.id),
            eq(customerSavedProducts.businessId, customer.businessId),
          ),
        )
        .orderBy(desc(customerSavedProducts.savedAt));

      const active = rows
        .filter((r) => r.product.isActive && r.product.isAvailableOnStorefront)
        .map((r) => r.product);

      return res.json({
        savedIds: active.map((p) => p.id),
        products: active,
      });
    } catch (err) {
      console.error('Load saved products error:', err);
      return res.status(500).json({ error: 'Could not load saved products.' });
    }
  });

  router.post('/saved/toggle', async (req: Request, res: Response) => {
    if (!verifyCookieMutationCsrf(req)) {
      return res.status(403).json({ error: 'Invalid request origin or security header.' });
    }
    const { customer, blocked } = await resolveActiveCustomerFromRequest(req);
    if (blocked) return res.status(403).json({ error: 'Your customer account is blocked.' });
    if (!customer) return res.status(401).json({ error: 'Customer authentication required.' });

    const schema = z.object({ productId: z.number().int().positive() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid product ID.' });

    try {
      const [prod] = await db
        .select({ id: products.id })
        .from(products)
        .where(
          and(
            eq(products.id, parsed.data.productId),
            eq(products.businessId, customer.businessId),
            eq(products.isActive, true),
          ),
        )
        .limit(1);
      if (!prod) return res.status(404).json({ error: 'Product not found.' });

      const existing = await db
        .select({ id: customerSavedProducts.id })
        .from(customerSavedProducts)
        .where(
          and(
            eq(customerSavedProducts.customerId, customer.id),
            eq(customerSavedProducts.productId, prod.id),
          ),
        )
        .limit(1);

      let saved = false;
      if (existing.length > 0) {
        await db.delete(customerSavedProducts).where(eq(customerSavedProducts.id, existing[0].id));
        saved = false;
      } else {
        await db.insert(customerSavedProducts).values({
          customerId: customer.id,
          businessId: customer.businessId,
          productId: prod.id,
        });
        saved = true;
      }

      const allSaved = await db
        .select({ productId: customerSavedProducts.productId })
        .from(customerSavedProducts)
        .where(eq(customerSavedProducts.customerId, customer.id));

      return res.json({
        saved,
        savedIds: allSaved.map((r) => r.productId),
      });
    } catch (err) {
      console.error('Toggle saved product error:', err);
      return res.status(500).json({ error: 'Could not update saved products.' });
    }
  });

  return router;
}

// ============================================================================
// SERVER-SIDE PAYMENT PROVIDER WEBHOOK (RAZORPAY HMAC-SHA256)
// ============================================================================
export async function handleRazorpayWebhook(req: Request, res: Response) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = req.headers['x-razorpay-signature'];
  if (!secret || typeof signature !== 'string') {
    return res.status(400).json({ error: 'Webhook verification secret or signature missing.' });
  }

  const rawBody = JSON.stringify(req.body);
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return res.status(401).json({ error: 'Invalid webhook signature.' });
  }

  try {
    const event = req.body?.event;
    const entity = req.body?.payload?.payment?.entity;
    const orderNumber = entity?.notes?.orderNumber || entity?.description;
    const utr = entity?.acquirer_data?.rrn || entity?.id;

    if (event === 'payment.captured' && typeof orderNumber === 'string' && typeof utr === 'string') {
      await db.transaction(async (tx) => {
        const [payment] = await tx
          .select()
          .from(upiPayments)
          .where(eq(upiPayments.orderNumber, orderNumber))
          .limit(1);
        if (!payment || payment.paymentStatus === 'paid' || payment.paymentStatus === 'refunded') {
          return;
        }
        await tx
          .update(upiPayments)
          .set({
            paymentStatus: 'paid',
            utrReference: utr,
            verificationMethod: 'razorpay_webhook',
            verifiedBy: 'razorpay_webhook',
            verifiedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(upiPayments.id, payment.id));

        await tx
          .update(orders)
          .set({ paymentStatus: 'paid', status: 'confirmed', updatedAt: new Date() })
          .where(eq(orders.id, payment.orderId));

        await tx
          .update(customerOrders)
          .set({ paymentStatus: 'paid', orderStatus: 'confirmed' })
          .where(eq(customerOrders.orderId, payment.orderId));

        const [ord] = await tx.select().from(orders).where(eq(orders.id, payment.orderId)).limit(1);
        if (ord?.customerId) {
          await tx
            .update(customers)
            .set({
              totalSpentInr: sql`${customers.totalSpentInr} + ${ord.totalInr}`,
              updatedAt: new Date(),
            })
            .where(eq(customers.id, ord.customerId));
        }
      });
    }
    return res.json({ received: true });
  } catch (err) {
    console.error('Webhook processing error:', err);
    return res.status(500).json({ error: 'Webhook handling failed.' });
  }
}

// ============================================================================
// DEDICATED PROTECTED OWNER PORTAL ROUTER (/api/owner/*)
// ============================================================================
export function createOwnerPortalRouter() {
  const router = express.Router();

  router.post('/login', ownerAuthLimiter, async (req: Request, res: Response) => {
    const schema = z.object({
      username: z.string().trim().min(2).max(60),
      password: z.string().min(1).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid username and password.' });
    }

    try {
      const boot = await ensureStorefrontAndOwnerBootstrap();
      const uname = parsed.data.username.toLowerCase();
      const rows = await db
        .select()
        .from(ownerAccounts)
        .where(eq(ownerAccounts.username, uname))
        .limit(1);

      const owner = rows[0];
      const ip = req.ip || '';
      const ua = String(req.headers['user-agent'] || '').slice(0, 200);

      if (!owner || !verifyPassword(parsed.data.password, owner.passwordHash)) {
        await db.insert(ownerLoginHistory).values({
          ownerId: owner?.id ?? null,
          username: uname,
          status: 'failed',
          ipAddress: ip,
          userAgent: ua,
        });
        return res.status(401).json({ error: 'Invalid owner username or password.' });
      }

      await db
        .update(ownerAccounts)
        .set({ lastLoginAt: new Date(), updatedAt: new Date() })
        .where(eq(ownerAccounts.id, owner.id));

      await db.insert(ownerLoginHistory).values({
        ownerId: owner.id,
        username: owner.username,
        status: 'success',
        ipAddress: ip,
        userAgent: ua,
      });

      await writeOwnerAudit({
        businessId: owner.businessId || boot.businessId,
        username: owner.username,
        action: 'OWNER_PORTAL_LOGIN',
        resourceType: 'owner_session',
        resourceId: String(owner.id),
        req,
      });

      const token = signSessionToken({
        uid: `owner_${owner.id}`,
        email: `${owner.username}@owner.vyapaaros`,
        role: 'platform_owner',
        ownerId: owner.id,
        username: owner.username,
      });

      return res.json({
        token,
        owner: {
          id: owner.id,
          username: owner.username,
          fullName: owner.fullName,
          mustChangePassword: owner.mustChangePassword,
          lastLoginAt: owner.lastLoginAt,
        },
        merchantUpiId: boot.merchantUpiId,
      });
    } catch (err) {
      console.error('Owner login error:', err);
      return res.status(500).json({ error: 'Owner login failed.' });
    }
  });

  router.post('/logout', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    try {
      await db.insert(ownerLoginHistory).values({
        ownerId: req.owner!.id,
        username: req.owner!.username,
        status: 'logout',
        ipAddress: req.ip || '',
        userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
      });
      return res.json({ loggedOut: true });
    } catch {
      return res.json({ loggedOut: true });
    }
  });

  router.get('/me', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const [biz] = await db
      .select()
      .from(businesses)
      .where(eq(businesses.id, req.owner!.businessId))
      .limit(1);
    return res.json({
      owner: req.owner,
      business: biz || null,
      merchantUpiId: biz?.merchantUpiId || DEFAULT_MERCHANT_UPI_ID,
    });
  });

  router.post('/change-credentials', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newUsername: z.string().trim().min(3).max(50).optional(),
      newPassword: z.string().min(8).max(128).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.newUsername && !parsed.data.newPassword)) {
      return res.status(400).json({
        error: 'Provide current password and either a new username (3+ chars) or a new password (8+ chars).',
      });
    }

    try {
      const [owner] = await db
        .select()
        .from(ownerAccounts)
        .where(eq(ownerAccounts.id, req.owner!.id))
        .limit(1);

      if (!owner || !verifyPassword(parsed.data.currentPassword, owner.passwordHash)) {
        return res.status(403).json({ error: 'Current password is incorrect.' });
      }

      const nextUsername = parsed.data.newUsername ? parsed.data.newUsername.toLowerCase() : owner.username;
      if (nextUsername !== owner.username) {
        const dup = await db
          .select({ id: ownerAccounts.id })
          .from(ownerAccounts)
          .where(and(eq(ownerAccounts.username, nextUsername), ne(ownerAccounts.id, owner.id)))
          .limit(1);
        if (dup.length > 0) {
          return res.status(409).json({ error: 'That username is already taken.' });
        }
      }

      const [updated] = await db
        .update(ownerAccounts)
        .set({
          username: nextUsername,
          passwordHash: parsed.data.newPassword ? hashPassword(parsed.data.newPassword) : owner.passwordHash,
          mustChangePassword: parsed.data.newPassword ? false : owner.mustChangePassword,
          updatedAt: new Date(),
        })
        .where(eq(ownerAccounts.id, owner.id))
        .returning();

      await writeOwnerAudit({
        businessId: req.owner!.businessId,
        username: updated.username,
        action: 'OWNER_CREDENTIALS_UPDATED',
        resourceType: 'owner_account',
        resourceId: String(updated.id),
        details: `Updated ${parsed.data.newUsername ? 'username ' : ''}${parsed.data.newPassword ? 'password' : ''}`.trim(),
        req,
      });

      const token = signSessionToken({
        uid: `owner_${updated.id}`,
        email: `${updated.username}@owner.vyapaaros`,
        role: 'platform_owner',
        ownerId: updated.id,
        username: updated.username,
      });

      return res.json({
        token,
        owner: {
          id: updated.id,
          username: updated.username,
          fullName: updated.fullName,
          mustChangePassword: updated.mustChangePassword,
        },
        message: 'Owner credentials updated securely.',
      });
    } catch (err) {
      console.error('Owner credential update failed:', err);
      return res.status(500).json({ error: 'Could not update credentials.' });
    }
  });

  // Owner Dashboard Metrics & Revenue Charts
  router.get('/dashboard', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const businessId = req.owner!.businessId;
    try {
      const [allOrders, allPayments, allProducts, allCustomers, bizRows] = await Promise.all([
        db.select().from(orders).where(eq(orders.businessId, businessId)).orderBy(desc(orders.createdAt)),
        db.select().from(upiPayments).where(eq(upiPayments.businessId, businessId)).orderBy(desc(upiPayments.createdAt)),
        db.select().from(products).where(and(eq(products.businessId, businessId), eq(products.isActive, true))),
        db.select().from(customers).where(eq(customers.businessId, businessId)),
        db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1),
      ]);

      const activeOrders = allOrders.filter((o) => o.status !== 'cancelled');
      const totalWebsiteSalesInr = activeOrders.reduce((s, o) => s + Number(o.totalInr || 0), 0);

      const paidPayments = allPayments.filter((p) => p.paymentStatus === 'paid');
      const pendingPayments = allPayments.filter((p) => p.paymentStatus === 'pending');
      const failedPayments = allPayments.filter((p) => p.paymentStatus === 'failed');
      const refundedPayments = allPayments.filter((p) => p.paymentStatus === 'refunded');

      const now = Date.now();
      const oneDayAgo = now - 24 * 60 * 60 * 1000;
      const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
      const oneYearAgo = now - 365 * 24 * 60 * 60 * 1000;

      const dailyRevenueInr = activeOrders
        .filter((o) => new Date(o.createdAt).getTime() >= oneDayAgo)
        .reduce((s, o) => s + Number(o.totalInr || 0), 0);
      const monthlyRevenueInr = activeOrders
        .filter((o) => new Date(o.createdAt).getTime() >= thirtyDaysAgo)
        .reduce((s, o) => s + Number(o.totalInr || 0), 0);
      const annualRevenueInr = activeOrders
        .filter((o) => new Date(o.createdAt).getTime() >= oneYearAgo)
        .reduce((s, o) => s + Number(o.totalInr || 0), 0);

      // 7-day chart series
      const dailyMap = new Map<string, { label: string; revenue: number; orders: number }>();
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now - i * 24 * 60 * 60 * 1000);
        const key = d.toISOString().slice(0, 10);
        dailyMap.set(key, {
          label: d.toLocaleDateString('en-IN', { weekday: 'short' }),
          revenue: 0,
          orders: 0,
        });
      }
      for (const ord of activeOrders) {
        const b = dailyMap.get(new Date(ord.createdAt).toISOString().slice(0, 10));
        if (b) {
          b.revenue += Number(ord.totalInr || 0);
          b.orders += 1;
        }
      }

      // 6-month chart series
      const monthlyMap = new Map<string, { label: string; revenue: number; orders: number }>();
      for (let i = 5; i >= 0; i--) {
        const d = new Date();
        d.setMonth(d.getMonth() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        monthlyMap.set(key, {
          label: d.toLocaleDateString('en-IN', { month: 'short' }),
          revenue: 0,
          orders: 0,
        });
      }
      for (const ord of activeOrders) {
        const d = new Date(ord.createdAt);
        const b = monthlyMap.get(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
        if (b) {
          b.revenue += Number(ord.totalInr || 0);
          b.orders += 1;
        }
      }

      const paymentByOrder = new Map(allPayments.map((p) => [p.orderId, p]));
      const recentTransactions = allOrders.slice(0, 10).map((ord) => {
        const p = paymentByOrder.get(ord.id);
        return {
          id: ord.id,
          orderNumber: ord.orderNumber,
          customerName: ord.customerName,
          customerPhone: ord.customerPhone,
          totalInr: ord.totalInr,
          orderStatus: ord.status,
          paymentStatus: p?.paymentStatus || ord.paymentStatus,
          utrReference: p?.utrReference || p?.customerSubmittedUtr || '',
          merchantUpiId: p?.merchantUpiId || bizRows[0]?.merchantUpiId || DEFAULT_MERCHANT_UPI_ID,
          createdAt: ord.createdAt,
        };
      });

      return res.json({
        merchantUpiId: bizRows[0]?.merchantUpiId || DEFAULT_MERCHANT_UPI_ID,
        business: bizRows[0] || null,
        metrics: {
          totalWebsiteSalesInr,
          totalReceivedPaymentsInr: paidPayments.reduce((s, p) => s + Number(p.amountInr || 0), 0),
          receivedCount: paidPayments.length,
          pendingPaymentsInr: pendingPayments.reduce((s, p) => s + Number(p.amountInr || 0), 0),
          pendingCount: pendingPayments.length,
          failedPaymentsInr: failedPayments.reduce((s, p) => s + Number(p.amountInr || 0), 0),
          failedCount: failedPayments.length,
          refundedPaymentsInr: refundedPayments.reduce((s, p) => s + Number(p.amountInr || 0), 0),
          refundedCount: refundedPayments.length,
          totalCustomers: allCustomers.length,
          totalOrders: allOrders.length,
          totalProducts: allProducts.length,
          dailyRevenueInr,
          monthlyRevenueInr,
          annualRevenueInr,
        },
        dailySeries: Array.from(dailyMap.values()),
        monthlySeries: Array.from(monthlyMap.values()),
        recentTransactions,
      });
    } catch (err) {
      console.error('Owner dashboard error:', err);
      return res.status(500).json({ error: 'Could not load owner dashboard.' });
    }
  });

  // Owner Payment Management & Verification
  router.get('/payments', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const businessId = req.owner!.businessId;
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    try {
      const conditions = [eq(upiPayments.businessId, businessId)];
      if (statusFilter && statusFilter !== 'all') {
        conditions.push(eq(upiPayments.paymentStatus, statusFilter));
      }

      const [payments, items] = await Promise.all([
        db
          .select()
          .from(upiPayments)
          .where(and(...conditions))
          .orderBy(desc(upiPayments.createdAt)),
        db.select().from(orderItems).where(eq(orderItems.businessId, businessId)),
      ]);

      const itemsByOrder = new Map<number, typeof items>();
      for (const it of items) {
        const list = itemsByOrder.get(it.orderId) || [];
        list.push(it);
        itemsByOrder.set(it.orderId, list);
      }

      const enriched = payments.map((p) => ({
        ...p,
        productsSummary: (itemsByOrder.get(p.orderId) || [])
          .map((it) => `${it.productName} × ${it.quantity}`)
          .join(', '),
      }));

      return res.json({ payments: enriched });
    } catch (err) {
      console.error('Owner payments list error:', err);
      return res.status(500).json({ error: 'Could not load UPI payments.' });
    }
  });

  router.post('/payments/:id/verify', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const paymentId = parseId(req.params.id);
    if (!paymentId) return res.status(400).json({ error: 'Invalid payment ID.' });

    const schema = z.object({
      action: z.enum(['mark_paid', 'mark_failed']),
      utrReference: z.string().trim().max(40).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid verification payload.' });

    try {
      const updated = await db.transaction(async (tx) => {
        const [payment] = await tx
          .select()
          .from(upiPayments)
          .where(and(eq(upiPayments.id, paymentId), eq(upiPayments.businessId, req.owner!.businessId)))
          .limit(1);

        if (!payment) throw new Error('NOT_FOUND');
        if (payment.paymentStatus === 'paid' || payment.paymentStatus === 'refunded') {
          throw new Error('DUPLICATE_CONFIRMATION');
        }

        if (parsed.data.action === 'mark_paid') {
          const finalUtr = (parsed.data.utrReference || payment.customerSubmittedUtr || '').trim().toUpperCase();
          if (finalUtr.length < 6) {
            throw new Error('UTR_REQUIRED');
          }

          // Prevent reusing the same UTR across different paid orders
          const duplicateUtr = await tx
            .select({ id: upiPayments.id })
            .from(upiPayments)
            .where(
              and(
                eq(upiPayments.utrReference, finalUtr),
                eq(upiPayments.paymentStatus, 'paid'),
                ne(upiPayments.id, payment.id),
              ),
            )
            .limit(1);
          if (duplicateUtr.length > 0) {
            throw new Error('DUPLICATE_UTR');
          }

          const [row] = await tx
            .update(upiPayments)
            .set({
              paymentStatus: 'paid',
              utrReference: finalUtr,
              verificationMethod: 'manual_owner_reconciliation',
              verifiedBy: req.owner!.username,
              verifiedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(upiPayments.id, payment.id))
            .returning();

          const [ord] = await tx.select().from(orders).where(eq(orders.id, payment.orderId)).limit(1);
          if (ord) {
            const nextOrderStatus = ord.status === 'pending' ? 'confirmed' : ord.status;
            await tx
              .update(orders)
              .set({
                paymentStatus: 'paid',
                status: nextOrderStatus,
                updatedAt: new Date(),
              })
              .where(eq(orders.id, ord.id));

            const existingCo = await tx
              .select({ id: customerOrders.id })
              .from(customerOrders)
              .where(eq(customerOrders.orderId, ord.id))
              .limit(1);

            if (existingCo.length > 0) {
              await tx
                .update(customerOrders)
                .set({ paymentStatus: 'paid', orderStatus: nextOrderStatus })
                .where(eq(customerOrders.orderId, ord.id));
            }

            if (ord.customerId) {
              const [cust] = await tx.select().from(customers).where(eq(customers.id, ord.customerId)).limit(1);
              if (cust) {
                const nextTotal = cust.totalSpentInr + ord.totalInr;
                const nextCount = existingCo.length > 0 ? cust.ordersCount : cust.ordersCount + 1;
                await tx
                  .update(customers)
                  .set({
                    totalSpentInr: nextTotal,
                    ordersCount: nextCount,
                    segment: nextTotal >= 50000 ? 'VIP' : nextCount >= 2 ? 'Repeat' : cust.segment,
                    updatedAt: new Date(),
                  })
                  .where(eq(customers.id, cust.id));
              }
            }
          }

          return row;
        } else {
          const [row] = await tx
            .update(upiPayments)
            .set({
              paymentStatus: 'failed',
              verificationMethod: 'manual_owner_reconciliation',
              verifiedBy: req.owner!.username,
              verifiedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(upiPayments.id, payment.id))
            .returning();

          await tx
            .update(orders)
            .set({ paymentStatus: 'failed', updatedAt: new Date() })
            .where(eq(orders.id, payment.orderId));

          await tx
            .update(customerOrders)
            .set({ paymentStatus: 'failed' })
            .where(eq(customerOrders.orderId, payment.orderId));

          return row;
        }
      });

      await writeOwnerAudit({
        businessId: req.owner!.businessId,
        username: req.owner!.username,
        action: parsed.data.action === 'mark_paid' ? 'VERIFY_UPI_PAYMENT_PAID' : 'MARK_UPI_PAYMENT_FAILED',
        resourceType: 'upi_payment',
        resourceId: String(paymentId),
        details: `Order ${updated.orderNumber} · Ref ${updated.utrReference || 'none'}`,
        req,
      });

      return res.json({ payment: updated });
    } catch (err: any) {
      if (err?.message === 'NOT_FOUND') return res.status(404).json({ error: 'Payment record not found.' });
      if (err?.message === 'DUPLICATE_CONFIRMATION') {
        return res.status(409).json({ error: 'Payment is already verified or refunded. Duplicate confirmation blocked.' });
      }
      if (err?.message === 'UTR_REQUIRED') {
        return res.status(400).json({ error: 'A valid bank UTR / UPI transaction reference (6+ chars) is required to confirm payment.' });
      }
      if (err?.message === 'DUPLICATE_UTR') {
        return res.status(409).json({ error: 'This UTR reference is already assigned to another paid order.' });
      }
      console.error('Payment verify error:', err);
      return res.status(500).json({ error: 'Could not verify payment.' });
    }
  });

  router.post('/payments/:id/refund', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const paymentId = parseId(req.params.id);
    if (!paymentId) return res.status(400).json({ error: 'Invalid payment ID.' });
    const schema = z.object({ refundNote: z.string().trim().min(3).max(300) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Provide a reason/reference for the refund.' });

    try {
      const updated = await db.transaction(async (tx) => {
        const [payment] = await tx
          .select()
          .from(upiPayments)
          .where(and(eq(upiPayments.id, paymentId), eq(upiPayments.businessId, req.owner!.businessId)))
          .limit(1);
        if (!payment) throw new Error('NOT_FOUND');
        if (payment.paymentStatus !== 'paid') throw new Error('NOT_PAID');

        const [row] = await tx
          .update(upiPayments)
          .set({
            paymentStatus: 'refunded',
            refundedAt: new Date(),
            refundNote: parsed.data.refundNote,
            updatedAt: new Date(),
          })
          .where(eq(upiPayments.id, payment.id))
          .returning();

        await tx
          .update(orders)
          .set({ paymentStatus: 'refunded', updatedAt: new Date() })
          .where(eq(orders.id, payment.orderId));

        await tx
          .update(customerOrders)
          .set({ paymentStatus: 'refunded' })
          .where(eq(customerOrders.orderId, payment.orderId));

        const [ord] = await tx.select().from(orders).where(eq(orders.id, payment.orderId)).limit(1);
        if (ord?.customerId) {
          await tx
            .update(customers)
            .set({
              totalSpentInr: sql`GREATEST(0, ${customers.totalSpentInr} - ${payment.amountInr})`,
              updatedAt: new Date(),
            })
            .where(eq(customers.id, ord.customerId));
        }

        return row;
      });

      await writeOwnerAudit({
        businessId: req.owner!.businessId,
        username: req.owner!.username,
        action: 'REFUND_UPI_PAYMENT',
        resourceType: 'upi_payment',
        resourceId: String(paymentId),
        details: `${updated.orderNumber} — ${parsed.data.refundNote}`,
        req,
      });

      return res.json({ payment: updated });
    } catch (err: any) {
      if (err?.message === 'NOT_FOUND') return res.status(404).json({ error: 'Payment not found.' });
      if (err?.message === 'NOT_PAID') {
        return res.status(400).json({ error: 'Only verified paid transactions can be refunded.' });
      }
      console.error('Refund error:', err);
      return res.status(500).json({ error: 'Could not process refund.' });
    }
  });

  // Owner Product Management (reflects live on customer website)
  router.get('/products', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const list = await db
      .select()
      .from(products)
      .where(and(eq(products.businessId, req.owner!.businessId), eq(products.isActive, true)))
      .orderBy(desc(products.updatedAt));
    return res.json({ products: list });
  });

  router.post('/products', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const schema = z.object({
      sku: z.string().trim().min(2).max(60),
      name: z.string().trim().min(2).max(160),
      category: z.string().trim().min(2).max(60),
      description: z.string().trim().max(2000).optional(),
      priceInr: z.number().nonnegative(),
      stockQuantity: z.number().int().min(0),
      lowStockThreshold: z.number().int().min(0).default(5),
      imageUrl: z.string().optional(),
      isAvailableOnStorefront: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !isSafeImageUrl(parsed.data.imageUrl)) {
      return res.status(400).json({ error: 'Invalid product fields or image.' });
    }

    try {
      const [created] = await db
        .insert(products)
        .values({
          businessId: req.owner!.businessId,
          sku: parsed.data.sku,
          name: parsed.data.name,
          category: parsed.data.category,
          description: parsed.data.description || '',
          priceInr: parsed.data.priceInr,
          stockQuantity: parsed.data.stockQuantity,
          lowStockThreshold: parsed.data.lowStockThreshold,
          imageUrl: parsed.data.imageUrl || '',
          isAvailableOnStorefront: parsed.data.isAvailableOnStorefront,
        })
        .returning();

      await writeOwnerAudit({
        businessId: req.owner!.businessId,
        username: req.owner!.username,
        action: 'OWNER_CREATE_PRODUCT',
        resourceType: 'product',
        resourceId: String(created.id),
        details: `${created.sku} — ${created.name}`,
        req,
      });

      return res.status(201).json({ product: created });
    } catch (err) {
      console.error('Owner create product error:', err);
      return res.status(500).json({ error: 'Could not add product.' });
    }
  });

  router.patch('/products/:id', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const productId = parseId(req.params.id);
    if (!productId) return res.status(400).json({ error: 'Invalid product ID.' });

    const schema = z.object({
      sku: z.string().trim().min(2).max(60).optional(),
      name: z.string().trim().min(2).max(160).optional(),
      category: z.string().trim().min(2).max(60).optional(),
      description: z.string().trim().max(2000).optional(),
      priceInr: z.number().nonnegative().optional(),
      stockQuantity: z.number().int().min(0).optional(),
      imageUrl: z.string().optional(),
      isAvailableOnStorefront: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !isSafeImageUrl(parsed.data.imageUrl)) {
      return res.status(400).json({ error: 'Invalid product update.' });
    }

    try {
      const updated = await db
        .update(products)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(and(eq(products.id, productId), eq(products.businessId, req.owner!.businessId)))
        .returning();
      if (updated.length === 0) return res.status(404).json({ error: 'Product not found.' });

      await writeOwnerAudit({
        businessId: req.owner!.businessId,
        username: req.owner!.username,
        action: 'OWNER_UPDATE_PRODUCT',
        resourceType: 'product',
        resourceId: String(productId),
        details: `${updated[0].name} (Storefront: ${updated[0].isAvailableOnStorefront ? 'Available' : 'Hidden'})`,
        req,
      });
      return res.json({ product: updated[0] });
    } catch (err) {
      console.error('Owner update product error:', err);
      return res.status(500).json({ error: 'Could not update product.' });
    }
  });

  router.delete('/products/:id', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const productId = parseId(req.params.id);
    if (!productId) return res.status(400).json({ error: 'Invalid product ID.' });

    const updated = await db
      .update(products)
      .set({ isActive: false, isAvailableOnStorefront: false, updatedAt: new Date() })
      .where(and(eq(products.id, productId), eq(products.businessId, req.owner!.businessId)))
      .returning();
    if (updated.length === 0) return res.status(404).json({ error: 'Product not found.' });

    await writeOwnerAudit({
      businessId: req.owner!.businessId,
      username: req.owner!.username,
      action: 'OWNER_DELETE_PRODUCT',
      resourceType: 'product',
      resourceId: String(productId),
      details: updated[0].name,
      req,
    });
    return res.json({ deleted: true });
  });

  // Owner Order Management
  router.get('/orders', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const businessId = req.owner!.businessId;
    const [orderList, itemsList, paymentList] = await Promise.all([
      db.select().from(orders).where(eq(orders.businessId, businessId)).orderBy(desc(orders.createdAt)),
      db.select().from(orderItems).where(eq(orderItems.businessId, businessId)),
      db.select().from(upiPayments).where(eq(upiPayments.businessId, businessId)),
    ]);

    const itemsByOrder = new Map<number, typeof itemsList>();
    for (const it of itemsList) {
      const arr = itemsByOrder.get(it.orderId) || [];
      arr.push(it);
      itemsByOrder.set(it.orderId, arr);
    }
    const payByOrder = new Map(paymentList.map((p) => [p.orderId, p]));

    return res.json({
      orders: orderList.map((o) => ({
        ...o,
        items: itemsByOrder.get(o.id) || [],
        upiPayment: payByOrder.get(o.id) || null,
      })),
    });
  });

  router.patch('/orders/:id', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const orderId = parseId(req.params.id);
    if (!orderId) return res.status(400).json({ error: 'Invalid order ID.' });

    const schema = z.object({
      status: z.enum(['pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled']).optional(),
      deliveryPartner: z.string().trim().max(80).optional(),
      trackingCode: z.string().trim().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid order update.' });

    try {
      const updated = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(orders)
          .where(and(eq(orders.id, orderId), eq(orders.businessId, req.owner!.businessId)))
          .limit(1);
        if (!existing) throw new Error('NOT_FOUND');

        const isCancelling = parsed.data.status === 'cancelled' && existing.status !== 'cancelled';
        if (isCancelling) {
          const items = await tx
            .select()
            .from(orderItems)
            .where(and(eq(orderItems.orderId, existing.id), eq(orderItems.businessId, req.owner!.businessId)));
          for (const it of items) {
            const [prod] = await tx.select().from(products).where(eq(products.id, it.productId)).limit(1);
            if (prod) {
              const restored = prod.stockQuantity + it.quantity;
              await tx
                .update(products)
                .set({ stockQuantity: restored, updatedAt: new Date() })
                .where(eq(products.id, prod.id));
              await tx.insert(inventoryLogs).values({
                businessId: req.owner!.businessId,
                productId: prod.id,
                changeType: 'return',
                quantityDelta: it.quantity,
                previousStock: prod.stockQuantity,
                newStock: restored,
                referenceNote: `Owner Cancelled ${existing.orderNumber}`,
                createdByUid: `owner:${req.owner!.username}`,
              });
            }
          }
        }

        const [row] = await tx
          .update(orders)
          .set({ ...parsed.data, updatedAt: new Date() })
          .where(eq(orders.id, existing.id))
          .returning();

        if (parsed.data.status) {
          await tx
            .update(customerOrders)
            .set({ orderStatus: row.status })
            .where(eq(customerOrders.orderId, existing.id));
        }
        return row;
      });

      await writeOwnerAudit({
        businessId: req.owner!.businessId,
        username: req.owner!.username,
        action: 'OWNER_UPDATE_ORDER',
        resourceType: 'order',
        resourceId: String(orderId),
        details: `${updated.orderNumber} -> ${updated.status}`,
        req,
      });

      return res.json({ order: updated });
    } catch (err: any) {
      if (err?.message === 'NOT_FOUND') return res.status(404).json({ error: 'Order not found.' });
      console.error('Owner update order error:', err);
      return res.status(500).json({ error: 'Could not update order.' });
    }
  });

  // Owner Security: Login History & Activity Audit Logs
  router.get('/security', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const [loginHistory, activityLogs] = await Promise.all([
      db.select().from(ownerLoginHistory).orderBy(desc(ownerLoginHistory.createdAt)).limit(50),
      db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.businessId, req.owner!.businessId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(80),
    ]);
    return res.json({ loginHistory, activityLogs });
  });

  // ============================================================================
  // OWNER CUSTOMER MANAGEMENT (KPIs, SEARCH, FILTERS, DETAIL, BLOCK, CSV, DELETE)
  // ============================================================================
  const filterOwnerCustomers = (
    rows: Array<typeof customers.$inferSelect>,
    query: Record<string, unknown>,
  ) => {
    const q = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';
    const status = typeof query.status === 'string' ? query.status.trim().toLowerCase() : 'all';
    const regPeriod = typeof query.regPeriod === 'string' ? query.regPeriod.trim() : 'all';
    const activity = typeof query.activity === 'string' ? query.activity.trim() : 'all';

    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    return rows.filter((c) => {
      if (status !== 'all' && c.accountStatus !== status) return false;

      if (q) {
        const hay = [
          c.customerCode || `CUST-${String(c.id).padStart(5, '0')}`,
          c.name,
          c.googleEmail || '',
          c.email || '',
          c.phone || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      const regTime = new Date(c.createdAt).getTime();
      if (regPeriod === 'today' && regTime < startOfToday.getTime()) return false;
      if (regPeriod === '7d' && regTime < now - 7 * 24 * 60 * 60 * 1000) return false;
      if (regPeriod === '30d' && regTime < now - 30 * 24 * 60 * 60 * 1000) return false;

      const lastLoginTime = c.lastLoginAt ? new Date(c.lastLoginAt).getTime() : 0;
      if (activity === 'active_24h' && lastLoginTime < now - 24 * 60 * 60 * 1000) return false;
      if (activity === 'active_7d' && lastLoginTime < now - 7 * 24 * 60 * 60 * 1000) return false;
      if (activity === 'inactive_30d' && lastLoginTime >= now - 30 * 24 * 60 * 60 * 1000) {
        return false;
      }
      return true;
    });
  };

  router.get('/customers', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const businessId = req.owner!.businessId;
    try {
      const now = new Date();
      const [allCustomers, activeSessions, recentHistory] = await Promise.all([
        db
          .select()
          .from(customers)
          .where(eq(customers.businessId, businessId))
          .orderBy(desc(customers.lastLoginAt), desc(customers.createdAt)),
        db
          .select({ customerId: customerSessions.customerId })
          .from(customerSessions)
          .where(
            and(
              eq(customerSessions.businessId, businessId),
              isNull(customerSessions.revokedAt),
              gt(customerSessions.expiresAt, now),
            ),
          ),
        db
          .select()
          .from(customerLoginHistory)
          .where(eq(customerLoginHistory.businessId, businessId))
          .orderBy(desc(customerLoginHistory.createdAt))
          .limit(60),
      ]);

      const activeSessionIds = new Set(activeSessions.map((s) => s.customerId));
      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;

      const googleRegistered = allCustomers.filter((c) => Boolean(c.googleSubjectId || c.googleEmail));
      const currentlyActive = allCustomers.filter(
        (c) =>
          c.accountStatus === 'active' &&
          (activeSessionIds.has(c.id) ||
            (c.lastLoginAt ? new Date(c.lastLoginAt).getTime() >= oneDayAgo : false)),
      );
      const newCustomers = allCustomers.filter(
        (c) => new Date(c.createdAt).getTime() >= sevenDaysAgo,
      );
      const blockedCustomers = allCustomers.filter((c) => c.accountStatus === 'blocked');
      const totalLogins = allCustomers.reduce((sum, c) => sum + Number(c.loginCount || 0), 0);

      const filtered = filterOwnerCustomers(allCustomers, req.query).map((c) => ({
        id: c.id,
        customerCode: c.customerCode || `CUST-${String(c.id).padStart(5, '0')}`,
        name: c.name,
        googleEmail: c.googleEmail || c.email || '',
        profilePictureUrl: c.profilePictureUrl || '',
        phone: c.phone || '',
        accountStatus: c.accountStatus || 'active',
        authProvider: c.authProvider || 'google',
        loginCount: c.loginCount || 0,
        ordersCount: c.ordersCount || 0,
        totalSpentInr: Number(c.totalSpentInr || 0),
        createdAt: c.createdAt,
        lastLoginAt: c.lastLoginAt,
        lastOrderAt: c.lastOrderAt,
        hasActiveSession: activeSessionIds.has(c.id),
      }));

      const customerNameById = new Map(allCustomers.map((c) => [c.id, c]));

      return res.json({
        summary: {
          totalRegisteredCustomers: googleRegistered.length,
          currentlyActiveCustomers: currentlyActive.length,
          newCustomers: newCustomers.length,
          totalCustomerAccounts: allCustomers.length,
          blockedCustomers: blockedCustomers.length,
          totalLogins,
        },
        customers: filtered,
        loginHistory: recentHistory.map((h) => {
          const cust = customerNameById.get(h.customerId);
          return {
            id: h.id,
            customerId: h.customerId,
            customerCode: cust?.customerCode || `CUST-${String(h.customerId).padStart(5, '0')}`,
            customerName: cust?.name || h.googleEmail,
            googleEmail: h.googleEmail,
            eventType: h.eventType,
            ipAddress: h.ipAddress,
            createdAt: h.createdAt,
          };
        }),
      });
    } catch (err) {
      console.error('Owner list customers error:', err);
      return res.status(500).json({ error: 'Could not load customer management data.' });
    }
  });

  // Safe CSV Export (registered before /customers/:id)
  router.get('/customers/export', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const businessId = req.owner!.businessId;
    try {
      const allCustomers = await db
        .select()
        .from(customers)
        .where(eq(customers.businessId, businessId))
        .orderBy(desc(customers.createdAt));
      const rows = filterOwnerCustomers(allCustomers, req.query);

      const escapeCsvCell = (raw: unknown): string => {
        const str = raw === null || raw === undefined ? '' : String(raw);
        const trimmedStart = str.replace(/^\s+/, '');
        const neutralized = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${str}` : str;
        return `"${neutralized.replace(/"/g, '""')}"`;
      };

      const headers = [
        'Customer ID',
        'Full Name',
        'Google Email',
        'Phone',
        'Registration Date',
        'Last Login',
        'Login Count',
        'Total Orders',
        'Total Spent (INR)',
        'Last Order Date',
        'Account Status',
      ];

      const lines = [
        headers.map(escapeCsvCell).join(','),
        ...rows.map((c) =>
          [
            c.customerCode || `CUST-${String(c.id).padStart(5, '0')}`,
            c.name,
            c.googleEmail || c.email || '',
            c.phone || '',
            c.createdAt ? new Date(c.createdAt).toISOString() : '',
            c.lastLoginAt ? new Date(c.lastLoginAt).toISOString() : '',
            c.loginCount || 0,
            c.ordersCount || 0,
            Number(c.totalSpentInr || 0).toFixed(2),
            c.lastOrderAt ? new Date(c.lastOrderAt).toISOString() : '',
            c.accountStatus || 'active',
          ]
            .map(escapeCsvCell)
            .join(','),
        ),
      ];

      await writeOwnerAudit({
        businessId,
        username: req.owner!.username,
        action: 'OWNER_EXPORT_CUSTOMERS_CSV',
        resourceType: 'customer',
        details: `Exported ${rows.length} customer records`,
        req,
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="vyapaaros-customers.csv"');
      return res.send(lines.join('\r\n'));
    } catch (err) {
      console.error('Owner customer CSV export error:', err);
      return res.status(500).json({ error: 'Could not export customer list.' });
    }
  });

  // Customer Details (Info, Login History, Order & Payment History)
  router.get('/customers/:id', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const customerId = parseId(req.params.id);
    if (!customerId) return res.status(400).json({ error: 'Invalid customer ID.' });

    try {
      const [cust] = await db
        .select()
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.businessId, req.owner!.businessId)))
        .limit(1);
      if (!cust) return res.status(404).json({ error: 'Customer not found.' });

      const [statusRows, loginHistoryRows, custOrders] = await Promise.all([
        db
          .select()
          .from(customerAccountStatus)
          .where(eq(customerAccountStatus.customerId, customerId))
          .limit(1),
        db
          .select()
          .from(customerLoginHistory)
          .where(eq(customerLoginHistory.customerId, customerId))
          .orderBy(desc(customerLoginHistory.createdAt))
          .limit(100),
        db
          .select()
          .from(orders)
          .where(and(eq(orders.customerId, customerId), eq(orders.businessId, req.owner!.businessId)))
          .orderBy(desc(orders.createdAt)),
      ]);

      const orderIds = custOrders.map((o) => o.id);
      const [itemsList, paymentsList] =
        orderIds.length > 0
          ? await Promise.all([
              db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
              db.select().from(upiPayments).where(inArray(upiPayments.orderId, orderIds)),
            ])
          : [[], []];

      const itemsByOrder = new Map<number, typeof itemsList>();
      for (const it of itemsList) {
        const list = itemsByOrder.get(it.orderId) || [];
        list.push(it);
        itemsByOrder.set(it.orderId, list);
      }
      const payByOrder = new Map(paymentsList.map((p) => [p.orderId, p]));

      return res.json({
        customer: {
          ...cust,
          customerCode: cust.customerCode || `CUST-${String(cust.id).padStart(5, '0')}`,
          googleEmail: cust.googleEmail || cust.email || '',
        },
        accountStatus: statusRows[0] || null,
        loginHistory: loginHistoryRows,
        orders: custOrders.map((ord) => {
          const p = payByOrder.get(ord.id);
          return {
            id: ord.id,
            orderNumber: ord.orderNumber,
            status: ord.status,
            paymentStatus: p?.paymentStatus || ord.paymentStatus,
            utrReference: p?.utrReference || p?.customerSubmittedUtr || '',
            totalInr: ord.totalInr,
            createdAt: ord.createdAt,
            items: itemsByOrder.get(ord.id) || [],
          };
        }),
      });
    } catch (err) {
      console.error('Owner customer detail error:', err);
      return res.status(500).json({ error: 'Could not load customer details.' });
    }
  });

  // Owner Block / Unblock Customer (revokes all active sessions immediately when blocked)
  router.patch('/customers/:id/status', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const customerId = parseId(req.params.id);
    if (!customerId) return res.status(400).json({ error: 'Invalid customer ID.' });

    const schema = z.object({
      status: z.enum(['active', 'blocked']),
      reason: z.string().trim().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid customer status.' });

    try {
      const updated = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(customers)
          .where(and(eq(customers.id, customerId), eq(customers.businessId, req.owner!.businessId)))
          .limit(1);
        if (!existing) throw new Error('NOT_FOUND');

        const now = new Date();
        const [row] = await tx
          .update(customers)
          .set({ accountStatus: parsed.data.status, updatedAt: now })
          .where(eq(customers.id, customerId))
          .returning();

        const [existingStatus] = await tx
          .select()
          .from(customerAccountStatus)
          .where(eq(customerAccountStatus.customerId, customerId))
          .limit(1);

        const defaultReason =
          parsed.data.reason ||
          (parsed.data.status === 'blocked'
            ? 'Blocked by store owner'
            : 'Reactivated by store owner');

        if (existingStatus) {
          await tx
            .update(customerAccountStatus)
            .set({
              status: parsed.data.status,
              reason: defaultReason,
              updatedBy: `owner:${req.owner!.username}`,
              updatedAt: now,
            })
            .where(eq(customerAccountStatus.id, existingStatus.id));
        } else {
          await tx.insert(customerAccountStatus).values({
            customerId,
            businessId: req.owner!.businessId,
            status: parsed.data.status,
            reason: defaultReason,
            updatedBy: `owner:${req.owner!.username}`,
            updatedAt: now,
          });
        }

        if (parsed.data.status === 'blocked') {
          await tx
            .update(customerSessions)
            .set({ revokedAt: now })
            .where(and(eq(customerSessions.customerId, customerId), isNull(customerSessions.revokedAt)));
        }

        return row;
      });

      await writeOwnerAudit({
        businessId: req.owner!.businessId,
        username: req.owner!.username,
        action:
          parsed.data.status === 'blocked'
            ? 'OWNER_BLOCK_CUSTOMER'
            : 'OWNER_UNBLOCK_CUSTOMER',
        resourceType: 'customer',
        resourceId: String(customerId),
        details: `${updated.customerCode || customerId} (${updated.googleEmail || updated.name}) -> ${parsed.data.status}`,
        req,
      });

      return res.json({ customer: updated });
    } catch (err: any) {
      if (err?.message === 'NOT_FOUND') return res.status(404).json({ error: 'Customer not found.' });
      console.error('Owner update customer status error:', err);
      return res.status(500).json({ error: 'Could not update customer status.' });
    }
  });

  // Owner Delete Customer Account (retains financial order/payment ledger safely)
  router.delete('/customers/:id', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const customerId = parseId(req.params.id);
    if (!customerId) return res.status(400).json({ error: 'Invalid customer ID.' });

    try {
      const deleted = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(customers)
          .where(and(eq(customers.id, customerId), eq(customers.businessId, req.owner!.businessId)))
          .limit(1);
        if (!existing) throw new Error('NOT_FOUND');

        await tx
          .update(orders)
          .set({ customerId: null, customerEmail: '' })
          .where(eq(orders.customerId, customerId));

        await tx
          .update(whatsappNotifications)
          .set({ customerId: null })
          .where(eq(whatsappNotifications.customerId, customerId));

        await tx.delete(customers).where(eq(customers.id, customerId));
        return existing;
      });

      await writeOwnerAudit({
        businessId: req.owner!.businessId,
        username: req.owner!.username,
        action: 'OWNER_DELETE_CUSTOMER',
        resourceType: 'customer',
        resourceId: String(customerId),
        details: `Deleted customer ${deleted.customerCode || customerId} (${deleted.googleEmail || deleted.name})`,
        req,
      });

      return res.json({ deleted: true });
    } catch (err: any) {
      if (err?.message === 'NOT_FOUND') return res.status(404).json({ error: 'Customer not found.' });
      console.error('Owner delete customer error:', err);
      return res.status(500).json({ error: 'Could not delete customer account.' });
    }
  });

  // Owner Portal: Non-invasive Customer Device Activity & Cross-Device Summary
  router.get('/devices', requireOwnerPortalAuth, async (req: OwnerAuthRequest, res: Response) => {
    const businessId = req.owner!.businessId;
    const deviceFilter = typeof req.query.deviceType === 'string' ? req.query.deviceType.trim() : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    try {
      const [allCustomers, historyRows] = await Promise.all([
        db
          .select()
          .from(customers)
          .where(eq(customers.businessId, businessId))
          .orderBy(desc(customers.lastLoginAt), desc(customers.createdAt)),
        db
          .select()
          .from(customerLoginHistory)
          .where(eq(customerLoginHistory.businessId, businessId))
          .orderBy(desc(customerLoginHistory.createdAt))
          .limit(300),
      ]);

      const customerMap = new Map(allCustomers.map((c) => [c.id, c]));

      const perCustomerDevices = new Map<
        number,
        Map<string, { deviceType: string; osName: string; browserName: string; lastSeenAt: Date; count: number }>
      >();
      const lastDeviceByCust = new Map<number, { deviceType: string; osName: string; browserName: string; createdAt: Date }>();

      for (const h of historyRows) {
        if (!lastDeviceByCust.has(h.customerId)) {
          lastDeviceByCust.set(h.customerId, {
            deviceType: h.deviceType || 'Desktop',
            osName: h.osName || 'Unknown',
            browserName: h.browserName || 'Unknown',
            createdAt: h.createdAt,
          });
        }
        const devKey = `${h.deviceType || 'Desktop'}|${h.osName || 'Unknown'}|${h.browserName || 'Unknown'}`;
        let custMap = perCustomerDevices.get(h.customerId);
        if (!custMap) {
          custMap = new Map();
          perCustomerDevices.set(h.customerId, custMap);
        }
        const existing = custMap.get(devKey);
        if (!existing) {
          custMap.set(devKey, {
            deviceType: h.deviceType || 'Desktop',
            osName: h.osName || 'Unknown',
            browserName: h.browserName || 'Unknown',
            lastSeenAt: h.createdAt,
            count: 1,
          });
        } else {
          existing.count += 1;
          if (new Date(h.createdAt).getTime() > new Date(existing.lastSeenAt).getTime()) {
            existing.lastSeenAt = h.createdAt;
          }
        }
      }

      const perCustomer = allCustomers
        .filter((c) => Boolean(c.googleSubjectId || c.googleEmail || perCustomerDevices.has(c.id)))
        .map((c) => {
          const devices = Array.from(perCustomerDevices.get(c.id)?.values() || []);
          const lastDev = lastDeviceByCust.get(c.id) || null;
          return {
            customerId: c.id,
            customerCode: c.customerCode || `CUST-${String(c.id).padStart(5, '0')}`,
            name: c.name,
            googleEmail: c.googleEmail || c.email || '',
            profilePictureUrl: c.profilePictureUrl || '',
            distinctDevicesCount: devices.length,
            devices,
            lastDevice: lastDev,
            lastLoginAt: c.lastLoginAt,
            totalLogins: c.loginCount || 0,
          };
        })
        .filter((item) => {
          if (deviceFilter !== 'all') {
            const hasDev = item.devices.some((d) => d.deviceType === deviceFilter);
            if (!hasDev) return false;
          }
          if (q) {
            const hay = `${item.customerCode} ${item.name} ${item.googleEmail}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

      const loginEvents = historyRows.filter((h) => h.eventType !== 'logout');
      const mobileLogins = loginEvents.filter((h) => h.deviceType === 'Mobile').length;
      const tabletLogins = loginEvents.filter((h) => h.deviceType === 'Tablet').length;
      const laptopDesktopLogins = loginEvents.filter(
        (h) => h.deviceType === 'Laptop' || h.deviceType === 'Desktop',
      ).length;
      const multiDeviceCustomers = Array.from(perCustomerDevices.values()).filter(
        (m) => m.size > 1,
      ).length;

      const activity = historyRows
        .map((h) => {
          const cust = customerMap.get(h.customerId);
          return {
            id: h.id,
            customerId: h.customerId,
            customerCode: cust?.customerCode || `CUST-${String(h.customerId).padStart(5, '0')}`,
            customerName: cust?.name || h.googleEmail,
            googleEmail: h.googleEmail,
            eventType: h.eventType,
            deviceType: h.deviceType || 'Desktop',
            osName: h.osName || 'Unknown',
            browserName: h.browserName || 'Unknown',
            createdAt: h.createdAt,
          };
        })
        .filter((row) => {
          if (deviceFilter !== 'all' && row.deviceType !== deviceFilter) return false;
          if (q) {
            const hay = `${row.customerCode} ${row.customerName} ${row.googleEmail} ${row.osName} ${row.browserName}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

      return res.json({
        summary: {
          totalTrackedLogins: loginEvents.length,
          mobileLogins,
          tabletLogins,
          laptopDesktopLogins,
          multiDeviceCustomers,
        },
        perCustomer,
        activity,
      });
    } catch (err) {
      console.error('Owner device activity error:', err);
      return res.status(500).json({ error: 'Could not load customer device activity.' });
    }
  });

  return router;
}
