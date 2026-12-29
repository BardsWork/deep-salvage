// What the shop sells, what wrecks hold, and the saved game. No browser code.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Upgrades = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const COSTS = [60, 180, 420, 850];
  // Each list holds the value at levels 0 to 4.
  const SHOP = [
    { id: 'tank', name: 'Oxygen tank', values: [70, 95, 125, 160, 200], show: (v) => `${v} s of air` },
    { id: 'hull', name: 'Hull', values: [60, 85, 115, 150, 190], depth: [260, 440, 640, 840, 1100], show: (v, l) => `${v} hull, safe to ${SHOP[1].depth[l]} m` },
    { id: 'engine', name: 'Engine', values: [190, 215, 240, 265, 290], show: (v) => `${Math.round(v / 1.9)}% speed` },
    { id: 'cargo', name: 'Cargo hold', values: [8, 11, 15, 20, 26], show: (v) => `carries ${v}` },
    { id: 'lamp', name: 'Headlight', values: [200, 250, 300, 350, 410], show: (v) => `lights ${Math.round(v / 8)} m` },
    { id: 'torpedoes', name: 'Torpedoes', values: [2, 3, 5, 7, 10], show: (v) => `${v} per dive` },
  ];
  const MAX = COSTS.length;

  // Found in wrecks. They last as long as you stay in the same cave.
  const PERKS = [
    { id: 'spare', name: 'Spare tank', text: '+30 s of air, now', use: (s) => { s.maxOxygen += 30; s.oxygen += 30; } },
    { id: 'patch', name: 'Patch kit', text: 'Repair 50 hull', use: (s) => { s.hull = Math.min(s.maxHull, s.hull + 50); } },
    { id: 'overdrive', name: 'Overdrive', text: '20% faster', use: (s) => { s.speed *= 1.2; } },
    { id: 'net', name: 'Tow net', text: '+6 cargo space', use: (s) => { s.capacity += 6; } },
    { id: 'ammo', name: 'Ammo crate', text: '+3 torpedoes', use: (s) => { s.torpedoes += 3; } },
    { id: 'foam', name: 'Pressure foam', text: 'Safe 120 m deeper', use: (s) => { s.safeDepth += 120; } },
    { id: 'rebreather', name: 'Rebreather', text: 'Use 20% less air', use: (s) => { s.breath *= 0.8; } },
    { id: 'appraiser', name: 'Black market contact', text: 'Cargo sells for 25% more', use: (s) => { s.price *= 1.25; } },
  ];

  const newGame = () => ({ money: 0, levels: Object.fromEntries(SHOP.map((u) => [u.id, 0])), dives: 0, deepest: 0, earned: 0, won: false });
  const value = (game, id) => SHOP.find((u) => u.id === id).values[game.levels[id]];
  const safeDepth = (game) => SHOP[1].depth[game.levels.hull];
  const cost = (game, id) => COSTS[game.levels[id]]; // undefined at the top level
  function buy(game, id) {
    const price = cost(game, id);
    if (price === undefined || price > game.money) return false;
    game.money -= price;
    game.levels[id]++;
    return true;
  }

  // Read a save. Anything missing or broken falls back to a new game's value.
  function load(text) {
    const game = newGame();
    let saved;
    try { saved = JSON.parse(text); } catch { return game; }
    if (!saved || typeof saved !== 'object') return game;
    const whole = (v, most) => Number.isSafeInteger(v) && v >= 0 && v <= most;
    for (const key of ['money', 'dives', 'deepest', 'earned']) if (whole(saved[key], 1e9)) game[key] = saved[key];
    for (const { id } of SHOP) if (whole(saved.levels?.[id], MAX)) game.levels[id] = saved.levels[id];
    game.won = saved.won === true;
    return game;
  }

  return { SHOP, PERKS, MAX, newGame, value, safeDepth, cost, buy, load };
});
