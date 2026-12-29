// One dive: the submarine, its air and hull, the creatures, and what it carries. No browser code.
// Call step() with a fixed time step. Things worth showing or hearing are added to s.events.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./random.js'), require('./cave.js'), require('./upgrades.js'));
  else root.Dive = factory(root.Random, root.Cave, root.Upgrades);
})(typeof self !== 'undefined' ? self : this, function (Random, Cave, Upgrades) {
  'use strict';

  const { TILE, LOOT } = Cave;
  const STEP = 1 / 60, SIZE = 12, DRAG = 2.6;
  const PING_RANGE = 640, PING_SPEED = 800, PING_WAIT = 3, PING_AIR = 2;
  const INSURANCE = 0.2; // part of the cargo's value paid out when the submarine is lost
  const DOCK_RANGE = 75;
  const near = (a, b, d) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < d * d;

  function start(game, seed) {
    const cave = Cave.make(seed);
    const s = {
      cave, random: Random.make(seed ^ 0x5eaf00d), time: 0, events: [], over: null, choice: null,
      aim: Math.PI / 2, due: 0, cargo: [], deepest: 0, hurtAt: -9, fullAt: -9, pingAt: -9, ping: null, shots: [], shotAt: -9,
      trail: [{ x: cave.boat.x, y: TILE * 2.4 }], hunter: null, perks: [],
      creatures: cave.creatures.map((c) => ({ ...c, homeX: c.x, homeY: c.y, vx: 0, vy: 0, phase: (c.x * 7 + c.y) % 6.28, stunned: 0, fuse: 0 })),
    };
    refit(s, game);
    return s;
  }
  // Leave the boat, repaired and refilled, with everything bought so far. What wrecks gave still counts in this cave.
  function refit(s, game) {
    const v = (id) => Upgrades.value(game, id);
    Object.assign(s, {
      x: s.cave.boat.x, y: TILE * 2.4, vx: 0, vy: 0, over: null, away: false, trip: 0, shots: [], ping: null,
      oxygen: v('tank'), maxOxygen: v('tank'), hull: v('hull'), maxHull: v('hull'), safeDepth: Upgrades.safeDepth(game),
      speed: v('engine'), capacity: v('cargo'), lamp: v('lamp'), torpedoes: v('torpedoes'), breath: 1, price: 1,
    });
    for (const id of s.perks) Upgrades.PERKS.find((p) => p.id === id).use(s);
  }

  const depth = (s) => Cave.depthOf(s.y);
  const load = (s) => s.cargo.reduce((sum, k) => sum + LOOT[k].weight, 0);
  const worth = (s) => Math.round(s.cargo.reduce((sum, k) => sum + LOOT[k].value, 0) * s.price);
  const canDock = (s) => near(s, s.cave.boat, DOCK_RANGE) && s.away;
  const topSpeed = (s) => s.speed * (1 - 0.3 * Math.min(1, load(s) / s.capacity));

  // Move a circle and push it out of rock. Returns how hard it hit.
  function move(cave, o, size, dt) {
    let hit = 0;
    o.x += o.vx * dt; o.y += o.vy * dt;
    for (let pass = 0; pass < 2; pass++) {
      const x0 = Math.floor((o.x - size) / TILE), x1 = Math.floor((o.x + size) / TILE), y0 = Math.floor((o.y - size) / TILE), y1 = Math.floor((o.y + size) / TILE);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        if (!Cave.solid(cave, tx, ty)) continue;
        const px = Math.max(tx * TILE, Math.min(o.x, (tx + 1) * TILE)), py = Math.max(ty * TILE, Math.min(o.y, (ty + 1) * TILE));
        const dx = o.x - px, dy = o.y - py, far = Math.hypot(dx, dy);
        if (far >= size || far === 0) continue;
        const nx = dx / far, ny = dy / far, into = -(o.vx * nx + o.vy * ny);
        o.x = px + nx * size; o.y = py + ny * size;
        if (into > 0) { o.vx += nx * into * 1.25; o.vy += ny * into * 1.25; hit = Math.max(hit, into); }
      }
    }
    return hit;
  }

  function hurt(s, amount, why) {
    s.hull -= amount;
    s.hurtBy = why;
    s.events.push({ type: 'hurt', amount, why });
  }
  // Damage from touching something. A short safe time follows.
  function strike(s, from, amount, why) {
    if (s.time - s.hurtAt < 1) return;
    s.hurtAt = s.time;
    const away = Math.atan2(s.y - from.y, s.x - from.x);
    s.vx += Math.cos(away) * 220; s.vy += Math.sin(away) * 220;
    hurt(s, amount, why);
  }

  function explode(s, x, y, radius, own) {
    const gone = Cave.blast(s.cave, x, y, radius * 0.72);
    s.events.push({ type: 'boom', x, y, radius, gone });
    for (const c of s.creatures) if (near(c, { x, y }, radius)) {
      if (c.kind === 'mine' && !c.dead) c.fuse ||= 0.25; // mines set each other off
      else c.dead = true;
    }
    if (s.hunter && near(s.hunter, { x, y }, radius + 40)) { s.hunter.stunned = 3; s.events.push({ type: 'stun' }); }
    if (!own && near(s, { x, y }, radius)) strike(s, { x, y }, 32, 'a mine');
  }

  // input: { x, y } from -1 to 1, aim in radians, and ping, fire, drop, dock for buttons pressed this step.
  function step(s, input, dt = STEP) {
    if (s.over || s.choice) return;
    s.time += dt;
    s.aim = input.aim ?? s.aim;

    const push = Math.max(1, Math.hypot(input.x, input.y)), top = topSpeed(s);
    s.vx += ((input.x / push) * top * DRAG - s.vx * DRAG) * dt;
    s.vy += ((input.y / push) * top * DRAG - s.vy * DRAG + 14) * dt;
    const hit = move(s.cave, s, SIZE, dt);
    if (s.y < TILE * 0.5) { s.y = TILE * 0.5; s.vy = Math.max(0, s.vy); }
    if (hit > 200) hurt(s, Math.round((hit - 200) * 0.08) + 2, 'the rock');
    else if (hit > 90) s.events.push({ type: 'bump' });

    const deep = depth(s);
    s.deepest = Math.max(s.deepest, deep);
    s.away ||= deep > 20;
    if (s.trail.every((t) => !near(t, s, 150))) s.trail.push({ x: s.x, y: s.y });

    if (s.y < TILE * 2) s.oxygen = Math.min(s.maxOxygen, s.oxygen + 40 * dt);
    else s.oxygen = Math.max(0, s.oxygen - s.breath * (1 + deep / 2500) * dt);
    if (s.oxygen === 0) { s.hull -= 14 * dt; s.hurtBy = 'empty tanks'; }
    s.crushing = deep > s.safeDepth;
    if (s.crushing) { s.hull -= (3 + (deep - s.safeDepth) * 0.08) * dt; s.hurtBy = 'the pressure'; }

    if (canDock(s)) {
      const won = s.cargo.includes('heart');
      if (s.cargo.length) bank(s);
      if (input.dock || won) { s.over = { docked: true, paid: s.trip, won }; return; }
    }
    if (input.drop && s.cargo.length) dropCargo(s);
    if (input.ping && s.time - s.pingAt >= PING_WAIT) {
      s.pingAt = s.time;
      s.oxygen = Math.max(0, s.oxygen - PING_AIR);
      s.ping = { x: s.x, y: s.y, r: 0 };
      s.events.push({ type: 'ping' });
    }
    if (input.fire && s.torpedoes > 0 && s.time - s.shotAt > 0.4) {
      s.torpedoes--;
      s.shotAt = s.time;
      s.shots.push({ x: s.x, y: s.y, vx: Math.cos(s.aim) * 520, vy: Math.sin(s.aim) * 520, age: 0 });
      s.events.push({ type: 'fire' });
    }
    if (s.ping) stepPing(s, dt);
    stepShots(s, dt);
    stepCreatures(s, dt);
    if (s.hunter) stepHunter(s, dt);
    collect(s);

    if (s.hull <= 0) {
      s.hull = 0;
      s.over = { docked: false, paid: Math.round(worthWithoutHeart(s) * INSURANCE), won: false, why: s.hurtBy };
      s.due += s.over.paid;
      s.events.push({ type: 'lost' });
    }
  }
  const worthWithoutHeart = (s) => worth({ ...s, cargo: s.cargo.filter((k) => k !== 'heart') });

  // The boat buys everything on board. The dive goes on with an empty hold.
  function bank(s) {
    const paid = worth(s);
    if (s.cargo.includes('heart')) s.hunter = null;
    s.cargo = [];
    s.due += paid;
    s.trip += paid;
    s.events.push({ type: 'bank', paid });
  }

  // Let go of whatever is worth least for its weight. It stays where it falls.
  function dropCargo(s) {
    const rate = (k) => LOOT[k].value / LOOT[k].weight;
    const kind = s.cargo.reduce((a, b) => (rate(b) < rate(a) ? b : a));
    s.cargo.splice(s.cargo.indexOf(kind), 1);
    s.cave.loot.push({ x: s.x, y: s.y, kind, dropped: s.time });
    s.events.push({ type: 'drop', kind });
  }

  function stepPing(s, dt) {
    const before = s.ping.r;
    s.ping.r += PING_SPEED * dt;
    const swept = (o) => { const d = Math.hypot(o.x - s.ping.x, o.y - s.ping.y); return d >= before && d < s.ping.r; };
    for (const list of [s.cave.loot, s.cave.vents, s.cave.wrecks, s.creatures]) for (const o of list) if (swept(o)) o.seen = s.time;
    for (const c of s.creatures) if (c.kind !== 'mine' && s.ping.r < 260 && swept(c)) c.stunned = 2.5;
    if (s.ping.r > PING_RANGE) s.ping = null;
  }

  function stepShots(s, dt) {
    for (const shot of s.shots) {
      shot.x += shot.vx * dt; shot.y += shot.vy * dt; shot.age += dt;
      const rock = Cave.solid(s.cave, Math.floor(shot.x / TILE), Math.floor(shot.y / TILE));
      const target = s.creatures.some((c) => !c.dead && near(c, shot, 24)) || (s.hunter && near(s.hunter, shot, 50));
      if (rock || target || shot.age > 1.6 || shot.y < 0) { shot.done = true; explode(s, shot.x, shot.y, 78, true); }
    }
    s.shots = s.shots.filter((shot) => !shot.done);
  }

  function stepCreatures(s, dt) {
    for (const c of s.creatures) {
      if (c.dead || Math.abs(c.y - s.y) > 900) continue;
      if (c.kind === 'mine') {
        if (!c.fuse && near(c, s, 62)) { c.fuse = 0.7; s.events.push({ type: 'fuse' }); }
        if (c.fuse) { c.fuse -= dt; if (c.fuse <= 0) { c.dead = true; explode(s, c.x, c.y, 100, false); } }
        continue;
      }
      if (c.stunned > 0) { c.stunned -= dt; c.hunting = false; continue; }
      if (c.kind === 'jelly') {
        c.vx = Math.sin(s.time * 0.4 + c.phase) * 10;
        c.vy = Math.sin(s.time * 0.9 + c.phase) * 26;
        move(s.cave, c, 12, dt);
        if (near(c, s, 26)) strike(s, c, 10, 'a jellyfish');
        continue;
      }
      const chase = near(c, s, c.hunting ? 340 : 210) && s.y > TILE * 6;
      if (chase && !c.hunting) s.events.push({ type: 'growl' });
      c.hunting = chase;
      const to = chase ? s : { x: c.homeX + Math.sin(s.time * 0.5 + c.phase) * 40, y: c.homeY }, far = Math.hypot(to.x - c.x, to.y - c.y) || 1;
      const pace = chase ? 135 : Math.min(40, far);
      c.vx += (((to.x - c.x) / far) * pace - c.vx) * 2.5 * dt;
      c.vy += (((to.y - c.y) / far) * pace - c.vy) * 2.5 * dt;
      move(s.cave, c, 13, dt);
      if (near(c, s, 28)) { strike(s, c, 14, 'an anglerfish'); c.stunned = 0.8; }
    }
    s.creatures = s.creatures.filter((c) => !c.dead);
  }

  // It wakes when the Heart is taken, and swims through rock. It never quite matches a good engine.
  function stepHunter(s, dt) {
    const h = s.hunter;
    if (h.stunned > 0) { h.stunned -= dt; return; }
    const far = Math.hypot(s.x - h.x, s.y - h.y) || 1, pace = s.y < TILE * 12 ? 0 : far > 900 ? 200 : 128;
    h.vx += (((s.x - h.x) / far) * pace - h.vx) * 1.4 * dt;
    h.vy += (((s.y - h.y) / far) * pace - h.vy) * 1.4 * dt;
    h.x += h.vx * dt; h.y += h.vy * dt;
    if (near(h, s, 56)) { strike(s, h, 30, 'the Leviathan'); h.stunned = 1.2; }
  }

  function collect(s) {
    const loot = s.cave.loot;
    for (let i = loot.length - 1; i >= 0; i--) {
      const o = loot[i];
      if (!near(o, s, 30) || s.time - (o.dropped ?? -9) < 3 || Cave.solid(s.cave, Math.floor(o.x / TILE), Math.floor(o.y / TILE))) continue;
      if (load(s) + LOOT[o.kind].weight > s.capacity) {
        if (s.time - s.fullAt > 2.5) { s.fullAt = s.time; s.events.push({ type: 'full', kind: o.kind }); }
        continue;
      }
      loot.splice(i, 1);
      s.cargo.push(o.kind);
      s.events.push({ type: 'loot', kind: o.kind, x: o.x, y: o.y });
      if (o.kind === 'heart' && !s.hunter) {
        s.hunter = { x: o.x, y: o.y + 420, vx: 0, vy: 0, stunned: 2.5 };
        s.events.push({ type: 'wake' });
      }
    }
    for (const v of s.cave.vents) if (!v.used && near(v, s, 36) && s.oxygen < s.maxOxygen - 5) {
      v.used = true;
      s.oxygen = Math.min(s.maxOxygen, s.oxygen + s.maxOxygen * 0.4);
      s.events.push({ type: 'air', x: v.x, y: v.y });
    }
    for (const w of s.cave.wrecks) if (!w.used && near(w, s, 40)) {
      w.used = true;
      const left = Upgrades.PERKS.filter((p) => !s.perks.includes(p.id) && (p.id !== 'patch' || s.hull < s.maxHull - 5));
      s.choice = [];
      while (s.choice.length < 3 && left.length) s.choice.push(left.splice(s.random.int(0, left.length - 1), 1)[0]);
      if (!s.choice.length) s.choice = null;
      s.events.push({ type: 'wreck' });
    }
  }
  function choose(s, index) {
    const perk = s.choice?.[index];
    if (!perk) return;
    perk.use(s);
    s.perks.push(perk.id);
    s.choice = null;
  }

  // Move money the boat owes into the saved game. Safe to call at any time: nothing is paid twice.
  function pay(game, s) {
    game.money += s.due;
    game.earned += s.due;
    s.due = 0;
  }
  // Put the result of a finished dive into the saved game.
  function settle(game, s) {
    pay(game, s);
    game.dives++;
    game.deepest = Math.max(game.deepest, Math.round(s.deepest));
    game.won ||= s.over.won;
  }

  return { STEP, SIZE, PING_WAIT, PING_RANGE, start, refit, step, choose, pay, settle, depth, load, worth, canDock, topSpeed };
});
