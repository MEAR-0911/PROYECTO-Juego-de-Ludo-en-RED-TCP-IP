import jwt from 'jsonwebtoken';
import { ApiError } from '../utils/ApiError.js';
import { verifyPassword } from '../utils/password.js';

/**
 * Servicio de autenticación encargado de validar credenciales y gestionar tokens JWT.
 */
export class AuthService {
  /**
   * @param {import('../repositories/userRepository.js').UserRepository} userRepository
   * @param {import('./userService.js').UserService} userService
   * @param {{ jwtSecret: string, jwtExpiresIn: string }} jwtConfig
   */
  constructor(userRepository, userService, jwtConfig) {
    this.userRepository = userRepository;
    this.userService = userService;
    this.jwtSecret = jwtConfig.jwtSecret;
    this.jwtExpiresIn = jwtConfig.jwtExpiresIn;
  }

  /**
   * Valida el login y clave del usuario y devuelve un JWT + datos del usuario.
   * @param {{ login: string, clave: string }} credentials
   * @returns {Promise<{ token: string, user: object }>}
   */
  async login({ login, clave }) {
    const trimmedLogin = String(login || '').trim();
    const rawClave = String(clave || '');

    if (!trimmedLogin || !rawClave) {
      throw new ApiError(400, 'Debe proporcionar login y clave', 'VALIDATION_ERROR');
    }

    const user = await this.userRepository.findByLogin(trimmedLogin);
    if (!user) {
      const err = new ApiError(401, 'El nombre de usuario no está registrado', 'USER_NOT_FOUND');
      err.field = 'login';
      throw err;
    }

    const isValid = await verifyPassword(rawClave, user.clave);
    if (!isValid) {
      const err = new ApiError(401, 'Contraseña incorrecta', 'INVALID_PASSWORD');
      err.field = 'clave';
      throw err;
    }

    const token = jwt.sign(
      {
        sub: user.id,
        login: user.login,
        rol: user.rol
      },
      this.jwtSecret,
      { expiresIn: this.jwtExpiresIn }
    );

    return {
      token,
      user: this.userService.sanitizeUser(user)
    };
  }

  /**
   * Verifica un token JWT y devuelve el usuario actualizado desde el repositorio.
   * @param {string} token
   * @returns {Promise<object>}
   */
  async verifyTokenAndGetUser(token) {
    if (!token) {
      throw new ApiError(401, 'Token de autenticación requerido', 'TOKEN_MISSING');
    }

    let payload;
    try {
      payload = jwt.verify(token, this.jwtSecret);
    } catch {
      throw new ApiError(401, 'Token inválido o expirado', 'TOKEN_INVALID');
    }

    const user = await this.userRepository.findById(payload.sub);
    if (!user) {
      throw new ApiError(401, 'El usuario asociado al token ya no existe', 'USER_NOT_FOUND');
    }

    return this.userService.sanitizeUser(user);
  }
}
