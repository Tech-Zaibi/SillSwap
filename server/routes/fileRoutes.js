import { Router } from 'express';

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createFileRoutes({ fileService, auth }) {
  const router = Router();

  router.get(
    '/avatars/:filename',
    asyncRoute(async (req, res) => {
      const filePath = fileService.getAvatarFile(req.params.filename);
      res.sendFile(filePath);
    })
  );

  router.get(
    '/:id',
    auth.authenticate,
    asyncRoute(async (req, res) => {
      const file = await fileService.getAuthorizedFile(req.params.id, req.user);
      res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.name)}"`);
      res.sendFile(file.filePath);
    })
  );

  return router;
}
