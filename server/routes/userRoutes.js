import { Router } from 'express';

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createUserRoutes({ authService, reviewService, auth, avatarUpload, uploadsDir }) {
  const router = Router();

  router.get(
    '/',
    auth.optionalAuth,
    asyncRoute(async (req, res) => {
      const users = await authService.listUsersForActor(req.user);
      res.json({ users });
    })
  );

  router.patch(
    '/me',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      const user = await authService.updateProfile(req.user.id, req.body || {});
      res.json({ user });
    })
  );

  router.post(
    '/me/avatar',
    auth.authenticate,
    avatarUpload.single('avatar'),
    asyncRoute(async (req, res) => {
      const user = await authService.updateAvatarFile(req.user.id, req.file, uploadsDir);
      res.json({ user });
    })
  );

  router.get(
    '/:id',
    auth.optionalAuth,
    asyncRoute(async (req, res) => {
      const targetId = req.params.id;
      const includePrivate = req.user && (req.user.id === targetId || req.user.role === 'admin');
      const user = includePrivate
        ? await authService.getUser(targetId)
        : await authService.getPublicUser(targetId);
      res.json({ user });
    })
  );

  router.get(
    '/:id/reviews',
    asyncRoute(async (req, res) => {
      const [reviews, rating] = await Promise.all([
        reviewService.getReviewsForUser(req.params.id),
        reviewService.getRating(req.params.id),
      ]);
      res.json({ reviews, rating });
    })
  );

  return router;
}
