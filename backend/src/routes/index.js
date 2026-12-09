import { Router } from 'express';
import { createAuthRoutes } from './authRoutes.js';
import { createUserRoutes } from './userRoutes.js';
import { createGameRoutes } from './gameRoutes.js';
import { createScoreRoutes } from './scoreRoutes.js';

/**
 * Enrutador principal de la API (`/api`).
 */
export function createApiRouter({ controllers, authMiddlewares }) {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.status(200).json({
      ok: true,
      data: {
        service: 'ludo-redes-backend',
        status: 'online',
        timestamp: new Date().toISOString()
      }
    });
  });

  router.use('/auth', createAuthRoutes(controllers.auth, authMiddlewares));
  router.use('/users', createUserRoutes(controllers.user, authMiddlewares));
  router.use('/game', createGameRoutes(controllers.game, authMiddlewares));
  router.use('/scores', createScoreRoutes(controllers.score, authMiddlewares));

  return router;
}
