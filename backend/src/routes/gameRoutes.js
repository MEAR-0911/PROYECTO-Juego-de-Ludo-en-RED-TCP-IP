import { Router } from 'express';

/**
 * Rutas de control y estado del juego (`/api/game`).
 */
export function createGameRoutes(gameController, authMiddlewares) {
  const router = Router();

  // Cualquier usuario autenticado puede consultar el estado o entrar/salir de la sala
  router.get('/state', authMiddlewares.authenticate, gameController.getState);
  router.post('/join', authMiddlewares.authenticate, gameController.join);
  router.post('/leave', authMiddlewares.authenticate, gameController.leave);

  // Controles exclusivos del administrador (ventana de servidor)
  router.post('/start', authMiddlewares.authenticate, authMiddlewares.requireAdmin, gameController.start);
  router.post('/stop', authMiddlewares.authenticate, authMiddlewares.requireAdmin, gameController.stop);
  router.post('/reset', authMiddlewares.authenticate, authMiddlewares.requireAdmin, gameController.reset);

  return router;
}
