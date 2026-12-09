import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { io as createSocketClient } from 'socket.io-client';
import { createServerContext } from '../src/app.js';
import { calculatePlayerScore } from '../src/engine/ludoEngine.js';

/**
 * Helper para emitir eventos Socket.IO y esperar su acknowledgement.
 */
function emitWithAck(socket, event, payload) {
  return new Promise((resolve) => {
    if (payload !== undefined) {
      socket.emit(event, payload, resolve);
    } else {
      socket.emit(event, resolve);
    }
  });
}

describe('Simulación completa de partida de 3 jugadores (inicio a victoria)', () => {
  let tmpDir;
  let context;
  let baseUrl;
  let openSockets;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ludo-3p-sim-test-'));
    openSockets = [];

    // Usa el dado aleatorio estándar real (sin inyectar diceRoller)
    context = await createServerContext({ dataDir: tmpDir });

    await new Promise((resolve) => {
      context.httpServer.listen(0, '127.0.0.1', resolve);
    });
    const { port } = context.httpServer.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    for (const s of openSockets) {
      if (s.connected) s.disconnect();
    }
    await new Promise((resolve) => context.io.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  async function api(method, endpoint, { token, body } = {}) {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
    const json = await res.json();
    return { status: res.status, json };
  }

  function connectSocket(token) {
    return new Promise((resolve, reject) => {
      const socket = createSocketClient(baseUrl, {
        auth: { token },
        transports: ['websocket'],
        reconnection: false
      });
      openSockets.push(socket);
      socket.on('connect', () => resolve(socket));
      socket.on('connect_error', (err) => reject(err));
    });
  }

  it('ejecuta una partida completa de 3 jugadores validando reglas, reconexión, victoria, puntajes y reinicio', async () => {
    // 1. Health check y login de administrador
    const health = await api('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);

    const adminLogin = await api('POST', '/api/auth/login', {
      body: { login: 'admin', clave: 'admin123' }
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.json.data.token;

    // 2. Crear 3 jugadores y 1 usuario adicional para probar bloqueo de ingreso tardío
    const playerDefs = [
      { nombre: 'Alice', apellido: 'Red', login: 'alice', clave: 'pass1234', color: 'red' },
      { nombre: 'Bob', apellido: 'Blue', login: 'bob', clave: 'pass1234', color: 'blue' },
      { nombre: 'Carol', apellido: 'Yellow', login: 'carol', clave: 'pass1234', color: 'yellow' }
    ];

    const players = [];
    for (const def of playerDefs) {
      const created = await api('POST', '/api/users', {
        token: adminToken,
        body: { nombre: def.nombre, apellido: def.apellido, login: def.login, clave: def.clave }
      });
      assert.equal(created.status, 201);

      const loginRes = await api('POST', '/api/auth/login', {
        body: { login: def.login, clave: def.clave }
      });
      assert.equal(loginRes.status, 200);

      const socket = await connectSocket(loginRes.json.data.token);
      let resolveFinished;
      const finishedPromise = new Promise((resolve) => {
        resolveFinished = resolve;
      });
      socket.on('game:finished', (payload) => resolveFinished(payload));

      players.push({
        id: created.json.data.user.id,
        login: def.login,
        preferredColor: def.color,
        token: loginRes.json.data.token,
        socket,
        finishedPromise,
        resolveFinished
      });
    }

    const lateUserRes = await api('POST', '/api/users', {
      token: adminToken,
      body: { nombre: 'Dave', apellido: 'Late', login: 'dave', clave: 'pass1234' }
    });
    assert.equal(lateUserRes.status, 201);
    const lateLogin = await api('POST', '/api/auth/login', {
      body: { login: 'dave', clave: 'pass1234' }
    });
    const lateToken = lateLogin.json.data.token;

    // 3. Unirse a la sala y verificar mínimo de jugadores y control de rol
    const join0 = await emitWithAck(players[0].socket, 'game:join', {
      preferredColor: players[0].preferredColor
    });
    assert.equal(join0.ok, true);
    assert.equal(join0.data.player.color, 'red');

    const earlyStart = await api('POST', '/api/game/start', { token: adminToken });
    assert.equal(earlyStart.status, 400);
    assert.equal(earlyStart.json.error.code, 'NOT_ENOUGH_PLAYERS');

    for (let i = 1; i < players.length; i++) {
      const joinRes = await emitWithAck(players[i].socket, 'game:join', {
        preferredColor: players[i].preferredColor
      });
      assert.equal(joinRes.ok, true);
      assert.equal(joinRes.data.player.color, players[i].preferredColor);
    }

    const playerStartAttempt = await api('POST', '/api/game/start', { token: players[0].token });
    assert.equal(playerStartAttempt.status, 403);

    // 4. Iniciar partida y verificar broadcast `game:started` en los 3 sockets
    const startedPromises = players.map(
      (p) => new Promise((resolve) => p.socket.once('game:started', resolve))
    );
    const startRes = await api('POST', '/api/game/start', { token: adminToken });
    assert.equal(startRes.status, 200);

    const startedStates = await Promise.all(startedPromises);
    for (const s of startedStates) {
      assert.equal(s.status, 'playing');
      assert.equal(s.players.length, 3);
      assert.equal(s.currentTurn.login, 'alice');
    }

    // Un 4to usuario no puede entrar una vez iniciada la partida
    const lateJoinRes = await api('POST', '/api/game/join', { token: lateToken });
    assert.equal(lateJoinRes.status, 409);
    assert.equal(lateJoinRes.json.error.code, 'GAME_NOT_WAITING');

    // 5. Jugar la partida completa hasta alcanzar condición de victoria
    const ruleChecks = {
      notYourTurnChecked: false,
      moveBeforeRollChecked: false,
      doubleRollChecked: false,
      invalidTokenIdChecked: false,
      invalidMoveChecked: false,
      reconnectChecked: false
    };

    let state = startRes.json.data.state;
    const MAX_ITERATIONS = 5000;
    let iterations = 0;

    while (state.status === 'playing' && iterations < MAX_ITERATIONS) {
      iterations += 1;
      const activeIdx = state.currentTurn.playerIndex;
      const activePlayer = players[activeIdx];
      const otherPlayer = players[(activeIdx + 1) % players.length];

      // Regla: jugador fuera de turno no puede lanzar
      if (!ruleChecks.notYourTurnChecked) {
        const badRoll = await emitWithAck(otherPlayer.socket, 'game:roll');
        assert.equal(badRoll.ok, false);
        assert.equal(badRoll.error.code, 'NOT_YOUR_TURN');
        ruleChecks.notYourTurnChecked = true;
      }

      // Regla: no se puede mover antes de lanzar el dado
      if (!ruleChecks.moveBeforeRollChecked) {
        const badMove = await emitWithAck(activePlayer.socket, 'game:move', { tokenId: 0 });
        assert.equal(badMove.ok, false);
        assert.equal(badMove.error.code, 'INVALID_TURN_PHASE');
        ruleChecks.moveBeforeRollChecked = true;
      }

      // Resiliencia: desconexión y reconexión de un jugador a mitad de partida
      if (!ruleChecks.reconnectChecked && iterations === 20) {
        const disconnectedPlayer = otherPlayer;
        const disconnectDone = new Promise((resolve) => {
          activePlayer.socket.on('game:state', function handler(st) {
            const pState = st.players.find((pl) => pl.userId === disconnectedPlayer.id);
            if (pState && pState.connected === false) {
              activePlayer.socket.off('game:state', handler);
              resolve(st);
            }
          });
        });

        disconnectedPlayer.socket.disconnect();
        await disconnectDone;

        const newSocket = await connectSocket(disconnectedPlayer.token);
        newSocket.on('game:finished', (payload) => disconnectedPlayer.resolveFinished(payload));
        disconnectedPlayer.socket = newSocket;

        const syncRes = await emitWithAck(newSocket, 'game:sync');
        assert.equal(syncRes.ok, true);
        const reconnectedState = syncRes.data.state.players.find(
          (pl) => pl.userId === disconnectedPlayer.id
        );
        assert.equal(reconnectedState.connected, true);
        ruleChecks.reconnectChecked = true;
      }

      // Lanzar dado
      const rollRes = await emitWithAck(activePlayer.socket, 'game:roll');
      assert.equal(rollRes.ok, true);
      assert.ok(rollRes.data.diceValue >= 1 && rollRes.data.diceValue <= 6);

      if (rollRes.data.autoPassed) {
        assert.ok(
          rollRes.data.reason === 'NO_VALID_MOVES' ||
            rollRes.data.reason === 'THREE_CONSECUTIVE_SIXES'
        );
        state = rollRes.data.state;
        continue;
      }

      const validMoves = rollRes.data.validMoves;
      assert.ok(validMoves.length > 0);

      // Regla: no se puede lanzar dos veces en fase de movimiento
      if (!ruleChecks.doubleRollChecked) {
        const doubleRoll = await emitWithAck(activePlayer.socket, 'game:roll');
        assert.equal(doubleRoll.ok, false);
        assert.equal(doubleRoll.error.code, 'INVALID_TURN_PHASE');
        ruleChecks.doubleRollChecked = true;
      }

      // Regla: tokenId fuera de rango (0..3) es rechazado
      if (!ruleChecks.invalidTokenIdChecked) {
        const badId = await emitWithAck(activePlayer.socket, 'game:move', { tokenId: 99 });
        assert.equal(badId.ok, false);
        assert.equal(badId.error.code, 'INVALID_TOKEN_ID');
        ruleChecks.invalidTokenIdChecked = true;
      }

      // Regla: mover una ficha no incluida en validMoves es rechazado
      if (!ruleChecks.invalidMoveChecked && validMoves.length < 4) {
        const validSet = new Set(validMoves.map((m) => m.tokenId));
        const illegalTokenId = [0, 1, 2, 3].find((id) => !validSet.has(id));
        const illegalMove = await emitWithAck(activePlayer.socket, 'game:move', {
          tokenId: illegalTokenId
        });
        assert.equal(illegalMove.ok, false);
        assert.equal(illegalMove.error.code, 'INVALID_MOVE');
        ruleChecks.invalidMoveChecked = true;
      }

      // Heurística de jugada: priorizar captura > meta > salir de base > ficha más avanzada
      const opponentTrackIndices = new Set();
      for (const pl of state.players) {
        if (pl.userId === activePlayer.id) continue;
        for (const t of pl.tokens) {
          if (t.zone === 'track' && t.boardIndex !== null) {
            opponentTrackIndices.add(t.boardIndex);
          }
        }
      }
      const safeSet = new Set(state.boardConfig.safeSquares);
      const isCaptureMove = (m) =>
        m.to.zone === 'track' &&
        !safeSet.has(m.to.boardIndex) &&
        opponentTrackIndices.has(m.to.boardIndex);

      const chosen = validMoves.slice().sort((a, b) => {
        const capDiff = Number(isCaptureMove(b)) - Number(isCaptureMove(a));
        if (capDiff !== 0) return capDiff;
        if (a.to.zone === 'finished' && b.to.zone !== 'finished') return -1;
        if (b.to.zone === 'finished' && a.to.zone !== 'finished') return 1;
        if (a.from.zone === 'base' && b.from.zone !== 'base') return -1;
        if (b.from.zone === 'base' && a.from.zone !== 'base') return 1;
        return b.to.progress - a.to.progress;
      })[0];

      const moveRes = await emitWithAck(activePlayer.socket, 'game:move', {
        tokenId: chosen.tokenId
      });
      assert.equal(moveRes.ok, true);
      state = moveRes.data.state;
    }

    // 6. Verificar victoria, broadcasts finales, puntajes y persistencia
    assert.equal(state.status, 'finished', `La partida no finalizó en ${MAX_ITERATIONS} turnos`);
    assert.ok(state.winner);

    for (const [check, passed] of Object.entries(ruleChecks)) {
      assert.equal(passed, true, `La validación de regla "${check}" no se ejecutó`);
    }

    const winnerState = state.players.find((p) => p.userId === state.winner.userId);
    assert.equal(winnerState.tokensFinished, 4);
    for (const token of winnerState.tokens) {
      assert.equal(token.zone, 'finished');
      assert.equal(token.progress, 56);
    }

    const finishedPayloads = await Promise.all(players.map((p) => p.finishedPromise));
    for (const payload of finishedPayloads) {
      assert.equal(payload.winner.userId, state.winner.userId);
      assert.ok(payload.matchRecord);
    }

    // No se puede lanzar el dado tras finalizar la partida
    const postFinishRoll = await emitWithAck(players[0].socket, 'game:roll');
    assert.equal(postFinishRoll.ok, false);
    assert.equal(postFinishRoll.error.code, 'GAME_NOT_PLAYING');

    // Verificar endpoints de puntajes y fórmula de cálculo
    const matchesRes = await api('GET', '/api/scores/matches', { token: players[0].token });
    assert.equal(matchesRes.status, 200);
    assert.equal(matchesRes.json.data.matches.length, 1);
    const savedMatch = matchesRes.json.data.matches[0];
    assert.equal(savedMatch.status, 'finished');
    assert.equal(savedMatch.winner.userId, state.winner.userId);
    assert.equal(savedMatch.players.length, 3);

    for (const sp of savedMatch.players) {
      const pState = state.players.find((p) => p.userId === sp.userId);
      const expectedScore = calculatePlayerScore(pState, sp.userId === state.winner.userId);
      assert.equal(sp.score, expectedScore);
    }

    const leaderboardRes = await api('GET', '/api/scores/leaderboard', { token: players[0].token });
    assert.equal(leaderboardRes.status, 200);
    assert.equal(leaderboardRes.json.data.leaderboard.length, 3);
    assert.equal(leaderboardRes.json.data.leaderboard[0].userId, state.winner.userId);
    assert.equal(leaderboardRes.json.data.leaderboard[0].wins, 1);

    const winnerStatsRes = await api('GET', `/api/scores/players/${state.winner.userId}`, {
      token: players[0].token
    });
    assert.equal(winnerStatsRes.status, 200);
    assert.equal(winnerStatsRes.json.data.stats.gamesPlayed, 1);
    assert.equal(winnerStatsRes.json.data.stats.wins, 1);

    const diskScores = JSON.parse(await fs.readFile(path.join(tmpDir, 'scores.json'), 'utf-8'));
    assert.equal(diskScores.matches.length, 1);

    // 7. Reiniciar sala conservando jugadores
    const resetRes = await api('POST', '/api/game/reset', {
      token: adminToken,
      body: { keepPlayers: true }
    });
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.json.data.state.status, 'waiting');
    assert.equal(resetRes.json.data.state.players.length, 3);
    for (const p of resetRes.json.data.state.players) {
      assert.equal(p.tokensFinished, 0);
      assert.equal(p.captures, 0);
      assert.ok(p.tokens.every((t) => t.zone === 'base' && t.progress === -1));
    }
  });

  it('maneja desconexión en turno activo (salta turnos hasta reconectar) y abandono mid-game (victoria por abandono)', async () => {
    const adminLogin = await api('POST', '/api/auth/login', {
      body: { login: 'admin', clave: 'admin123' }
    });
    const adminToken = adminLogin.json.data.token;

    const defs = [
      { nombre: 'Alice', apellido: 'Red', login: 'alice', clave: 'pass1234', color: 'red' },
      { nombre: 'Bob', apellido: 'Blue', login: 'bob', clave: 'pass1234', color: 'blue' },
      { nombre: 'Carol', apellido: 'Yellow', login: 'carol', clave: 'pass1234', color: 'yellow' }
    ];

    const players = [];
    for (const def of defs) {
      const created = await api('POST', '/api/users', {
        token: adminToken,
        body: { nombre: def.nombre, apellido: def.apellido, login: def.login, clave: def.clave }
      });
      const loginRes = await api('POST', '/api/auth/login', {
        body: { login: def.login, clave: def.clave }
      });
      const socket = await connectSocket(loginRes.json.data.token);
      await emitWithAck(socket, 'game:join', { preferredColor: def.color });
      players.push({
        id: created.json.data.user.id,
        login: def.login,
        color: def.color,
        token: loginRes.json.data.token,
        socket
      });
    }

    const startRes = await api('POST', '/api/game/start', { token: adminToken });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.json.data.state.currentTurn.login, 'alice');

    // 1. Alice se desconecta justo en SU turno -> el turno debe pasar automáticamente a Bob
    const turnPassedToBob = new Promise((resolve) => {
      players[1].socket.on('game:state', function handler(st) {
        if (st.currentTurn?.login === 'bob') {
          players[1].socket.off('game:state', handler);
          resolve(st);
        }
      });
    });
    players[0].socket.disconnect();
    const stateAfterDisconnect = await turnPassedToBob;
    assert.equal(stateAfterDisconnect.currentTurn.login, 'bob');
    assert.equal(
      stateAfterDisconnect.players.find((p) => p.login === 'alice').connected,
      false
    );

    // 2. Alice se reconecta antes de continuar -> vuelve a estar conectada
    players[0].socket = await connectSocket(players[0].token);
    const syncAfterReconnect = await emitWithAck(players[0].socket, 'game:sync');
    assert.equal(
      syncAfterReconnect.data.state.players.find((p) => p.login === 'alice').connected,
      true
    );

    // 3. Bob abandona explícitamente en su turno (`game:leave`) -> el turno pasa a Carol y Bob no puede volver a unirse
    const bobLeave = await emitWithAck(players[1].socket, 'game:leave');
    assert.equal(bobLeave.ok, true);
    assert.equal(bobLeave.data.state.status, 'playing');
    assert.equal(bobLeave.data.state.currentTurn.login, 'carol');
    assert.equal(bobLeave.data.state.players.find((p) => p.login === 'bob').left, true);

    const bobRejoin = await emitWithAck(players[1].socket, 'game:join', { preferredColor: 'blue' });
    assert.equal(bobRejoin.ok, false);
    assert.equal(bobRejoin.error.code, 'PLAYER_LEFT_GAME');

    // 4. Carol abandona -> solo queda Alice activa, así que Alice gana automáticamente por abandono
    const finishedPromise = new Promise((resolve) => {
      players[0].socket.once('game:finished', resolve);
    });
    const carolLeave = await emitWithAck(players[2].socket, 'game:leave');
    assert.equal(carolLeave.ok, true);
    assert.equal(carolLeave.data.state.status, 'finished');
    assert.equal(carolLeave.data.state.winner.login, 'alice');

    const finishedPayload = await finishedPromise;
    assert.equal(finishedPayload.winner.login, 'alice');
    assert.equal(finishedPayload.reason, 'OPPONENTS_LEFT');
    assert.ok(finishedPayload.matchRecord);

    // 5. Puntaje persistido en disco
    const savedScores = JSON.parse(await fs.readFile(path.join(tmpDir, 'scores.json'), 'utf-8'));
    assert.equal(savedScores.matches.length, 1);
    assert.equal(savedScores.matches[0].winner.login, 'alice');
  });
});
