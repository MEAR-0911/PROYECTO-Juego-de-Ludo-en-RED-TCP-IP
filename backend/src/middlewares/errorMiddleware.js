import { ApiError } from '../utils/ApiError.js';

/**
 * Middleware para rutas no encontradas (HTTP 404).
 */
export function notFoundMiddleware(req, _res, next) {
  next(new ApiError(404, `Ruta no encontrada: ${req.method} ${req.originalUrl}`, 'NOT_FOUND'));
}

/**
 * Middleware global de manejo de errores.
 * Normaliza la estructura de respuesta de error para todos los endpoints REST.
 */
export function errorMiddleware(err, _req, res, _next) {
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      ok: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {})
      }
    });
  }

  // Error de JSON mal formado en el cuerpo de la petición
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      ok: false,
      error: {
        code: 'INVALID_JSON',
        message: 'El cuerpo de la petición no contiene un JSON válido'
      }
    });
  }

  console.error('[ERROR NO CONTROLADO]', err);
  return res.status(500).json({
    ok: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Error interno del servidor'
    }
  });
}
