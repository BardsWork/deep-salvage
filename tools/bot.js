// An automatic player, to check that the game can be finished and how long it takes.
// node tools/bot.js [games]
'use strict';
const Cave = require('../src/rules/cave.js');
const Dive = require('../src/rules/dive.js');
const Upgrades = require('../src/rules/upgrades.js');
const Random = require('../src/rules/random.js');
const { W, H, TILE, LOOT } = Cave;

// Steps from every tile to one tile.
function distances(cave, x, y) {
  const far = new Int32Array(W * H).fill(-1), queue = [y * W + x];
  far[queue[0]] = 0;
  for (let i = 0; i < queue.length; i++) for (const d of [1, -1, W, -W]) {
    const n = queue[i] + d;
    if (n >= 0 && n < far.length && far[n] < 0 && !cave.tiles[n]) { far[n] = far[queue[i]] + 1; queue.push(n); }
  }
  return far;
}
const tile = (o) => [Math.floor(o.x / TILE), Math.floor(o.y / TILE)];
const index = (o) => { const [x, y] = tile(o); return y * W + x; };

function playDive(game, seed) {
  const s = Dive.start(game, seed), home = distances(s.cave, W >> 1, 1), forHeart = s.safeDepth >= 1000 && s.maxOxygen >= 160;
  let target = null, map = null, tries = 0;
  const skip = new Set();
  while (!s.over && s.time < 900) {
    if (s.choice) { Dive.choose(s, Math.max(0, s.choice.findIndex((p) => ['spare', 'rebreather', 'appraiser'].includes(p.id)))); continue; }
    const pace = Dive.topSpeed(s) * 0.72, homeTime = (home[index(s)] * TILE) / pace * (1 + Dive.depth(s) / 2500);
    const leave = s.oxygen < homeTime + 6 || s.hull < s.maxHull * 0.35 || Dive.load(s) >= s.capacity - 1 || s.cargo.includes('heart');
    if (leave && target !== 'home') { target = 'home'; map = home; }
    if (target !== 'home' && (!target || target.used || (target.kind && !s.cave.loot.includes(target)) || s.time > tries)) {
      if (target) skip.add(target);
      const here = distances(s.cave, ...tile(s)), cost = (o) => here[index(o)];
      const options = [...s.cave.loot, ...s.cave.wrecks, ...s.cave.vents.filter(() => s.oxygen < s.maxOxygen * 0.6)]
        .filter((o) => !skip.has(o) && !o.used && cost(o) >= 0 && Cave.depthOf(o.y) < s.safeDepth && (o.kind !== 'heart' || forHeart))
        .filter((o) => ((cost(o) + home[index(o)]) * TILE) / pace < s.oxygen - 6 || (forHeart && o.kind !== 'scrap'));
      const gain = (o) => (o.kind === 'heart' ? 1e5 : o.kind ? (forHeart ? 1 : LOOT[o.kind].value) : 60) / (cost(o) + 6);
      target = options.sort((a, b) => gain(b) - gain(a))[0] || 'home';
      map = target === 'home' ? home : distances(s.cave, ...tile(target));
      tries = s.time + 60;
    }
    // Head for the next tile on the way.
    let [x, y] = tile(s), goal = target === 'home' ? s.cave.boat : target;
    let n = y * W + x;
    if (map[n] > 1) {
      n = [1, -1, W, -W].map((d) => n + d).reduce((a, b) => (map[b] >= 0 && map[b] < map[a] ? b : a), n);
      goal = { x: ((n % W) + 0.5) * TILE, y: (Math.floor(n / W) + 0.5) * TILE };
    }
    const dx = goal.x - s.x, dy = goal.y - s.y, far = Math.hypot(dx, dy) || 1;
    const chased = s.creatures.some((c) => c.hunting && Math.hypot(c.x - s.x, c.y - s.y) < 150);
    Dive.step(s, { x: dx / far, y: dy / far, ping: chased, dock: target === 'home' });
    s.events.length = 0;
  }
  s.over ||= { docked: false, paid: 0, won: false, why: 'time' };
  return s;
}

const ORDER = ['tank', 'hull', 'cargo', 'engine', 'tank', 'hull', 'cargo', 'engine', 'tank', 'hull', 'cargo', 'hull', 'engine', 'tank', 'engine', 'cargo'];
function playGame(seed, most = 60) {
  const game = Upgrades.newGame(), random = Random.make(seed), dives = [];
  let next = 0;
  while (!game.won && dives.length < most) {
    const s = playDive(game, Math.floor(random() * 2 ** 32));
    Dive.settle(game, s);
    dives.push({ time: Math.round(s.time), deepest: Math.round(s.deepest), ...s.over });
    while (next < ORDER.length && Upgrades.buy(game, ORDER[next])) next++;
  }
  return { game, dives };
}
module.exports = { playDive, playGame, distances };

if (require.main === module) {
  for (let i = 1; i <= Number(process.argv[2] || 8); i++) {
    const { game, dives } = playGame(i);
    const lost = dives.filter((d) => !d.docked);
    console.log(`game ${i}: ${game.won ? 'won' : 'NOT WON'} in ${dives.length} dives, ${Math.round(dives.reduce((a, d) => a + d.time, 0) / 60)} min, ${lost.length} lost (${[...new Set(lost.map((d) => d.why))].join(', ')})`);
    if (process.argv[3]) console.log(dives.map((d) => `  ${d.time}s ${d.deepest}m $${d.paid} ${d.why || ''}`).join('\n'));
  }
}
