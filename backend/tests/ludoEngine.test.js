import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTokenMove,
  calculatePlayerScore,
  createInitialTokens,
  describeTokenPosition,
  evaluateTokenMove,
  getValidMoves,
  isThreeSixesPenalty
} from '../src/engine/ludoEngine.js';
import { FINISH_PROGRESS } from '../src/engine/ludoConstants.js';

describe('Motor de reglas de Ludo (ludoEngine)', () => {
  it('solo permite salir de la base con un 6', () => {
    const tokenInBase = { tokenId: 0, ...describeTokenPosition('red', -1) };

    assert.deepEqual(evaluateTokenMove(tokenInBase, 4), {
      canMove: false,
      targetProgress: null
    });

    assert.deepEqual(evaluateTokenMove(tokenInBase, 6), {
      canMove: true,
      targetProgress: 0
    });
  });

  it('mapea correctamente boardIndex, pasillo privado y meta según el color', () => {
    assert.deepEqual(describeTokenPosition('red', 0), {
      zone: 'track',
      progress: 0,
      boardIndex: 0,
      homeIndex: null
    });

    assert.deepEqual(describeTokenPosition('blue', 0), {
      zone: 'track',
      progress: 0,
      boardIndex: 13,
      homeIndex: null
    });

    // Envuelve el circuito de 52 casillas correctamente para azul (13 + 45 = 58 % 52 = 6)
    assert.deepEqual(describeTokenPosition('blue', 45), {
      zone: 'track',
      progress: 45,
      boardIndex: 6,
      homeIndex: null
    });

    // Pasillo privado (progress 51..55 -> homeIndex 0..4)
    assert.deepEqual(describeTokenPosition('yellow', 51), {
      zone: 'home_stretch',
      progress: 51,
      boardIndex: null,
      homeIndex: 0
    });

    assert.deepEqual(describeTokenPosition('yellow', 55), {
      zone: 'home_stretch',
      progress: 55,
      boardIndex: null,
      homeIndex: 4
    });

    // Meta exacta (progress 56)
    assert.deepEqual(describeTokenPosition('green', FINISH_PROGRESS), {
      zone: 'finished',
      progress: 56,
      boardIndex: null,
      homeIndex: null
    });
  });

  it('exige tirada exacta para entrar a la meta (no permite pasarse de 56)', () => {
    const tokenNearFinish = { tokenId: 0, ...describeTokenPosition('red', 54) };

    assert.equal(evaluateTokenMove(tokenNearFinish, 3).canMove, false);
    assert.deepEqual(evaluateTokenMove(tokenNearFinish, 2), {
      canMove: true,
      targetProgress: 56
    });
  });

  it('captura fichas rivales en casillas no seguras y otorga turno extra', () => {
    const redPlayer = {
      userId: 'u1',
      color: 'red',
      captures: 0,
      tokensFinished: 0,
      tokens: createInitialTokens('red')
    };
    const bluePlayer = {
      userId: 'u2',
      color: 'blue',
      captures: 0,
      tokensFinished: 0,
      tokens: createInitialTokens('blue')
    };

    // Rojo en casilla 10 (progress 10); Azul en casilla 14 (progress 1, no segura)
    Object.assign(redPlayer.tokens[0], describeTokenPosition('red', 10));
    Object.assign(bluePlayer.tokens[0], describeTokenPosition('blue', 1)); // boardIndex 14

    const result = applyTokenMove([redPlayer, bluePlayer], 0, 0, 4);

    assert.equal(result.to.boardIndex, 14);
    assert.equal(result.captured.length, 1);
    assert.equal(result.captured[0].userId, 'u2');
    assert.equal(result.extraTurn, true);
    assert.equal(redPlayer.captures, 1);
    assert.equal(bluePlayer.tokens[0].zone, 'base');
    assert.equal(bluePlayer.tokens[0].progress, -1);
  });

  it('NO captura fichas rivales en casillas seguras', () => {
    const redPlayer = {
      userId: 'u1',
      color: 'red',
      captures: 0,
      tokensFinished: 0,
      tokens: createInitialTokens('red')
    };
    const bluePlayer = {
      userId: 'u2',
      color: 'blue',
      captures: 0,
      tokensFinished: 0,
      tokens: createInitialTokens('blue')
    };

    // Casilla 13 es segura (salida de azul)
    Object.assign(redPlayer.tokens[0], describeTokenPosition('red', 10));
    Object.assign(bluePlayer.tokens[0], describeTokenPosition('blue', 0)); // boardIndex 13

    const result = applyTokenMove([redPlayer, bluePlayer], 0, 0, 3);

    assert.equal(result.to.boardIndex, 13);
    assert.equal(result.captured.length, 0);
    assert.equal(result.extraTurn, false);
    assert.equal(bluePlayer.tokens[0].zone, 'track');
  });

  it('detecta victoria cuando las 4 fichas llegan a la meta y calcula puntaje', () => {
    const redPlayer = {
      userId: 'u1',
      color: 'red',
      captures: 2,
      tokensFinished: 3,
      tokens: createInitialTokens('red')
    };
    Object.assign(redPlayer.tokens[0], describeTokenPosition('red', 56));
    Object.assign(redPlayer.tokens[1], describeTokenPosition('red', 56));
    Object.assign(redPlayer.tokens[2], describeTokenPosition('red', 56));
    Object.assign(redPlayer.tokens[3], describeTokenPosition('red', 54));

    const moves = getValidMoves(redPlayer, 2);
    assert.equal(moves.length, 1);
    assert.equal(moves[0].tokenId, 3);

    const outcome = applyTokenMove([redPlayer], 0, 3, 2);
    assert.equal(outcome.reachedFinish, true);
    assert.equal(outcome.hasWon, true);
    assert.equal(outcome.extraTurn, false);
    assert.equal(redPlayer.tokensFinished, 4);

    // 4*100 + 2*25 + 200 (ganador) + 4*56 = 400 + 50 + 200 + 224 = 874
    assert.equal(calculatePlayerScore(redPlayer, true), 874);
  });

  it('penaliza al alcanzar tres 6 consecutivos', () => {
    assert.equal(isThreeSixesPenalty(2), false);
    assert.equal(isThreeSixesPenalty(3), true);
  });
});
