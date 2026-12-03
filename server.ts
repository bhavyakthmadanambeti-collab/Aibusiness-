import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createApiRouter } from './src/server/routes.ts';
import { createCustomerAuthRouter } from './src/server/customer-routes.ts';
import {
  createOwnerPortalRouter,
  createStorefrontRouter,
  handleRazorpayWebhook,
} from './src/server/owner-routes.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);

  // Basic security headers suitable for iframe-hosted previews
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '4mb' }));

  // Mount VyapaarOS API routes
  app.use('/api/customer/auth', createCustomerAuthRouter());
  app.use('/api/storefront', createStorefrontRouter());
  app.use('/api/owner', createOwnerPortalRouter());
  app.post('/api/payments/webhook/razorpay', handleRazorpayWebhook);
  app.use('/api', createApiRouter());

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VyapaarOS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VyapaarOS server:', err);
  process.exit(1);
});
