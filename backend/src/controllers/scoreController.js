/**
 * Controlador de historial de partidas, puntajes y tabla de posiciones.
 * @param {import('../services/scoreService.js').ScoreService} scoreService
 */
export function createScoreController(scoreService) {
  return {
    /**
     * GET /api/scores/matches?limit=20&status=finished
     * Lista el historial de partidas guardadas.
     */
    listMatches: async (req, res, next) => {
      try {
        const { limit, status } = req.query;
        const matches = await scoreService.listMatches({ limit, status });
        res.status(200).json({
          ok: true,
          data: { matches }
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * GET /api/scores/matches/:matchId
     * Obtiene el detalle de una partida específica.
     */
    getMatchById: async (req, res, next) => {
      try {
        const match = await scoreService.getMatchById(req.params.matchId);
        res.status(200).json({
          ok: true,
          data: { match }
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * GET /api/scores/leaderboard
     * Devuelve la tabla de posiciones global ordenada por victorias y puntaje total.
     */
    leaderboard: async (_req, res, next) => {
      try {
        const leaderboard = await scoreService.getLeaderboard();
        res.status(200).json({
          ok: true,
          data: { leaderboard }
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * GET /api/scores/players/:userId
     * Devuelve las estadísticas acumuladas y partidas de un jugador específico.
     */
    playerStats: async (req, res, next) => {
      try {
        const result = await scoreService.getPlayerStats(req.params.userId);
        res.status(200).json({
          ok: true,
          data: result
        });
      } catch (err) {
        next(err);
      }
    }
  };
}
