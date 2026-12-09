import path from 'node:path';
import { JsonStore } from '../utils/jsonStore.js';

/**
 * Repositorio de puntajes e historial de partidas en data/scores.json.
 * Garantiza la permanencia de los resultados de partidas pasadas.
 */
export class ScoreRepository {
  /**
   * @param {string} dataDir - Directorio donde se almacena scores.json
   */
  constructor(dataDir) {
    this.store = new JsonStore(path.join(dataDir, 'scores.json'), { matches: [] });
  }

  /**
   * Guarda el registro completo de una partida finalizada o detenida.
   * @param {object} matchRecord
   * @returns {Promise<object>}
   */
  async saveMatch(matchRecord) {
    await this.store.update((data) => {
      data.matches.unshift(matchRecord);
      return data;
    });
    return matchRecord;
  }

  /**
   * Retorna todas las partidas almacenadas (ordenadas de la más reciente a la más antigua).
   * @returns {Promise<Array<object>>}
   */
  async findAllMatches() {
    const data = await this.store.read();
    return data.matches;
  }

  /**
   * Busca una partida específica por su matchId.
   * @param {string} matchId
   * @returns {Promise<object | null>}
   */
  async findMatchById(matchId) {
    const matches = await this.findAllMatches();
    return matches.find((m) => m.matchId === matchId) || null;
  }
}
