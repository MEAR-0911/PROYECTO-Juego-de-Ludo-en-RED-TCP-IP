/**
 * Controlador de la partida de Ludo (consultas de estado y controles de administrador/jugador).
 * @param {import('../services/gameService.js').GameService} gameService
 */
export function createGameController(gameService) {
  return {
    /**
     * GET /api/game/state
     * Devuelve el estado actual de la sala y el tablero.
     */
    getState: (_req, res) => {
      res.status(200).json({
        ok: true,
        data: { state: gameService.getState() }
      });
    },

    /**
     * POST /api/game/join
     * Permite a un usuario autenticado unirse a la sala de espera vía HTTP (alternativa a socket).
     */
    join: (req, res, next) => {
      try {
        const result = gameService.joinGame(req.user, req.body || {});
        res.status(200).json({
          ok: true,
          data: result
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * POST /api/game/leave
     * Permite a un usuario salir de la sala de espera o abandonar la partida vía HTTP.
     */
    leave: async (req, res, next) => {
      try {
        const state = await gameService.leaveGame(req.user.id);
        res.status(200).json({
          ok: true,
          data: { state }
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * POST /api/game/start
     * Inicia la partida (solo administrador).
     */
    start: (_req, res, next) => {
      try {
        const state = gameService.startGame();
        res.status(200).json({
          ok: true,
          data: { state }
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * POST /api/game/stop
     * Detiene la partida en curso y persiste los puntajes actuales (solo administrador).
     */
    stop: async (req, res, next) => {
      try {
        const result = await gameService.stopGame(req.body || {});
        res.status(200).json({
          ok: true,
          data: result
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * POST /api/game/reset
     * Reinicia la sala a estado "waiting" (solo administrador).
     */
    reset: (req, res, next) => {
      try {
        const state = gameService.resetGame(req.body || {});
        res.status(200).json({
          ok: true,
          data: { state }
        });
      } catch (err) {
        next(err);
      }
    }
  };
}
