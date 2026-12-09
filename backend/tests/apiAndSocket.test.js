import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { io as createSocketClient } from 'socket.io-client';
import { createServerContext } from '../src/app.js';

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

describe('Integración API REST + Socket.IO + Persistencia JSON', () => {
  let tmpDir;
  let context;
  let baseUrl;
  let diceQueue;
  let openSockets;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ludo-backend-test-'));
    diceQueue = [];
    openSockets = [];

    const diceRoller = () => (diceQueue.length > 0 ? diceQueue.shift() : 1);
    context = await createServerContext({
      dataDir: tmpDir,
      diceRoller
    });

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

  it('gestiona login, CRUD de usuarios, partida por Socket.IO y persistencia de puntajes', async () => {
    // 1. Login del administrador por defecto
    const adminLogin = await api('POST', '/api/auth/login', {
      body: { login: 'admin', clave: 'admin123' }
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.json.ok, true);
    const adminToken = adminLogin.json.data.token;

    // 2. El administrador crea dos jugadores
    const p1Res = await api('POST', '/api/users', {
      token: adminToken,
      body: { nombre: 'Ana', apellido: 'Gómez', login: 'anag', clave: 'password1' }
    });
    assert.equal(p1Res.status, 201);
    const p1Id = p1Res.json.data.user.id;

    const p2Res = await api('POST', '/api/users', {
      token: adminToken,
      body: { nombre: 'Luis', apellido: 'Pérez', login: 'luisp', clave: 'password2' }
    });
    assert.equal(p2Res.status, 201);

    // 3. Login de los jugadores
    const p1Login = await api('POST', '/api/auth/login', {
      body: { login: 'anag', clave: 'password1' }
    });
    const p2Login = await api('POST', '/api/auth/login', {
      body: { login: 'luisp', clave: 'password2' }
    });
    const p1Token = p1Login.json.data.token;
    const p2Token = p2Login.json.data.token;

    // 4. Un jugador normal no puede acceder a rutas de administrador
    const forbidden = await api('GET', '/api/users', { token: p1Token });
    assert.equal(forbidden.status, 403);

    // 5. Socket sin token debe ser rechazado
    await assert.rejects(() => connectSocket('token-invalido'));

    // 6. Jugadores se conectan por Socket.IO y se unen a la sala
    const s1 = await connectSocket(p1Token);
    const s2 = await connectSocket(p2Token);

    const join1 = await emitWithAck(s1, 'game:join', { preferredColor: 'red' });
    assert.equal(join1.ok, true);
    assert.equal(join1.data.player.color, 'red');

    const join2 = await emitWithAck(s2, 'game:join', { preferredColor: 'blue' });
    assert.equal(join2.ok, true);
    assert.equal(join2.data.player.color, 'blue');

    // 7. El administrador inicia la partida por REST y los sockets reciben `game:started`
    const startedPromise = new Promise((resolve) => s1.once('game:started', resolve));
    const startRes = await api('POST', '/api/game/start', { token: adminToken });
    assert.equal(startRes.status, 200);
    const startedState = await startedPromise;
    assert.equal(startedState.status, 'playing');
    assert.equal(startedState.currentTurn.login, 'anag');

    // 8. Turno de Ana: saca 6 -> saca ficha 0 de la base -> tiene turno extra -> saca 4 -> avanza a progress 4
    diceQueue.push(6, 4);

    const roll1 = await emitWithAck(s1, 'game:roll');
    assert.equal(roll1.ok, true);
    assert.equal(roll1.data.diceValue, 6);
    assert.equal(roll1.data.validMoves.length, 4);

    const move1 = await emitWithAck(s1, 'game:move', { tokenId: 0 });
    assert.equal(move1.ok, true);
    assert.equal(move1.data.to.progress, 0);
    assert.equal(move1.data.extraTurn, true);

    const roll2 = await emitWithAck(s1, 'game:roll');
    assert.equal(roll2.ok, true);
    assert.equal(roll2.data.diceValue, 4);

    const move2 = await emitWithAck(s1, 'game:move', { tokenId: 0 });
    assert.equal(move2.ok, true);
    assert.equal(move2.data.to.progress, 4);
    assert.equal(move2.data.extraTurn, false);
    assert.equal(move2.data.state.currentTurn.login, 'luisp');

    // 9. Turno de Luis: saca 3 (todas las fichas en base -> pasa turno automáticamente)
    diceQueue.push(3);
    const roll3 = await emitWithAck(s2, 'game:roll');
    assert.equal(roll3.ok, true);
    assert.equal(roll3.data.autoPassed, true);
    assert.equal(roll3.data.reason, 'NO_VALID_MOVES');
    assert.equal(roll3.data.state.currentTurn.login, 'anag');

    // 10. El administrador detiene la partida y se persisten los puntajes en scores.json
    const stopRes = await api('POST', '/api/game/stop', {
      token: adminToken,
      body: { reason: 'Fin de demostración en laboratorio' }
    });
    assert.equal(stopRes.status, 200);
    assert.equal(stopRes.json.data.state.status, 'stopped');
    assert.ok(stopRes.json.data.matchRecord);

    // 11. Consultar endpoints de puntajes e historial persistido
    const matchesRes = await api('GET', '/api/scores/matches', { token: p1Token });
    assert.equal(matchesRes.status, 200);
    assert.equal(matchesRes.json.data.matches.length, 1);

    const leaderboardRes = await api('GET', '/api/scores/leaderboard', { token: p1Token });
    assert.equal(leaderboardRes.status, 200);
    assert.equal(leaderboardRes.json.data.leaderboard.length, 2);
    assert.equal(leaderboardRes.json.data.leaderboard[0].login, 'anag');

    const playerStatsRes = await api('GET', `/api/scores/players/${p1Id}`, { token: p1Token });
    assert.equal(playerStatsRes.status, 200);
    assert.equal(playerStatsRes.json.data.stats.gamesPlayed, 1);

    // 12. Verificar que los archivos JSON realmente se escribieron en disco
    const savedScores = JSON.parse(await fs.readFile(path.join(tmpDir, 'scores.json'), 'utf-8'));
    assert.equal(savedScores.matches.length, 1);

    // 13. El administrador puede eliminar un usuario creado
    const delRes = await api('DELETE', `/api/users/${p1Id}`, { token: adminToken });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.json.data.deleted.login, 'anag');
  });
});
