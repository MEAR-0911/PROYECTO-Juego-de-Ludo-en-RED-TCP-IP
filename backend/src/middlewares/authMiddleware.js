import { ApiError } from '../utils/ApiError.js';

/**
 * Crea los middlewares de autenticación JWT y autorización por rol.
 * @param {import('../services/authService.js').AuthService} authService
 */
export function createAuthMiddlewares(authService) {
  /**
   * Extrae y valida el token JWT del encabezado `Authorization: Bearer <token>`.
   * Adjunta el usuario autenticado en `req.user`.
   */
  const authenticate = async (req, _res, next) => {
    try {
      const authHeader = req.headers.authorization || '';
      const [scheme, token] = authHeader.split(' ');
      if (scheme !== 'Bearer' || !token) {
        throw new ApiError(
          401,
          'Encabezado Authorization requerido en formato "Bearer <token>"',
          'TOKEN_MISSING'
        );
      }

      const user = await authService.verifyTokenAndGetUser(token);
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };

  /**
   * Restringe el acceso únicamente a usuarios con rol `admin`.
   * Debe ejecutarse después de `authenticate`.
   */
  const requireAdmin = (req, _res, next) => {
    if (!req.user || req.user.rol !== 'admin') {
      return next(
        new ApiError(403, 'Acceso denegado: se requieren permisos de administrador', 'FORBIDDEN')
      );
    }
    return next();
  };

  return { authenticate, requireAdmin };
}
