import path from 'node:path';
import { JsonStore } from '../utils/jsonStore.js';

/**
 * Repositorio de usuarios encargado de la persistencia en data/users.json.
 */
export class UserRepository {
  /**
   * @param {string} dataDir - Directorio donde se almacena users.json
   */
  constructor(dataDir) {
    this.store = new JsonStore(path.join(dataDir, 'users.json'), { users: [] });
  }

  /**
   * Devuelve todos los usuarios registrados.
   * @returns {Promise<Array<object>>}
   */
  async findAll() {
    const data = await this.store.read();
    return data.users;
  }

  /**
   * Busca un usuario por su identificador único.
   * @param {string} id
   * @returns {Promise<object | null>}
   */
  async findById(id) {
    const users = await this.findAll();
    return users.find((u) => u.id === id) || null;
  }

  /**
   * Busca un usuario por su login (insensible a mayúsculas/minúsculas).
   * @param {string} login
   * @returns {Promise<object | null>}
   */
  async findByLogin(login) {
    const normalized = String(login || '').trim().toLowerCase();
    const users = await this.findAll();
    return users.find((u) => u.login.toLowerCase() === normalized) || null;
  }

  /**
   * Inserta un nuevo usuario en el archivo JSON.
   * @param {object} user
   * @returns {Promise<object>}
   */
  async create(user) {
    await this.store.update((data) => {
      data.users.push(user);
      return data;
    });
    return user;
  }

  /**
   * Elimina un usuario por su ID. Devuelve el usuario eliminado o null si no existía.
   * @param {string} id
   * @returns {Promise<object | null>}
   */
  async deleteById(id) {
    let deleted = null;
    await this.store.update((data) => {
      const index = data.users.findIndex((u) => u.id === id);
      if (index !== -1) {
        [deleted] = data.users.splice(index, 1);
      }
      return data;
    });
    return deleted;
  }
}
