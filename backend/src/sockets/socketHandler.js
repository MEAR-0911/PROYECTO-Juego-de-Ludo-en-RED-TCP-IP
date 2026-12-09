import { ApiError } from '../utils/ApiError.js';

/**
 * Extrae el token JWT del handshake de Socket.IO.
 * Acepta `socket.handshake.auth.token` o el encabezado `Authorization: Bearer <token>`.
 * @param {import('socket.io').Socket} socket
 * @returns {string | null}
 */
function extractSocketToken(socket) {
  if (socket.handshake.auth?.token) {
    return String(socket.handshake.auth.token);
  }
  const authHeader = socket.handshake.headers?.authorization || '';
  const [scheme, token] = authHeader.split(' ');
  if (scheme === 'Bearer' && token) {
    return token;
  }
  return null;
}

/**
 * Formatea cualquier error en una respuesta consistente para callbacks/eventos de socket.
 * @param {unknown} err
 */
function formatSocketError(err) {
  if (err instanceof ApiError) {
    return {
      code: err.code,
      message: err.message
    };
  }
  return {
    code: 'INTERNAL_ERROR',
    message: err instanceof Error ? err.message : 'Error interno del servidor'
  };
}

/**
 * Configura la capa de comunicación en tiempo real con Socket.IO:
 * - Autentica cada socket mediante JWT en el handshake.
 * - Suscribe eventos del GameService para hacer broadcast automático a todos los clientes.
 * - Expone los eventos de cliente (`game:join`, `game:leave`, `game:roll`, `game:move`, `game:sync`).
 *
 * @param {import('socket.io').Server} io
 * @param {{ authService: import('../services/authService.js').AuthService, gameService: import('../services/gameService.js').GameService }} services
 */
export function registerSocketHandlers(io, { authService, gameService }) {
  // Middleware de autenticación JWT en la conexión del socket
  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      const user = await authService.verifyTokenAndGetUser(token);
      socket.data.user = user;
      next();
    } catch (err) {
      next(new Error(err.message || 'No autorizado'));
    }
  });

  // Reenvía automáticamente los eventos emitidos por GameService a todos los clientes conectados
  gameService.on('stateChanged', (state) => {
    io.emit('game:state', state);
  });

  gameService.on('gameStarted', (state) => {
    io.emit('game:started', state);
  });

  gameService.on('gameStopped', (payload) => {
    io.emit('game:stopped', payload);
  });

  gameService.on('diceRolled', (payload) => {
    io.emit('game:diceRolled', payload);
  });

  gameService.on('tokenMoved', (payload) => {
    io.emit('game:tokenMoved', payload);
  });

  gameService.on('gameFinished', (payload) => {
    io.emit('game:finished', payload);
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;

    // Si el usuario ya era parte de la sala/partida, marca su reconexión
    gameService.setPlayerConnection(user.id, true);

    // Envía inmediatamente el estado actual del tablero al cliente recién conectado
    socket.emit('game:state', gameService.getState());

    /**
     * Evento: `game:sync`
     * Solicita el estado completo actualizado del juego.
     */
    socket.on('game:sync', (ack) => {
      const state = gameService.getState();
      if (typeof ack === 'function') {
        ack({ ok: true, data: { state } });
      } else {
        socket.emit('game:state', state);
      }
    });

    /**
     * Evento: `game:join`
     * Payload opcional: `{ preferredColor?: 'red' | 'blue' | 'yellow' | 'green' }`
     */
    socket.on('game:join', (payload, ack) => {
      const callback = typeof payload === 'function' ? payload : ack;
      const options = typeof payload === 'object' && payload !== null ? payload : {};

      try {
        const result = gameService.joinGame(user, options);
        if (typeof callback === 'function') {
          callback({ ok: true, data: result });
        }
      } catch (err) {
        const error = formatSocketError(err);
        socket.emit('game:error', error);
        if (typeof callback === 'function') {
          callback({ ok: false, error });
        }
      }
    });

    /**
     * Evento: `game:leave`
     * Sale de la sala de espera o abandona la partida en curso.
     */
    socket.on('game:leave', async (ack) => {
      try {
        const state = await gameService.leaveGame(user.id);
        if (typeof ack === 'function') {
          ack({ ok: true, data: { state } });
        }
      } catch (err) {
        const error = formatSocketError(err);
        socket.emit('game:error', error);
        if (typeof ack === 'function') {
          ack({ ok: false, error });
        }
      }
    });

    /**
     * Evento: `game:roll`
     * Lanza el dado si es el turno del usuario y corresponde la fase de lanzamiento.
     */
    socket.on('game:roll', (ack) => {
      try {
        const result = gameService.rollDice(user.id);
        if (typeof ack === 'function') {
          ack({ ok: true, data: result });
        }
      } catch (err) {
        const error = formatSocketError(err);
        socket.emit('game:error', error);
        if (typeof ack === 'function') {
          ack({ ok: false, error });
        }
      }
    });

    /**
     * Evento: `game:move`
     * Payload requerido: `{ tokenId: 0 | 1 | 2 | 3 }`
     */
    socket.on('game:move', async (payload, ack) => {
      try {
        const tokenId = payload?.tokenId;
        const result = await gameService.moveToken(user.id, tokenId);
        if (typeof ack === 'function') {
          ack({ ok: true, data: result });
        }
      } catch (err) {
        const error = formatSocketError(err);
        socket.emit('game:error', error);
        if (typeof ack === 'function') {
          ack({ ok: false, error });
        }
      }
    });

    socket.on('disconnect', () => {
      gameService.setPlayerConnection(user.id, false);
    });
  });
}
