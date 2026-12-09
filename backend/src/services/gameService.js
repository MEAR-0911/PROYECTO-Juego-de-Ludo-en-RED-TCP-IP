import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  GAME_STATUS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  SAFE_SQUARES,
  START_INDEX_BY_COLOR,
  TRACK_LENGTH,
  TURN_PHASE
} from '../engine/ludoConstants.js';
import {
  applyTokenMove,
  calculatePlayerScore,
  createInitialTokens,
  getValidMoves,
  isThreeSixesPenalty,
  rollStandardDice
} from '../engine/ludoEngine.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Servicio central del juego de Ludo.
 * Mantiene el estado autoritativo de la partida en memoria (el servidor es la fuente de verdad),
 * coordina los turnos/dado/movimientos y persiste los puntajes al terminar o detener la partida.
 *
 * Extiende EventEmitter para desacoplar la lógica de negocio de la capa Socket.IO.
 */
export class GameService extends EventEmitter {
  /**
   * @param {import('./scoreService.js').ScoreService} scoreService
   * @param {() => number} [diceRoller] - Función opcional para inyectar tiradas en pruebas
   */
  constructor(scoreService, diceRoller = rollStandardDice) {
    super();
    this.scoreService = scoreService;
    this.diceRoller = diceRoller;
    this.state = this.createEmptyState();
  }

  /**
   * Crea un estado limpio de sala en espera.
   */
  createEmptyState() {
    return {
      matchId: null,
      status: GAME_STATUS.WAITING,
      players: [],
      currentTurnIndex: null,
      turnPhase: null,
      lastDiceValue: null,
      validMoves: [],
      consecutiveSixes: 0,
      totalTurns: 0,
      startedAt: null,
      endedAt: null,
      winner: null,
      lastAction: null
    };
  }

  /**
   * Devuelve una copia serializable del estado actual del juego, lista para enviar por HTTP o Socket.IO.
   */
  getState() {
    const currentPlayer =
      this.state.currentTurnIndex !== null && this.state.players[this.state.currentTurnIndex]
        ? this.state.players[this.state.currentTurnIndex]
        : null;

    return {
      matchId: this.state.matchId,
      status: this.state.status,
      players: this.state.players.map((p) => ({
        userId: p.userId,
        login: p.login,
        nombre: p.nombre,
        apellido: p.apellido,
        color: p.color,
        connected: p.connected,
        left: Boolean(p.left),
        tokensFinished: p.tokensFinished,
        captures: p.captures,
        tokens: p.tokens.map((t) => ({ ...t }))
      })),
      currentTurn: currentPlayer
        ? {
            playerIndex: this.state.currentTurnIndex,
            userId: currentPlayer.userId,
            login: currentPlayer.login,
            color: currentPlayer.color,
            phase: this.state.turnPhase
          }
        : null,
      lastDiceValue: this.state.lastDiceValue,
      validMoves: this.state.validMoves,
      consecutiveSixes: this.state.consecutiveSixes,
      totalTurns: this.state.totalTurns,
      startedAt: this.state.startedAt,
      endedAt: this.state.endedAt,
      winner: this.state.winner,
      lastAction: this.state.lastAction,
      boardConfig: {
        trackLength: TRACK_LENGTH,
        safeSquares: Array.from(SAFE_SQUARES),
        startIndexByColor: { ...START_INDEX_BY_COLOR },
        minPlayers: MIN_PLAYERS,
        maxPlayers: MAX_PLAYERS
      }
    };
  }

  /**
   * Permite que un usuario autenticado se una a la sala de espera (o se reconecte a su partida activa).
   * @param {object} user - Usuario sanitizado
   * @param {{ preferredColor?: string }} [options]
   */
  joinGame(user, { preferredColor } = {}) {
    const existing = this.state.players.find((p) => p.userId === user.id);

    if (existing) {
      if (existing.left && this.state.status === GAME_STATUS.PLAYING) {
        throw new ApiError(
          409,
          'Abandonaste esta partida y no puedes volver a unirte hasta que finalice',
          'PLAYER_LEFT_GAME'
        );
      }

      existing.connected = true;
      this.state.lastAction = {
        type: 'player_reconnected',
        userId: user.id,
        login: user.login,
        color: existing.color,
        timestamp: new Date().toISOString()
      };
      this.emit('stateChanged', this.getState());
      return { player: existing, state: this.getState() };
    }

    if (this.state.status !== GAME_STATUS.WAITING) {
      throw new ApiError(
        409,
        'No es posible unirse porque la partida no está en sala de espera',
        'GAME_NOT_WAITING'
      );
    }

    if (this.state.players.length >= MAX_PLAYERS) {
      throw new ApiError(
        409,
        `La sala ya alcanzó el máximo de ${MAX_PLAYERS} jugadores`,
        'ROOM_FULL'
      );
    }

    const usedColors = new Set(this.state.players.map((p) => p.color));
    let assignedColor = null;

    if (preferredColor && PLAYER_COLORS.includes(preferredColor) && !usedColors.has(preferredColor)) {
      assignedColor = preferredColor;
    } else {
      assignedColor = PLAYER_COLORS.find((c) => !usedColors.has(c));
    }

    const newPlayer = {
      userId: user.id,
      login: user.login,
      nombre: user.nombre,
      apellido: user.apellido,
      color: assignedColor,
      connected: true,
      left: false,
      tokensFinished: 0,
      captures: 0,
      tokens: createInitialTokens(assignedColor)
    };

    this.state.players.push(newPlayer);
    this.state.lastAction = {
      type: 'player_joined',
      userId: user.id,
      login: user.login,
      color: assignedColor,
      timestamp: new Date().toISOString()
    };

    const snapshot = this.getState();
    this.emit('stateChanged', snapshot);
    return { player: newPlayer, state: snapshot };
  }

  /**
   * Permite que un usuario salga de la sala de espera o abandone una partida en curso.
   * Si abandona en curso:
   * - Se marca `left = true` y se salta en los turnos siguientes.
   * - Si era su turno, el turno pasa automáticamente al siguiente jugador activo conectado.
   * - Si solo queda 1 jugador activo, ese jugador gana automáticamente por abandono.
   * @param {string} userId
   */
  async leaveGame(userId) {
    const index = this.state.players.findIndex((p) => p.userId === userId);
    if (index === -1) {
      throw new ApiError(404, 'El usuario no está en la sala actual', 'PLAYER_NOT_IN_GAME');
    }

    const player = this.state.players[index];

    if (this.state.status === GAME_STATUS.WAITING) {
      this.state.players.splice(index, 1);
      this.state.lastAction = {
        type: 'player_left',
        userId: player.userId,
        login: player.login,
        color: player.color,
        timestamp: new Date().toISOString()
      };
      const snapshot = this.getState();
      this.emit('stateChanged', snapshot);
      return snapshot;
    }

    if (this.state.status === GAME_STATUS.PLAYING) {
      if (player.left) {
        throw new ApiError(409, 'Ya abandonaste esta partida', 'PLAYER_ALREADY_LEFT');
      }

      player.left = true;
      player.connected = false;
      this.state.lastAction = {
        type: 'player_left',
        userId: player.userId,
        login: player.login,
        color: player.color,
        timestamp: new Date().toISOString()
      };

      const activePlayers = this.state.players.filter((p) => !p.left);

      // Si solo queda 1 jugador activo, gana automáticamente por abandono
      if (activePlayers.length === 1) {
        const lastPlayer = activePlayers[0];
        this.state.status = GAME_STATUS.FINISHED;
        this.state.endedAt = new Date().toISOString();
        this.state.currentTurnIndex = null;
        this.state.turnPhase = null;
        this.state.validMoves = [];
        this.state.consecutiveSixes = 0;
        this.state.winner = {
          userId: lastPlayer.userId,
          login: lastPlayer.login,
          nombre: lastPlayer.nombre,
          apellido: lastPlayer.apellido,
          color: lastPlayer.color
        };

        const matchRecord = this.buildMatchRecord(GAME_STATUS.FINISHED, this.state.winner);
        await this.scoreService.recordMatch(matchRecord);

        const snapshot = this.getState();
        this.emit('gameFinished', {
          winner: this.state.winner,
          reason: 'OPPONENTS_LEFT',
          matchRecord,
          state: snapshot
        });
        this.emit('stateChanged', snapshot);
        return snapshot;
      }

      // Si no queda ningún jugador activo, detiene la partida
      if (activePlayers.length === 0) {
        const result = await this.stopGame({
          saveScore: true,
          reason: 'Todos los jugadores abandonaron la partida'
        });
        return result.state;
      }

      // Si era el turno del jugador que abandonó, avanzar al siguiente jugador disponible
      if (this.state.currentTurnIndex === index) {
        this.state.consecutiveSixes = 0;
        this.state.validMoves = [];
        this.advanceTurn();
      }

      const snapshot = this.getState();
      this.emit('stateChanged', snapshot);
      return snapshot;
    }

    player.connected = false;
    this.state.lastAction = {
      type: 'player_disconnected',
      userId: player.userId,
      login: player.login,
      color: player.color,
      timestamp: new Date().toISOString()
    };

    const snapshot = this.getState();
    this.emit('stateChanged', snapshot);
    return snapshot;
  }

  /**
   * Marca a un jugador como conectado o desconectado (usado por los eventos de Socket.IO).
   * Si se desconecta en su turno durante una partida activa, pasa el turno automáticamente
   * al siguiente jugador conectado para evitar bloqueos.
   * @param {string} userId
   * @param {boolean} connected
   */
  setPlayerConnection(userId, connected) {
    const index = this.state.players.findIndex((p) => p.userId === userId);
    if (index === -1) return null;

    const player = this.state.players[index];
    if (player.left && this.state.status === GAME_STATUS.PLAYING) {
      return null;
    }

    player.connected = connected;

    if (this.state.status === GAME_STATUS.PLAYING) {
      this.state.lastAction = {
        type: connected ? 'player_reconnected' : 'player_disconnected',
        userId: player.userId,
        login: player.login,
        color: player.color,
        timestamp: new Date().toISOString()
      };

      if (!connected) {
        // Si era el turno del jugador desconectado, pasar turno automáticamente
        if (this.state.currentTurnIndex === index) {
          this.state.consecutiveSixes = 0;
          this.state.validMoves = [];
          this.advanceTurn();
        }
      } else {
        // Si el titular actual del turno está desconectado o abandonó, ceder el turno al que reconectó
        const currentHolder =
          this.state.currentTurnIndex !== null
            ? this.state.players[this.state.currentTurnIndex]
            : null;
        if (!currentHolder || !currentHolder.connected || currentHolder.left) {
          this.state.currentTurnIndex = index;
          this.state.turnPhase = TURN_PHASE.ROLL;
          this.state.consecutiveSixes = 0;
          this.state.validMoves = [];
        }
      }
    }

    const snapshot = this.getState();
    this.emit('stateChanged', snapshot);
    return snapshot;
  }

  /**
   * Inicia la partida (función exclusiva de administrador).
   * Requiere entre 2 y 4 jugadores en sala de espera.
   */
  startGame() {
    if (this.state.status !== GAME_STATUS.WAITING) {
      throw new ApiError(
        409,
        'Solo se puede iniciar una partida cuando la sala está en estado "waiting". Reinicie la sala si ya finalizó.',
        'INVALID_GAME_STATE'
      );
    }

    if (this.state.players.length < MIN_PLAYERS) {
      throw new ApiError(
        400,
        `Se necesitan al menos ${MIN_PLAYERS} jugadores para iniciar la partida (actualmente: ${this.state.players.length})`,
        'NOT_ENOUGH_PLAYERS'
      );
    }

    this.state.matchId = crypto.randomUUID();
    this.state.status = GAME_STATUS.PLAYING;
    this.state.currentTurnIndex = 0;
    this.state.turnPhase = TURN_PHASE.ROLL;
    this.state.lastDiceValue = null;
    this.state.validMoves = [];
    this.state.consecutiveSixes = 0;
    this.state.totalTurns = 0;
    this.state.startedAt = new Date().toISOString();
    this.state.endedAt = null;
    this.state.winner = null;

    // Reinicia las fichas y contadores de todos los jugadores
    for (const player of this.state.players) {
      player.tokens = createInitialTokens(player.color);
      player.tokensFinished = 0;
      player.captures = 0;
      player.left = false;
    }

    this.state.lastAction = {
      type: 'game_started',
      matchId: this.state.matchId,
      timestamp: this.state.startedAt
    };

    const snapshot = this.getState();
    this.emit('gameStarted', snapshot);
    this.emit('stateChanged', snapshot);
    return snapshot;
  }

  /**
   * Detiene la partida activa (función exclusiva de administrador).
   * Por defecto guarda el registro parcial de puntajes en data/scores.json.
   * @param {{ saveScore?: boolean, reason?: string }} [options]
   */
  async stopGame({ saveScore = true, reason = 'Detenida por el administrador' } = {}) {
    if (this.state.status !== GAME_STATUS.PLAYING) {
      throw new ApiError(409, 'No hay una partida activa en curso para detener', 'GAME_NOT_PLAYING');
    }

    this.state.status = GAME_STATUS.STOPPED;
    this.state.endedAt = new Date().toISOString();
    this.state.turnPhase = null;
    this.state.validMoves = [];
    this.state.lastAction = {
      type: 'game_stopped',
      reason,
      timestamp: this.state.endedAt
    };

    let matchRecord = null;
    if (saveScore) {
      matchRecord = this.buildMatchRecord(GAME_STATUS.STOPPED, null);
      await this.scoreService.recordMatch(matchRecord);
    }

    const snapshot = this.getState();
    this.emit('gameStopped', { reason, matchRecord, state: snapshot });
    this.emit('stateChanged', snapshot);
    return { state: snapshot, matchRecord };
  }

  /**
   * Reinicia la sala a estado "waiting" para preparar una nueva partida (función de administrador).
   * @param {{ keepPlayers?: boolean }} [options]
   */
  resetGame({ keepPlayers = false } = {}) {
    if (this.state.status === GAME_STATUS.PLAYING) {
      throw new ApiError(
        409,
        'Debe detener la partida activa antes de reiniciar la sala',
        'GAME_IN_PROGRESS'
      );
    }

    const previousPlayers = keepPlayers
      ? this.state.players.map((p) => ({
          ...p,
          left: false,
          tokensFinished: 0,
          captures: 0,
          tokens: createInitialTokens(p.color)
        }))
      : [];

    this.state = this.createEmptyState();
    this.state.players = previousPlayers;
    this.state.lastAction = {
      type: 'game_reset',
      timestamp: new Date().toISOString()
    };

    const snapshot = this.getState();
    this.emit('stateChanged', snapshot);
    return snapshot;
  }

  /**
   * Lanza el dado para el jugador en turno.
   * @param {string} userId
   */
  rollDice(userId) {
    this.assertPlayerTurn(userId, TURN_PHASE.ROLL);

    const currentPlayer = this.state.players[this.state.currentTurnIndex];
    const diceValue = this.diceRoller();
    this.state.lastDiceValue = diceValue;
    this.state.totalTurns += 1;

    if (diceValue === 6) {
      this.state.consecutiveSixes += 1;
    } else {
      this.state.consecutiveSixes = 0;
    }

    // Regla de tres 6 consecutivos: pierde el turno automáticamente
    if (isThreeSixesPenalty(this.state.consecutiveSixes)) {
      this.state.consecutiveSixes = 0;
      this.state.validMoves = [];
      this.advanceTurn();

      const rollEvent = {
        userId: currentPlayer.userId,
        login: currentPlayer.login,
        color: currentPlayer.color,
        diceValue,
        validMoves: [],
        autoPassed: true,
        reason: 'THREE_CONSECUTIVE_SIXES'
      };

      this.state.lastAction = {
        type: 'dice_rolled',
        ...rollEvent,
        timestamp: new Date().toISOString()
      };

      const snapshot = this.getState();
      this.emit('diceRolled', { ...rollEvent, state: snapshot });
      this.emit('stateChanged', snapshot);
      return { ...rollEvent, state: snapshot };
    }

    const validMoves = getValidMoves(currentPlayer, diceValue);

    // Si no existen movimientos posibles, el servidor cede el turno automáticamente
    if (validMoves.length === 0) {
      this.state.consecutiveSixes = 0;
      this.state.validMoves = [];
      this.advanceTurn();

      const rollEvent = {
        userId: currentPlayer.userId,
        login: currentPlayer.login,
        color: currentPlayer.color,
        diceValue,
        validMoves: [],
        autoPassed: true,
        reason: 'NO_VALID_MOVES'
      };

      this.state.lastAction = {
        type: 'dice_rolled',
        ...rollEvent,
        timestamp: new Date().toISOString()
      };

      const snapshot = this.getState();
      this.emit('diceRolled', { ...rollEvent, state: snapshot });
      this.emit('stateChanged', snapshot);
      return { ...rollEvent, state: snapshot };
    }

    // Hay al menos un movimiento válido: espera que el jugador elija ficha
    this.state.turnPhase = TURN_PHASE.MOVE;
    this.state.validMoves = validMoves;

    const rollEvent = {
      userId: currentPlayer.userId,
      login: currentPlayer.login,
      color: currentPlayer.color,
      diceValue,
      validMoves,
      autoPassed: false,
      reason: null
    };

    this.state.lastAction = {
      type: 'dice_rolled',
      ...rollEvent,
      timestamp: new Date().toISOString()
    };

    const snapshot = this.getState();
    this.emit('diceRolled', { ...rollEvent, state: snapshot });
    this.emit('stateChanged', snapshot);
    return { ...rollEvent, state: snapshot };
  }

  /**
   * Mueve la ficha indicada por el jugador en turno tras haber lanzado el dado.
   * @param {string} userId
   * @param {number} tokenId
   */
  async moveToken(userId, tokenId) {
    this.assertPlayerTurn(userId, TURN_PHASE.MOVE);

    const parsedTokenId = Number(tokenId);
    if (!Number.isInteger(parsedTokenId) || parsedTokenId < 0 || parsedTokenId > 3) {
      throw new ApiError(400, 'tokenId debe ser un número entero entre 0 y 3', 'INVALID_TOKEN_ID');
    }

    const isAllowed = this.state.validMoves.some((m) => m.tokenId === parsedTokenId);
    if (!isAllowed) {
      throw new ApiError(
        400,
        `La ficha ${parsedTokenId} no tiene un movimiento válido con el dado ${this.state.lastDiceValue}`,
        'INVALID_MOVE'
      );
    }

    const currentPlayer = this.state.players[this.state.currentTurnIndex];
    const diceValue = this.state.lastDiceValue;
    const outcome = applyTokenMove(
      this.state.players,
      this.state.currentTurnIndex,
      parsedTokenId,
      diceValue
    );

    const moveEvent = {
      userId: currentPlayer.userId,
      login: currentPlayer.login,
      color: currentPlayer.color,
      diceValue,
      ...outcome
    };

    let matchRecord = null;

    if (outcome.hasWon) {
      this.state.status = GAME_STATUS.FINISHED;
      this.state.endedAt = new Date().toISOString();
      this.state.turnPhase = null;
      this.state.validMoves = [];
      this.state.winner = {
        userId: currentPlayer.userId,
        login: currentPlayer.login,
        nombre: currentPlayer.nombre,
        apellido: currentPlayer.apellido,
        color: currentPlayer.color
      };

      matchRecord = this.buildMatchRecord(GAME_STATUS.FINISHED, this.state.winner);
      await this.scoreService.recordMatch(matchRecord);
    } else if (outcome.extraTurn) {
      this.state.turnPhase = TURN_PHASE.ROLL;
      this.state.validMoves = [];
      if (diceValue !== 6) {
        this.state.consecutiveSixes = 0;
      }
    } else {
      this.state.consecutiveSixes = 0;
      this.state.validMoves = [];
      this.advanceTurn();
    }

    this.state.lastAction = {
      type: 'token_moved',
      ...moveEvent,
      timestamp: new Date().toISOString()
    };

    const snapshot = this.getState();
    this.emit('tokenMoved', { ...moveEvent, state: snapshot });
    if (outcome.hasWon) {
      this.emit('gameFinished', { winner: this.state.winner, matchRecord, state: snapshot });
    }
    this.emit('stateChanged', snapshot);

    return { ...moveEvent, matchRecord, state: snapshot };
  }

  /**
   * Valida que la partida esté activa, que sea el turno del usuario y que esté en la fase esperada.
   */
  assertPlayerTurn(userId, expectedPhase) {
    if (this.state.status !== GAME_STATUS.PLAYING) {
      throw new ApiError(409, 'No hay una partida activa en curso', 'GAME_NOT_PLAYING');
    }

    const currentPlayer = this.state.players[this.state.currentTurnIndex];
    if (!currentPlayer || currentPlayer.userId !== userId) {
      throw new ApiError(403, 'No es tu turno en este momento', 'NOT_YOUR_TURN');
    }

    if (this.state.turnPhase !== expectedPhase) {
      const msg =
        expectedPhase === TURN_PHASE.ROLL
          ? 'Ya lanzaste el dado; debes mover una ficha antes de volver a lanzar'
          : 'Debes lanzar el dado antes de mover una ficha';
      throw new ApiError(409, msg, 'INVALID_TURN_PHASE');
    }
  }

  /**
   * Avanza el turno al siguiente jugador activo y conectado en orden horario.
   * Salta jugadores que abandonaron (`left: true`) o están desconectados (`connected: false`).
   */
  advanceTurn() {
    const total = this.state.players.length;
    if (total === 0) {
      this.state.currentTurnIndex = null;
      this.state.turnPhase = null;
      return;
    }

    const startIdx = this.state.currentTurnIndex ?? -1;

    // 1. Preferir el siguiente jugador activo y conectado
    for (let step = 1; step <= total; step++) {
      const idx = (startIdx + step) % total;
      const candidate = this.state.players[idx];
      if (!candidate.left && candidate.connected) {
        this.state.currentTurnIndex = idx;
        this.state.turnPhase = TURN_PHASE.ROLL;
        return;
      }
    }

    // 2. Fallback: si todos los jugadores activos están temporalmente desconectados
    for (let step = 1; step <= total; step++) {
      const idx = (startIdx + step) % total;
      const candidate = this.state.players[idx];
      if (!candidate.left) {
        this.state.currentTurnIndex = idx;
        this.state.turnPhase = TURN_PHASE.ROLL;
        return;
      }
    }

    this.state.currentTurnIndex = null;
    this.state.turnPhase = null;
  }

  /**
   * Construye el registro estructurado de la partida para su persistencia en scores.json.
   */
  buildMatchRecord(status, winner) {
    const scoredPlayers = this.state.players
      .map((p) => {
        const isWinner = Boolean(winner && winner.userId === p.userId);
        return {
          userId: p.userId,
          login: p.login,
          nombre: p.nombre,
          apellido: p.apellido,
          color: p.color,
          tokensFinished: p.tokensFinished,
          captures: p.captures,
          score: calculatePlayerScore(p, isWinner)
        };
      })
      .sort((a, b) => b.score - a.score)
      .map((p, idx) => ({
        position: idx + 1,
        ...p
      }));

    return {
      matchId: this.state.matchId,
      status,
      startedAt: this.state.startedAt,
      endedAt: this.state.endedAt,
      totalTurns: this.state.totalTurns,
      winner,
      players: scoredPlayers
    };
  }
}
