import crypto from 'node:crypto';
import { ApiError } from '../utils/ApiError.js';
import { hashPassword } from '../utils/password.js';

/**
 * Servicio de gestión de usuarios (registro, consulta, eliminación y seed del administrador).
 */
export class UserService {
  /**
   * @param {import('../repositories/userRepository.js').UserRepository} userRepository
   * @param {{ nombre: string, apellido: string, login: string, clave: string }} defaultAdminConfig
   */
  constructor(userRepository, defaultAdminConfig) {
    this.userRepository = userRepository;
    this.defaultAdminConfig = defaultAdminConfig;
  }

  /**
   * Elimina el campo `clave` antes de exponer un usuario en respuestas API o sockets.
   * @param {object} user
   * @returns {object}
   */
  sanitizeUser(user) {
    if (!user) return null;
    const { clave: _clave, ...safeUser } = user;
    return safeUser;
  }

  /**
   * Crea el usuario administrador inicial si no existe ninguno en el repositorio.
   * Se ejecuta al arrancar el servidor.
   */
  async ensureDefaultAdmin() {
    const existing = await this.userRepository.findByLogin(this.defaultAdminConfig.login);
    if (existing) {
      return this.sanitizeUser(existing);
    }

    const hashedPassword = await hashPassword(this.defaultAdminConfig.clave);
    const adminUser = {
      id: crypto.randomUUID(),
      nombre: this.defaultAdminConfig.nombre,
      apellido: this.defaultAdminConfig.apellido,
      login: this.defaultAdminConfig.login.trim(),
      clave: hashedPassword,
      rol: 'admin',
      createdAt: new Date().toISOString()
    };

    await this.userRepository.create(adminUser);
    return this.sanitizeUser(adminUser);
  }

  /**
   * Lista todos los usuarios registrados (sin exponer contraseñas).
   * @returns {Promise<Array<object>>}
   */
  async listUsers() {
    const users = await this.userRepository.findAll();
    return users.map((u) => this.sanitizeUser(u));
  }

  /**
   * Obtiene un usuario por su ID.
   * @param {string} id
   * @returns {Promise<object>}
   */
  async getUserById(id) {
    const user = await this.userRepository.findById(id);
    if (!user) {
      throw new ApiError(404, 'Usuario no encontrado', 'USER_NOT_FOUND');
    }
    return this.sanitizeUser(user);
  }

  /**
   * Registra un nuevo usuario (función de administrador).
   * @param {{ nombre: string, apellido: string, login: string, clave: string, rol?: 'admin'|'player' }} payload
   * @returns {Promise<object>}
   */
  async createUser({ nombre, apellido, login, clave, rol = 'player' }) {
    const trimmedNombre = String(nombre || '').trim();
    const trimmedApellido = String(apellido || '').trim();
    const trimmedLogin = String(login || '').trim();
    const rawClave = String(clave || '');

    if (!trimmedNombre || !trimmedApellido || !trimmedLogin || !rawClave) {
      throw new ApiError(
        400,
        'Los campos nombre, apellido, login y clave son obligatorios',
        'VALIDATION_ERROR'
      );
    }

    if (trimmedLogin.length < 3) {
      throw new ApiError(400, 'El login debe tener al menos 3 caracteres', 'VALIDATION_ERROR');
    }

    if (rawClave.length < 4) {
      throw new ApiError(400, 'La clave debe tener al menos 4 caracteres', 'VALIDATION_ERROR');
    }

    if (!['admin', 'player'].includes(rol)) {
      throw new ApiError(400, 'El rol debe ser "admin" o "player"', 'VALIDATION_ERROR');
    }

    const existing = await this.userRepository.findByLogin(trimmedLogin);
    if (existing) {
      throw new ApiError(409, `El login "${trimmedLogin}" ya está registrado`, 'LOGIN_TAKEN');
    }

    const hashedPassword = await hashPassword(rawClave);
    const newUser = {
      id: crypto.randomUUID(),
      nombre: trimmedNombre,
      apellido: trimmedApellido,
      login: trimmedLogin,
      clave: hashedPassword,
      rol,
      createdAt: new Date().toISOString()
    };

    await this.userRepository.create(newUser);
    return this.sanitizeUser(newUser);
  }

  /**
   * Elimina un usuario por su ID (función de administrador).
   * Impide que el administrador se elimine a sí mismo.
   * @param {string} id
   * @param {string} requestingUserId
   * @returns {Promise<object>}
   */
  async deleteUser(id, requestingUserId) {
    if (id === requestingUserId) {
      throw new ApiError(
        400,
        'No puedes eliminar tu propia cuenta de administrador activa',
        'CANNOT_DELETE_SELF'
      );
    }

    const deleted = await this.userRepository.deleteById(id);
    if (!deleted) {
      throw new ApiError(404, 'Usuario no encontrado', 'USER_NOT_FOUND');
    }

    return this.sanitizeUser(deleted);
  }
}
