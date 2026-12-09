import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Almacén genérico basado en archivos JSON con escritura atómica y cola de operaciones.
 * Evita corrupción de archivos ante escrituras concurrentes y no requiere motores de BD externos.
 */
export class JsonStore {
  /**
   * @param {string} filePath - Ruta absoluta del archivo JSON
   * @param {unknown} defaultData - Estructura inicial si el archivo no existe
   */
  constructor(filePath, defaultData) {
    this.filePath = filePath;
    this.defaultData = defaultData;
    this.writeQueue = Promise.resolve();
  }

  /**
   * Asegura que el directorio y el archivo JSON existan antes de leer o escribir.
   */
  async ensureFile() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      await fs.access(this.filePath);
    } catch {
      const initialContent = JSON.stringify(this.defaultData, null, 2);
      await fs.writeFile(this.filePath, initialContent, 'utf-8');
    }
  }

  /**
   * Lee y parsea el contenido completo del archivo JSON.
   * @returns {Promise<any>}
   */
  async read() {
    await this.ensureFile();
    const raw = await fs.readFile(this.filePath, 'utf-8');
    if (!raw.trim()) {
      return structuredClone(this.defaultData);
    }
    return JSON.parse(raw);
  }

  /**
   * Escribe los datos de forma atómica (escribiendo primero a un archivo temporal y luego renombrando).
   * @param {unknown} data
   * @returns {Promise<void>}
   */
  async write(data) {
    const task = async () => {
      await this.ensureFile();
      const tempPath = `${this.filePath}.tmp`;
      const serialized = JSON.stringify(data, null, 2);
      await fs.writeFile(tempPath, serialized, 'utf-8');
      await fs.rename(tempPath, this.filePath);
    };

    // Encadena la operación en la cola para garantizar consistencia secuencial
    this.writeQueue = this.writeQueue.then(task, task);
    return this.writeQueue;
  }

  /**
   * Ejecuta una actualización transaccional (leer -> modificar -> escribir) dentro de la cola.
   * @param {(currentData: any) => any | Promise<any>} updaterFn
   * @returns {Promise<any>}
   */
  async update(updaterFn) {
    let result;
    const task = async () => {
      const current = await this.read();
      const next = await updaterFn(current);
      const tempPath = `${this.filePath}.tmp`;
      await fs.writeFile(tempPath, JSON.stringify(next, null, 2), 'utf-8');
      await fs.rename(tempPath, this.filePath);
      result = next;
    };

    this.writeQueue = this.writeQueue.then(task, task);
    await this.writeQueue;
    return result;
  }
}
