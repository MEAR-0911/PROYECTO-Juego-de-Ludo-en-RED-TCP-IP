import { Router } from 'express';

/**
 * Rutas de historial de partidas y puntajes (`/api/scores`).
 */
export function createScoreRoutes(scoreController, authMiddlewares) {
  const router = Router();

  router.use(authMiddlewares.authenticate);

  router.get('/matches', scoreController.listMatches);
  router.get('/matches/:matchId', scoreController.getMatchById);
  router.get('/leaderboard', scoreController.leaderboard);
  router.get('/players/:userId', scoreController.playerStats);

  return router;
}
