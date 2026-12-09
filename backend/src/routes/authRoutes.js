import { Router } from 'express';

/**
 * Rutas de autenticación (`/api/auth`).
 */
export function createAuthRoutes(authController, authMiddlewares) {
  const router = Router();

  router.post('/login', authController.login);
  router.get('/me', authMiddlewares.authenticate, authController.me);

  return router;
}
