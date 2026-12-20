import { Router } from 'express';

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createWalletRoutes({ walletService, auth }) {
  const router = Router();
  router.use(auth.authenticate);

  router.get(
    '/transactions',
    asyncRoute(async (req, res) => {
      const transactions = await walletService.getTransactions(req.user.id);
      res.json({ transactions });
    })
  );

  router.get(
    '/summary',
    asyncRoute(async (req, res) => {
      const summary = await walletService.getWalletSummary(req.user.id);
      res.json({ summary });
    })
  );

  return router;
}
