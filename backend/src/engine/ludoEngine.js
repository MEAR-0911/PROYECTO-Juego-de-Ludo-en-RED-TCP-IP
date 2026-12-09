import {
  FINISH_PROGRESS,
  LAST_TRACK_PROGRESS,
  MAX_CONSECUTIVE_SIXES,
  SAFE_SQUARES,
  START_INDEX_BY_COLOR,
  TOKENS_PER_PLAYER,
  TRACK_LENGTH
} from './ludoConstants.js';

/**
 * Calcula la representación detallada de una ficha a partir de su color y progreso.
 * Esto facilita que los clientes frontend dibujen el tablero sin duplicar cálculos.
 *
 * @param {string} color
 * @param {number} progress
 * @returns {{ zone: 'base'|'track'|'home_stretch'|'finished', progress: number, boardIndex: number|null, homeIndex: number|null }}
 */
export function describeTokenPosition(color, progress) {
  if (progress < 0) {
    return { zone: 'base', progress: -1, boardIndex: null, homeIndex: null };
  }
  if (progress <= LAST_TRACK_PROGRESS) {
    const startIndex = START_INDEX_BY_COLOR[color];
    const boardIndex = (startIndex + progress) % TRACK_LENGTH;
    return { zone: 'track', progress, boardIndex, homeIndex: null };
  }
  if (progress < FINISH_PROGRESS) {
    return {
      zone: 'home_stretch',
      progress,
      boardIndex: null,
      homeIndex: progress - (LAST_TRACK_PROGRESS + 1) // 0..4
    };
  }
  return { zone: 'finished', progress: FINISH_PROGRESS, boardIndex: null, homeIndex: null };
}

/**
 * Crea las 4 fichas iniciales en la base para un jugador.
 * @param {string} color
 * @returns {Array<object>}
 */
export function createInitialTokens(color) {
  return Array.from({ length: TOKENS_PER_PLAYER }, (_, tokenId) => ({
    tokenId,
    ...describeTokenPosition(color, -1)
  }));
}

/**
 * Lanza un dado estándar de 6 caras (1..6).
 * @returns {number}
 */
export function rollStandardDice() {
  return Math.floor(Math.random() * 6) + 1;
}

/**
 * Determina si una ficha específica puede moverse con el valor de dado obtenido
 * y cuál sería su nuevo progreso.
 *
 * Reglas:
 * - Para salir de la base (progress === -1) se necesita sacar un 6; pasa a progress = 0.
 * - En el circuito o pasillo privado avanza `progress + diceValue`.
 * - Para entrar a la meta (progress === 56) se requiere tirada exacta (no puede pasarse de 56).
 *
 * @param {object} token
 * @param {number} diceValue
 * @returns {{ canMove: boolean, targetProgress: number | null }}
 */
export function evaluateTokenMove(token, diceValue) {
  if (token.progress === FINISH_PROGRESS) {
    return { canMove: false, targetProgress: null };
  }

  if (token.progress === -1) {
    if (diceValue === 6) {
      return { canMove: true, targetProgress: 0 };
    }
    return { canMove: false, targetProgress: null };
  }

  const targetProgress = token.progress + diceValue;
  if (targetProgress > FINISH_PROGRESS) {
    return { canMove: false, targetProgress: null };
  }

  return { canMove: true, targetProgress };
}

/**
 * Calcula todos los movimientos válidos disponibles para un jugador dado un valor de dado.
 *
 * @param {object} player - Jugador activo con su color y arreglo `tokens`
 * @param {number} diceValue - Valor del dado (1..6)
 * @returns {Array<{ tokenId: number, from: object, to: object }>}
 */
export function getValidMoves(player, diceValue) {
  const moves = [];
  for (const token of player.tokens) {
    const { canMove, targetProgress } = evaluateTokenMove(token, diceValue);
    if (canMove) {
      moves.push({
        tokenId: token.tokenId,
        from: describeTokenPosition(player.color, token.progress),
        to: describeTokenPosition(player.color, targetProgress)
      });
    }
  }
  return moves;
}

/**
 * Aplica el movimiento de una ficha en el estado de los jugadores, resolviendo:
 * - Actualización de coordenadas de la ficha.
 * - Captura de fichas rivales si aterriza en una casilla no segura del circuito principal.
 * - Detección de llegada a meta y condición de victoria (las 4 fichas en meta).
 * - Determinación de turno extra (sacar 6, capturar ficha o llevar ficha a meta).
 *
 * @param {Array<object>} players - Arreglo de jugadores en la partida
 * @param {number} playerIndex - Índice del jugador que mueve
 * @param {number} tokenId - ID de la ficha (0..3)
 * @param {number} diceValue - Valor del dado (1..6)
 * @returns {{
 *   tokenId: number,
 *   from: object,
 *   to: object,
 *   captured: Array<{ userId: string, color: string, tokenId: number }>,
 *   reachedFinish: boolean,
 *   extraTurn: boolean,
 *   hasWon: boolean
 * }}
 */
export function applyTokenMove(players, playerIndex, tokenId, diceValue) {
  const player = players[playerIndex];
  const token = player.tokens.find((t) => t.tokenId === tokenId);
  if (!token) {
    throw new Error(`Ficha inválida: ${tokenId}`);
  }

  const { canMove, targetProgress } = evaluateTokenMove(token, diceValue);
  if (!canMove) {
    throw new Error(`La ficha ${tokenId} no puede moverse con un ${diceValue}`);
  }

  const from = describeTokenPosition(player.color, token.progress);
  const to = describeTokenPosition(player.color, targetProgress);

  // Actualizar la posición de la ficha movida
  Object.assign(token, to);

  // Resolver capturas en casillas no seguras del circuito principal
  const captured = [];
  if (to.zone === 'track' && !SAFE_SQUARES.has(to.boardIndex)) {
    for (let i = 0; i < players.length; i++) {
      if (i === playerIndex) continue;
      const opponent = players[i];
      for (const oppToken of opponent.tokens) {
        if (oppToken.zone === 'track' && oppToken.boardIndex === to.boardIndex) {
          Object.assign(oppToken, describeTokenPosition(opponent.color, -1));
          captured.push({
            userId: opponent.userId,
            color: opponent.color,
            tokenId: oppToken.tokenId
          });
        }
      }
    }
  }

  if (captured.length > 0) {
    player.captures += captured.length;
  }

  const reachedFinish = to.zone === 'finished';
  const finishedCount = player.tokens.filter((t) => t.zone === 'finished').length;
  player.tokensFinished = finishedCount;

  const hasWon = finishedCount === TOKENS_PER_PLAYER;
  const extraTurn = !hasWon && (diceValue === 6 || captured.length > 0 || reachedFinish);

  return {
    tokenId,
    from,
    to,
    captured,
    reachedFinish,
    extraTurn,
    hasWon
  };
}

/**
 * Verifica si se alcanzó el límite de tres 6 consecutivos (pérdida automática de turno).
 * @param {number} consecutiveSixes
 * @returns {boolean}
 */
export function isThreeSixesPenalty(consecutiveSixes) {
  return consecutiveSixes >= MAX_CONSECUTIVE_SIXES;
}

/**
 * Calcula el puntaje de un jugador al finalizar o detener la partida.
 * Fórmula transparente:
 * - 100 puntos por cada ficha llevada a la meta
 * - 25 puntos por cada captura realizada
 * - 200 puntos de bonificación al ganador
 * - + suma del progreso de fichas fuera de base (para desempatar posiciones)
 *
 * @param {object} player
 * @param {boolean} isWinner
 * @returns {number}
 */
export function calculatePlayerScore(player, isWinner) {
  const tokensFinished = player.tokens.filter((t) => t.zone === 'finished').length;
  const progressPoints = player.tokens.reduce(
    (acc, token) => acc + (token.progress > 0 ? token.progress : 0),
    0
  );
  return tokensFinished * 100 + player.captures * 25 + (isWinner ? 200 : 0) + progressPoints;
}
