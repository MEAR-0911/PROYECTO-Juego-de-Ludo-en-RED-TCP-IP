/**
 * Clase de error personalizada para errores operacionales HTTP y de negocio.
 * Permite propagar códigos de estado HTTP y códigos de error legibles por el cliente.
 */
export class ApiError extends Error {
  /**
   * @param {number} statusCode - Código de estado HTTP (ej. 400, 401, 403, 404, 409)
   * @param {string} message - Mensaje descriptivo para el cliente
   * @param {string} [code] - Código interno opcional del error
   * @param {unknown} [details] - Detalles adicionales opcionales
   */
  constructor(statusCode, message, code = 'API_ERROR', details = null) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}
