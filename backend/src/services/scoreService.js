import { ApiError } from '../utils/ApiError.js';

/**
 * Servicio de puntajes e historial de partidas.
 * Proporciona persistencia y estadísticas agregadas a partir de data/scores.json.
 */
export class ScoreService {
  /**
   * @param {import('../repositories/scoreRepository.js').ScoreRepository} scoreRepository
   */
  constructor(scoreRepository) {
    this.scoreRepository = scoreRepository;
  }

  /**
   * Persiste el resultado de una partida finalizada o detenida.
   * @param {object} matchRecord
   * @returns {Promise<object>}
   */
  async recordMatch(matchRecord) {
    return this.scoreRepository.saveMatch(matchRecord);
  }

  /**
   * Obtiene el historial de partidas con soporte opcional de límite y filtro por estado.
   * @param {{ limit?: number, status?: 'finished'|'stopped' }} [options]
   * @returns {Promise<Array<object>>}
   */
  async listMatches({ limit, status } = {}) {
    let matches = await this.scoreRepository.findAllMatches();

    if (status) {
      matches = matches.filter((m) => m.status === status);
    }

    if (limit !== undefined && limit !== null) {
      const parsedLimit = Number(limit);
      if (!Number.isInteger(parsedLimit) || parsedLimit <= 0) {
        throw new ApiError(400, 'El parámetro limit debe ser un entero positivo', 'VALIDATION_ERROR');
      }
      matches = matches.slice(0, parsedLimit);
    }

    return matches;
  }

  /**
   * Obtiene el detalle de una partida específica por su matchId.
   * @param {string} matchId
   * @returns {Promise<object>}
   */
  async getMatchById(matchId) {
    const match = await this.scoreRepository.findMatchById(matchId);
    if (!match) {
      throw new ApiError(404, 'Partida no encontrada en el historial', 'MATCH_NOT_FOUND');
    }
    return match;
  }

  /**
   * Calcula la tabla de posiciones global (leaderboard) agregando todas las partidas guardadas.
   * @returns {Promise<Array<object>>}
   */
  async getLeaderboard() {
    const matches = await this.scoreRepository.findAllMatches();
    const statsByUser = new Map();

    for (const match of matches) {
      for (const p of match.players) {
        if (!statsByUser.has(p.userId)) {
          statsByUser.set(p.userId, {
            userId: p.userId,
            login: p.login,
            nombre: p.nombre,
            apellido: p.apellido,
            gamesPlayed: 0,
            wins: 0,
            totalScore: 0,
            totalCaptures: 0,
            totalTokensFinished: 0
          });
        }

        const entry = statsByUser.get(p.userId);
        entry.gamesPlayed += 1;
        if (match.winner && match.winner.userId === p.userId) {
          entry.wins += 1;
        }
        entry.totalScore += p.score;
        entry.totalCaptures += p.captures;
        entry.totalTokensFinished += p.tokensFinished;
      }
    }

    return Array.from(statsByUser.values()).sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return b.totalTokensFinished - a.totalTokensFinished;
    });
  }

  /**
   * Devuelve las estadísticas acumuladas y el historial de partidas de un jugador específico.
   * @param {string} userId
   * @returns {Promise<{ stats: object, matches: Array<object> }>}
   */
  async getPlayerStats(userId) {
    const matches = await this.scoreRepository.findAllMatches();
    const playerMatches = matches.filter((m) => m.players.some((p) => p.userId === userId));

    const stats = {
      userId,
      gamesPlayed: playerMatches.length,
      wins: 0,
      totalScore: 0,
      totalCaptures: 0,
      totalTokensFinished: 0
    };

    for (const match of playerMatches) {
      const p = match.players.find((item) => item.userId === userId);
      if (match.winner && match.winner.userId === userId) {
        stats.wins += 1;
      }
      stats.totalScore += p.score;
      stats.totalCaptures += p.captures;
      stats.totalTokensFinished += p.tokensFinished;
    }

    return {
      stats,
      matches: playerMatches
    };
  }
}
