'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { playGame } = require('../tools/bot.js');

test('an automatic player finishes the game in a sensible number of dives', () => {
  for (const seed of [1, 2, 3]) {
    const { game, dives } = playGame(seed);
    assert.ok(game.won, `seed ${seed}`);
    assert.ok(dives.length >= 7 && dives.length <= 22, `seed ${seed}: ${dives.length} dives`);
  }
});
