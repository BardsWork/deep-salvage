'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Cave = require('../src/rules/cave.js');
const Dive = require('../src/rules/dive.js');
const Upgrades = require('../src/rules/upgrades.js');
const { distances } = require('../tools/bot.js');
const { TILE, W } = Cave;
const still = { x: 0, y: 0 };
const run = (s, seconds, input = still) => { for (let i = 0; i < seconds * 60; i++) Dive.step(s, input); };
// A dive in open water with nothing in it.
function empty(game = Upgrades.newGame()) {
  const s = Dive.start(game, 1);
  s.cave.tiles.fill(0); s.creatures = []; s.cave.loot = []; s.cave.vents = []; s.cave.wrecks = [];
  s.x = 800; s.y = 1000;
  return s;
}

test('one seed always gives the same cave', () => {
  assert.deepStrictEqual(Cave.make(5), Cave.make(5));
  assert.notDeepStrictEqual(Cave.make(5).tiles, Cave.make(6).tiles);
});

test('everything that is not buried can be reached, in 100 caves', () => {
  for (let seed = 0; seed < 100; seed++) {
    const cave = Cave.make(seed), far = distances(cave, W >> 1, 1);
    const reach = (o) => far[Math.floor(o.y / TILE) * W + Math.floor(o.x / TILE)] >= 0;
    assert.ok([...cave.vents, ...cave.wrecks, ...cave.creatures].every(reach), `seed ${seed}`);
    assert.ok(cave.loot.filter((o) => !reach(o)).length < 24, `seed ${seed}: only buried loot is out of reach`);
    assert.ok(reach(cave.loot.find((o) => o.kind === 'heart')), `seed ${seed}: heart`);
    assert.ok(cave.loot.length > 100 && cave.vents.length > 8 && cave.wrecks.length >= 4, `seed ${seed}: enough to find`);
  }
});

test('the submarine never ends up inside rock', () => {
  const s = Dive.start(Upgrades.newGame(), 3);
  s.creatures = []; s.cave.wrecks = [];
  for (let i = 0; i < 6000; i++) {
    s.oxygen = s.hull = 50;
    Dive.step(s, { x: Math.sin(i / 50), y: Math.cos(i / 170) + 0.4 });
    assert.ok(!Cave.solid(s.cave, Math.floor(s.x / TILE), Math.floor(s.y / TILE)));
  }
});

test('air runs out, then the hull goes, and insurance pays a fifth', () => {
  const s = empty();
  s.cargo = ['gold'];
  run(s, 90);
  assert.strictEqual(s.over.docked, false);
  assert.strictEqual(s.over.why, 'empty tanks');
  assert.strictEqual(s.over.paid, 18);
});

test('going below the safe depth crushes the hull', () => {
  const s = empty();
  s.y = 400 * 8;
  run(s, 20);
  assert.strictEqual(s.over.why, 'the pressure');
});

test('cargo has a limit, slows you down, and the cheapest is dropped first', () => {
  const s = empty();
  const fast = Dive.topSpeed(s);
  s.cargo = ['gold', 'scrap', 'gold'];
  s.cave.loot = [{ x: s.x, y: s.y, kind: 'copper' }];
  run(s, 0.1);
  assert.strictEqual(s.cargo.length, 3);
  assert.ok(Dive.topSpeed(s) < fast);
  Dive.step(s, { ...still, drop: true });
  assert.deepStrictEqual(s.cargo, ['gold', 'gold', 'copper']);
});

const toBoat = (s) => Object.assign(s, { x: s.cave.boat.x, y: s.cave.boat.y + 30, vx: 0, vy: 0 });

test('the boat buys the cargo, and the dive goes on with an empty hold', () => {
  const game = Upgrades.newGame(), s = empty(game);
  for (const trip of [1, 2]) {
    s.cargo = ['pearl', 'copper'];
    Object.assign(s, { x: 800, y: 1000 });
    run(s, 0.1);
    toBoat(s);
    run(s, 0.2);
    Dive.pay(game, s);
    Dive.pay(game, s); // never twice
    assert.strictEqual(game.money, 56 * trip);
    assert.deepStrictEqual(s.cargo, []);
    assert.strictEqual(s.over, null);
  }
  s.cargo = ['gold'];
  Object.assign(s, { x: 800, y: 1000, oxygen: 0, hull: 1 });
  run(s, 1);
  Dive.settle(game, s);
  assert.strictEqual(game.money, 112 + 18, 'sinking costs only what was on board');
  assert.strictEqual(game.dives, 1);
});

test('after the shop, the same cave goes on with new upgrades and what wrecks gave', () => {
  const game = Upgrades.newGame(), s = empty(game);
  s.choice = [Upgrades.PERKS.find((p) => p.id === 'net')];
  Dive.choose(s, 0);
  run(s, 1);
  s.hull = 5;
  toBoat(s);
  Dive.step(s, { ...still, dock: true });
  assert.ok(s.over.docked);
  game.levels.tank = 1;
  const { cave } = s;
  Dive.refit(s, game);
  assert.strictEqual(s.cave, cave);
  assert.deepStrictEqual([s.over, s.oxygen, s.hull, s.capacity], [null, 95, 60, 14]);
  assert.ok(!Dive.canDock(s), 'the shop button waits until you have left the boat');
});

test('bringing the Heart to the boat wins', () => {
  const s = empty();
  s.cargo = ['heart'];
  run(s, 0.1);
  toBoat(s);
  Dive.step(s, still);
  assert.ok(s.over.won);
});

test('torpedoes blow holes in rock, but not in the outer walls', () => {
  const s = Dive.start(Upgrades.newGame(), 1);
  s.cave.tiles.fill(1);
  assert.ok(Cave.blast(s.cave, 800, 1000, 60) > 5);
  assert.strictEqual(Cave.blast(s.cave, 16, 1000, 30), 0);
});

test('a torpedo kills an anglerfish, and sonar stuns one', () => {
  const s = empty();
  const fish = { kind: 'angler', x: s.x + 120, y: s.y, homeX: s.x, homeY: s.y, vx: 0, vy: 0, phase: 0, stunned: 0 };
  s.creatures = [fish];
  Dive.step(s, { ...still, ping: true });
  run(s, 0.3);
  assert.ok(fish.stunned > 0);
  Dive.step(s, { ...still, aim: 0, fire: true });
  run(s, 0.5);
  assert.strictEqual(s.creatures.length, 0);
});

test('taking the Heart wakes the Leviathan', () => {
  const s = empty();
  s.cave.loot = [{ x: s.x, y: s.y, kind: 'heart' }];
  Dive.step(s, still);
  assert.ok(s.hunter);
  assert.deepStrictEqual(s.cargo, ['heart']);
});

test('a wreck stops the dive until something is chosen', () => {
  const s = empty();
  s.cave.wrecks = [{ x: s.x, y: s.y, used: false }];
  Dive.step(s, still);
  const { time } = s;
  assert.strictEqual(new Set(s.choice.map((p) => p.id)).size, 3);
  Dive.step(s, still);
  assert.strictEqual(s.time, time);
  Dive.choose(s, 0);
  Dive.step(s, still);
  assert.ok(s.time > time);
});

test('the shop takes money only for what it sells', () => {
  const game = { ...Upgrades.newGame(), money: 100 };
  assert.ok(Upgrades.buy(game, 'tank'));
  assert.strictEqual(game.money, 40);
  assert.ok(!Upgrades.buy(game, 'tank'));
  game.levels.hull = Upgrades.MAX; game.money = 1e6;
  assert.ok(!Upgrades.buy(game, 'hull'));
});

test('a save comes back the same, and a broken one starts a new game', () => {
  const game = { money: 5, levels: { tank: 1, hull: 2, engine: 0, cargo: 4, lamp: 0, torpedoes: 3 }, dives: 9, deepest: 400, earned: 77, won: true };
  assert.deepStrictEqual(Upgrades.load(JSON.stringify(game)), game);
  for (const bad of [null, '', '{', 'null', '[]', '{"money":-5,"levels":{"tank":99}}', '{"levels":7}']) assert.deepStrictEqual(Upgrades.load(bad), Upgrades.newGame());
});
