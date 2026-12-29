// Builds a cave from a seed. No browser code.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./random.js'));
  else root.Cave = factory(root.Random);
})(typeof self !== 'undefined' ? self : this, function (Random) {
  'use strict';

  const TILE = 32, METERS = 4; // one tile is 32 units wide and 4 m deep
  const W = 56, H = 262, OPEN = 8, HEART_ROW = 250;
  const LOOT = {
    scrap: { name: 'Scrap', weight: 1, value: 9, from: 0, to: 500 },
    copper: { name: 'Copper', weight: 2, value: 24, from: 70, to: 700 },
    pearl: { name: 'Pearl', weight: 1, value: 32, from: 180, to: 1000 },
    gold: { name: 'Gold', weight: 3, value: 90, from: 360, to: 1000 },
    idol: { name: 'Idol', weight: 2, value: 115, from: 560, to: 1000 },
    crystal: { name: 'Crystal', weight: 1, value: 120, from: 760, to: 1000 },
    heart: { name: 'Abyssal Heart', weight: 4, value: 2000, from: 2000, to: 2000 },
  };
  const center = (n) => (n + 0.5) * TILE;
  const depthOf = (y) => Math.max(0, (y / TILE) * METERS);

  function make(seed) {
    const r = Random.make(seed);
    const at = (x, y) => y * W + x;
    let tiles = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      tiles[at(x, y)] = edge(x, y) || (y >= OPEN && r() < 0.46 + 0.02 * (y / H)) ? 1 : 0;
    }
    // Smooth the noise into caves: a tile becomes rock when most tiles around it are.
    for (let pass = 0; pass < 4; pass++) {
      const next = tiles.slice();
      for (let y = OPEN; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
        let rock = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) rock += tiles[at(x + dx, y + dy)];
        next[at(x, y)] = rock >= 5 ? 1 : 0;
      }
      tiles = next;
    }
    const dig = (cx, cy, radius) => {
      for (let y = Math.floor(cy - radius); y <= cy + radius; y++) for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
        if (!edge(x, y) && (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius) tiles[at(x, y)] = 0;
      }
    };
    // Two winding shafts, so there is always a way down and usually a choice.
    const heartX = r.int(16, W - 17);
    for (const start of [r.int(8, 24), r.int(32, W - 9)]) {
      let x = start, lean = 0;
      for (let y = OPEN - 1; y < HEART_ROW;) {
        dig(x, y, r.between(1.2, 2.3));
        lean = Math.max(-1.6, Math.min(1.6, lean + r.between(-0.7, 0.7)));
        if (HEART_ROW - y < 30) lean = Math.sign(heartX - x) * 1.1;
        x = Math.max(5, Math.min(W - 6, x + lean));
        if (x === 5 || x === W - 6) lean = -lean;
        y += r.between(0.3, 1.1);
      }
    }
    dig(heartX, HEART_ROW, 6);

    // Fill every pocket that cannot be reached from the surface.
    const seen = new Uint8Array(W * H), queue = [at(W >> 1, 1)];
    seen[queue[0]] = 1;
    for (let i = 0; i < queue.length; i++) for (const step of [1, -1, W, -W]) {
      const n = queue[i] + step;
      if (n >= 0 && n < seen.length && !seen[n] && !tiles[n]) { seen[n] = 1; queue.push(n); }
    }
    for (let i = 0; i < tiles.length; i++) if (!seen[i]) tiles[i] = 1;

    const used = new Set();
    // Try random tiles between two rows until one fits.
    const find = (from, to, fits) => {
      for (let i = 0; i < 400; i++) {
        const x = r.int(3, W - 4), y = r.int(from, to), n = at(x, y);
        if (!used.has(n) && fits(n)) { used.add(n); return { x: center(x), y: center(y) }; }
      }
      return null;
    };
    const water = (n) => !tiles[n], floor = (n) => water(n) && tiles[n + W];
    const roomy = (n) => [-W - 1, -W, -W + 1, -1, 0, 1, W - 1, W, W + 1].every((d) => !tiles[n + d]);
    const buried = (n) => tiles[n] && [1, -1, W, -W].some((d) => !tiles[n + d]);
    const loot = [], vents = [], wrecks = [], creatures = [];
    const add = (list, spot, more) => { if (spot) list.push({ ...spot, ...more }); };

    for (let row = OPEN + 2; row < HEART_ROW - 8; row += 10) {
      const depth = row * METERS, kinds = Object.keys(LOOT).filter((k) => depth >= LOOT[k].from && depth <= LOOT[k].to);
      for (let i = 0; i < 6; i++) add(loot, find(row, row + 9, floor), { kind: r.pick(kinds) });
      if (r() < 0.6) add(loot, find(row, row + 9, buried), { kind: kinds.at(-1) }); // the best kind here, behind rock
      const danger = depth / 1000;
      if (r() < 0.75) add(creatures, find(row, row + 9, roomy), { kind: 'jelly' });
      if (depth > 160) for (let i = 0; i < 2; i++) if (r() < 0.25 + danger * 0.55) add(creatures, find(row, row + 9, roomy), { kind: 'angler' });
      if (depth > 260 && r() < 0.35 + danger * 0.4) add(creatures, find(row, row + 9, roomy), { kind: 'mine' });
    }
    for (let row = 30; row < HEART_ROW - 10; row += 32) for (let i = 0; i < 2; i++) add(vents, find(row, row + 14, floor), { used: false });
    for (let row = 38; row < HEART_ROW - 10; row += 40) add(wrecks, find(row, row + 24, floor), { used: false });
    loot.push({ x: center(heartX), y: center(HEART_ROW), kind: 'heart' });
    return { seed, tiles, loot, vents, wrecks, creatures, boat: { x: (W / 2) * TILE, y: TILE * 0.6 } };
  }

  function edge(x, y) { return x < 2 || x >= W - 2 || y >= H - 2; }
  function solid(cave, x, y) { // tile numbers
    if (x < 0 || x >= W || y >= H) return true;
    return y >= 0 && cave.tiles[y * W + x] === 1;
  }
  // Blow a hole in the rock. Returns how many tiles went.
  function blast(cave, px, py, radius) {
    let gone = 0;
    const R = radius / TILE, cx = px / TILE - 0.5, cy = py / TILE - 0.5;
    for (let y = Math.floor(cy - R); y <= cy + R + 1; y++) for (let x = Math.floor(cx - R); x <= cx + R + 1; x++) {
      if (y < 0 || edge(x, y) || (x - cx) ** 2 + (y - cy) ** 2 > R * R || !cave.tiles[y * W + x]) continue;
      cave.tiles[y * W + x] = 0;
      gone++;
    }
    return gone;
  }

  return { TILE, METERS, W, H, OPEN, HEART_ROW, LOOT, make, solid, blast, depthOf };
});
