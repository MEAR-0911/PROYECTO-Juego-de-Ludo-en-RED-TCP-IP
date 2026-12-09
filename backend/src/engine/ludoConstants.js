/**
 * Constantes del tablero y reglas estándar del juego de Ludo.
 *
 * Distribución del tablero (en sentido horario, acorde al diagrama del enunciado):
 * - Rojo (red): esquina inferior izquierda, casilla de salida 0
 * - Azul (blue): esquina superior izquierda, casilla de salida 13
 * - Amarillo (yellow): esquina superior derecha, casilla de salida 26
 * - Verde (green): esquina inferior derecha, casilla de salida 39
 *
 * Recorrido de cada ficha (campo `progress`):
 * - -1      : En la base (cárcel / casa inicial)
 * - 0 .. 50 : Recorrido en el circuito principal de 52 casillas (51 pasos antes de entrar al pasillo)
 * - 51 .. 55: Pasillo privado de color (5 casillas exclusivas del jugador)
 * - 56      : Meta central (ficha completada)
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const TOKENS_PER_PLAYER = 4;

export const TRACK_LENGTH = 52;
export const LAST_TRACK_PROGRESS = 50;
export const HOME_STRETCH_LENGTH = 5;
export const FINISH_PROGRESS = 56; // 51..55 son el pasillo privado; 56 es la meta

export const MAX_CONSECUTIVE_SIXES = 3;

export const PLAYER_COLORS = ['red', 'blue', 'yellow', 'green'];

/**
 * Índice absoluto (0..51) de la casilla de salida en el circuito principal para cada color.
 */
export const START_INDEX_BY_COLOR = {
  red: 0,
  blue: 13,
  yellow: 26,
  green: 39
};

/**
 * Casillas seguras (salidas de cada color + 4 casillas estrella).
 * En estas casillas ninguna ficha puede ser capturada.
 */
export const SAFE_SQUARES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

/**
 * Posibles estados del ciclo de vida de la partida.
 */
export const GAME_STATUS = {
  WAITING: 'waiting',
  PLAYING: 'playing',
  FINISHED: 'finished',
  STOPPED: 'stopped'
};

/**
 * Fases dentro del turno activo de un jugador.
 */
export const TURN_PHASE = {
  ROLL: 'roll',
  MOVE: 'move'
};
