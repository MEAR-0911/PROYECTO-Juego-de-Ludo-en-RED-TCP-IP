/**
 * Controlador de autenticación (login y consulta de perfil autenticado).
 * @param {import('../services/authService.js').AuthService} authService
 */
export function createAuthController(authService) {
  return {
    /**
     * POST /api/auth/login
     * Valida login y clave del usuario y retorna un JWT.
     */
    login: async (req, res, next) => {
      try {
        const result = await authService.login(req.body || {});
        res.status(200).json({
          ok: true,
          data: result
        });
      } catch (err) {
        next(err);
      }
    },

    /**
     * GET /api/auth/me
     * Retorna los datos del usuario autenticado por el token JWT.
     */
    me: (req, res) => {
      res.status(200).json({
        ok: true,
        data: { user: req.user }
      });
    }
  };
}
