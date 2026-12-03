import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  customers,
  inventoryLogs,
  orderItems,
  orders,
  products,
} from '../db/schema.ts';

export async function seedSampleCatalogForBusiness(businessId: number, actorUid: string, actorEmail: string) {
  const existingProducts = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.businessId, businessId))
    .limit(1);

  if (existingProducts.length > 0) {
    return { seeded: false, message: 'Workspace already contains catalog records.' };
  }

  const insertedProducts = await db
    .insert(products)
    .values([
      {
        businessId,
        sku: 'JWL-KND-001',
        name: '22K Kundan Bridal Choker Set',
        category: 'Jewellery',
        description: 'Handcrafted 22K gold Kundan choker with freshwater pearl drops and matching jhumkas.',
        priceInr: 148500,
        costInr: 126000,
        stockQuantity: 6,
        lowStockThreshold: 3,
        imageUrl: '/src/assets/images/product_gold_necklace_1796269513632.jpg',
      },
      {
        businessId,
        sku: 'TXL-BNR-014',
        name: 'Banarasi Katan Silk Saree (Wine)',
        category: 'Clothing',
        description: 'Pure mulberry Katan silk weave in deep wine with antique gold zari kadwa border.',
        priceInr: 24900,
        costInr: 17500,
        stockQuantity: 14,
        lowStockThreshold: 5,
        imageUrl: '/src/assets/images/product_silk_saree_1796269513692.jpg',
      },
      {
        businessId,
        sku: 'ELC-WTC-208',
        name: 'Aeterna Titanium Smart Chronograph',
        category: 'Electronics',
        description: 'Brushed Grade-5 titanium chassis, sapphire glass, 14-day battery, and UPI tap support.',
        priceInr: 18990,
        costInr: 13800,
        stockQuantity: 3,
        lowStockThreshold: 5,
        imageUrl: '/src/assets/images/product_smart_watch_1796269513016.jpg',
      },
      {
        businessId,
        sku: 'JWL-BNG-042',
        name: 'Antique Temple Gold Bangles (Pair)',
        category: 'Jewellery',
        description: '22K BIS hallmarked Nakshi craft bangles weighing 28.4g with screw clasp.',
        priceInr: 212000,
        costInr: 184000,
        stockQuantity: 2,
        lowStockThreshold: 4,
        imageUrl: '/src/assets/images/product_gold_necklace_1796269513632.jpg',
      },
      {
        businessId,
        sku: 'GRC-KSR-109',
        name: 'Kashmiri Mongra Saffron Gift Tin (10g)',
        category: 'Grocery',
        description: 'GI-tagged Grade A1 Pampore saffron packed in airtight brass-lined keepsake tins.',
        priceInr: 3450,
        costInr: 2200,
        stockQuantity: 42,
        lowStockThreshold: 10,
        imageUrl: '',
      },
      {
        businessId,
        sku: 'WHL-PKT-310',
        name: 'Velvet Jewellery Presentation Boxes (25x)',
        category: 'Wholesale',
        description: 'Deep burgundy suede-lined necklace presentation boxes for retail showroom display.',
        priceInr: 6250,
        costInr: 4100,
        stockQuantity: 4,
        lowStockThreshold: 6,
        imageUrl: '',
      },
    ])
    .returning();

  for (const prod of insertedProducts) {
    await db.insert(inventoryLogs).values({
      businessId,
      productId: prod.id,
      changeType: 'purchase',
      quantityDelta: prod.stockQuantity,
      previousStock: 0,
      newStock: prod.stockQuantity,
      unitCostInr: prod.costInr,
      supplierName: 'Opening Stock Register',
      referenceNote: `Initial inventory entry for ${prod.sku}`,
      createdByUid: actorUid,
    });
  }

  const insertedCustomers = await db
    .insert(customers)
    .values([
      {
        businessId,
        name: 'Ananya Rathore',
        phone: '+91 98290 44120',
        email: 'ananya.rathore@example.in',
        city: 'Jaipur',
        segment: 'VIP',
        whatsappOptIn: true,
        totalSpentInr: 173400,
        ordersCount: 2,
        notes: 'Prefers bridal Kundan sets and festive Banarasi drapes.',
      },
      {
        businessId,
        name: 'Raghavendra Kulkarni',
        phone: '+91 98220 77315',
        email: 'raghav.kulkarni@example.in',
        city: 'Pune',
        segment: 'Repeat',
        whatsappOptIn: true,
        totalSpentInr: 43890,
        ordersCount: 2,
        notes: 'Corporate gifting buyer; GST invoice required.',
      },
      {
        businessId,
        name: 'Meenakshi Sundaram',
        phone: '+91 98401 33982',
        email: 'meenakshi.s@example.in',
        city: 'Chennai',
        segment: 'Wholesale',
        whatsappOptIn: true,
        totalSpentInr: 31250,
        ordersCount: 1,
        notes: 'Boutique partner ordering bulk packaging and sarees.',
      },
      {
        businessId,
        name: 'Kabir Malhotra',
        phone: '+91 98112 65090',
        email: 'kabir.m@example.in',
        city: 'New Delhi',
        segment: 'Regular',
        whatsappOptIn: false,
        totalSpentInr: 18990,
        ordersCount: 1,
        notes: 'Walk-in showroom customer.',
      },
    ])
    .returning();

  const now = Date.now();
  const sampleOrders = [
    {
      orderNumber: 'VYP-2026-1041',
      customer: insertedCustomers[0],
      product: insertedProducts[0],
      qty: 1,
      daysAgo: 2,
      status: 'delivered',
      paymentMethod: 'Bank Transfer',
      trackingCode: 'BLD-8849201',
      deliveryPartner: 'BlueDart Secure',
    },
    {
      orderNumber: 'VYP-2026-1042',
      customer: insertedCustomers[1],
      product: insertedProducts[1],
      qty: 1,
      daysAgo: 6,
      status: 'delivered',
      paymentMethod: 'UPI',
      trackingCode: 'DLV-440219',
      deliveryPartner: 'Delhivery Express',
    },
    {
      orderNumber: 'VYP-2026-1043',
      customer: insertedCustomers[2],
      product: insertedProducts[5],
      qty: 5,
      daysAgo: 12,
      status: 'shipped',
      paymentMethod: 'UPI',
      trackingCode: 'SFX-912044',
      deliveryPartner: 'Safexpress B2B',
    },
    {
      orderNumber: 'VYP-2026-1044',
      customer: insertedCustomers[3],
      product: insertedProducts[2],
      qty: 1,
      daysAgo: 19,
      status: 'confirmed',
      paymentMethod: 'Card',
      trackingCode: '',
      deliveryPartner: 'Store Pickup',
    },
  ];

  for (const so of sampleOrders) {
    const subtotal = so.product.priceInr * so.qty;
    const gst = Math.round(subtotal * 0.03);
    const total = subtotal + gst;
    const createdAt = new Date(now - so.daysAgo * 24 * 60 * 60 * 1000);

    const insertedOrder = await db
      .insert(orders)
      .values({
        businessId,
        orderNumber: so.orderNumber,
        customerId: so.customer.id,
        customerName: so.customer.name,
        customerPhone: so.customer.phone,
        status: so.status,
        paymentStatus: 'paid',
        paymentMethod: so.paymentMethod,
        subtotalInr: subtotal,
        gstAmountInr: gst,
        totalInr: total,
        trackingCode: so.trackingCode,
        deliveryPartner: so.deliveryPartner,
        createdAt,
        updatedAt: createdAt,
      })
      .returning();

    await db.insert(orderItems).values({
      orderId: insertedOrder[0].id,
      businessId,
      productId: so.product.id,
      productName: so.product.name,
      sku: so.product.sku,
      quantity: so.qty,
      unitPriceInr: so.product.priceInr,
      lineTotalInr: subtotal,
    });
  }

  await db.insert(auditLogs).values({
    businessId,
    actorUid,
    actorEmail,
    action: 'SEED_STARTER_CATALOG',
    resourceType: 'business',
    resourceId: String(businessId),
    details: 'Loaded starter Indian retail catalog, customers, and sample GST invoices.',
  });

  return { seeded: true, productsCount: insertedProducts.length };
}
