import { Router } from 'express';

/**
 * Rutas de administración de usuarios (`/api/users`).
 * Todas requieren autenticación y rol de administrador.
 */
export function createUserRoutes(userController, authMiddlewares) {
  const router = Router();

  router.use(authMiddlewares.authenticate, authMiddlewares.requireAdmin);

  router.get('/', userController.list);
  router.get('/:id', userController.getById);
  router.post('/', userController.create);
  router.delete('/:id', userController.remove);

  return router;
}
