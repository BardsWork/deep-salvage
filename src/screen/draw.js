// Draws the dive on the canvas. Reads the state and never changes it.
const Draw = (() => {
  'use strict';
  const { TILE, W, H, METERS, LOOT } = Cave;
  const canvas = document.getElementById('sea'), ctx = canvas.getContext('2d', { alpha: false });
  const dark = document.createElement('canvas'), dtx = dark.getContext('2d');
  const TAU = Math.PI * 2, DARK = 0.25; // darkness is drawn at a quarter of the size: soft anyway, and cheap
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let scale = 1, width = 0, height = 0; // the size of the view in world units
  let camera = { x: 0, y: 0 }, shake = 0, bits = [], labels = [], chunks = new Map(), chunkCave = null, flash = 0;

  // Colors by depth in meters.
  const ZONES = [
    { at: 0, water: [22, 118, 142], rock: [38, 74, 78], rim: [122, 158, 110], name: 'The Shallows' },
    { at: 250, water: [12, 66, 104], rock: [34, 48, 78], rim: [92, 122, 158], name: 'The Twilight' },
    { at: 500, water: [16, 34, 78], rock: [40, 32, 68], rim: [134, 98, 170], name: 'The Midnight' },
    { at: 750, water: [22, 16, 44], rock: [48, 22, 40], rim: [190, 84, 88], name: 'The Abyss' },
  ];
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  function shade(depth, key) {
    let i = ZONES.length - 1;
    while (i > 0 && depth < ZONES[i].at - 60) i--;
    const a = ZONES[i], b = ZONES[i + 1];
    const t = b ? Math.max(0, Math.min(1, (depth - (b.at - 60)) / 60 + 1)) * (depth > b.at - 120 ? 1 : 0) : 0;
    return `rgb(${b ? mix(a[key], b[key], t) : a[key]})`;
  }
  const zone = (depth) => ZONES.findLast((z) => depth >= z.at);

  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, Math.sqrt(3.7e6 / (innerWidth * innerHeight))); // at most 1440p, for small graphics chips
    canvas.width = Math.round(innerWidth * ratio); canvas.height = Math.round(innerHeight * ratio);
    scale = Math.max(canvas.height / 760, canvas.width / 1350);
    if (canvas.width < canvas.height) scale = canvas.width / 560;
    width = canvas.width / scale; height = canvas.height / scale;
    dark.width = Math.ceil(width * DARK); dark.height = Math.ceil(height * DARK);
    chunks.clear();
  }

  // Rock is drawn once into strips of rows and kept.
  const ROWS = 12, noise = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
  function chunk(cave, index) {
    if (chunkCave !== cave) { chunks.clear(); chunkCave = cave; }
    let c = chunks.get(index);
    if (c) return c;
    if (chunks.size > 7) chunks.delete(chunks.keys().next().value);
    c = document.createElement('canvas');
    c.width = Math.ceil(W * TILE * scale); c.height = Math.ceil(ROWS * TILE * scale);
    const g = c.getContext('2d'), first = index * ROWS, solid = (x, y) => Cave.solid(cave, x, y);
    g.scale(scale, scale); g.translate(0, -first * TILE);
    const shape = new Path2D(), r = 13;
    for (let y = Math.max(0, first - 1); y <= Math.min(H, first + ROWS); y++) for (let x = 0; x < W; x++) {
      const px = x * TILE, py = y * TILE, up = solid(x, y - 1), down = solid(x, y + 1), left = solid(x - 1, y), right = solid(x + 1, y);
      if (solid(x, y)) {
        shape.roundRect(px - 0.4, py - 0.4, TILE + 0.8, TILE + 0.8, [up || left ? 0 : r, up || right ? 0 : r, down || right ? 0 : r, down || left ? 0 : r]);
      } else {
        // Fill the inside corners, so that walls curve.
        for (const [open, cx, cy, sx, sy] of [[up && left, px, py, 1, 1], [up && right, px + TILE, py, -1, 1], [down && left, px, py + TILE, 1, -1], [down && right, px + TILE, py + TILE, -1, -1]]) {
          if (!open) continue;
          // Always clockwise, like the tiles: opposite directions would cut holes where they overlap.
          const across = [cx + sx * 9, cy], along = [cx, cy + sy * 9], [a, b] = sx === sy ? [across, along] : [along, across];
          shape.moveTo(cx, cy); shape.lineTo(...a); shape.quadraticCurveTo(cx, cy, ...b); shape.closePath();
        }
      }
    }
    const paint = (key) => {
      const fill = g.createLinearGradient(0, first * TILE, 0, (first + ROWS) * TILE);
      for (let i = 0; i <= 6; i++) fill.addColorStop(i / 6, shade((first + (ROWS * i) / 6) * METERS, key));
      return fill;
    };
    g.fillStyle = paint('rim');
    g.fill(shape);
    g.globalCompositeOperation = 'source-atop';
    g.translate(0, 5); g.fillStyle = paint('rock'); g.fill(shape); g.translate(0, -5);
    for (let y = first; y < Math.min(H, first + ROWS); y++) for (let x = 0; x < W; x++) if (solid(x, y)) {
      const n = noise(x, y), m = noise(y, x);
      g.fillStyle = n < 0.5 ? '#0000001c' : '#ffffff0b';
      g.beginPath(); g.ellipse((x + m) * TILE, (y + n) * TILE, 7 + n * 13, 5 + m * 8, n * 3, 0, TAU); g.fill();
    }
    // Weed near the surface, coral and glowing growths below.
    g.globalCompositeOperation = 'source-over';
    g.lineCap = 'round';
    for (let y = first; y < Math.min(H, first + ROWS); y++) for (let x = 2; x < W - 2; x++) {
      const n = noise(x * 3, y * 5);
      if (solid(x, y) || !solid(x, y + 1) || n > 0.38) continue;
      const px = (x + 0.5) * TILE, py = (y + 1) * TILE + 2, depth = y * METERS;
      g.strokeStyle = depth < 250 ? '#4f9a5b' : depth < 500 ? '#3d7f8f' : depth < 750 ? '#8653b8' : '#c4474f';
      g.lineWidth = 3;
      for (let i = -1; i <= 1; i++) {
        const tall = 8 + noise(x + i, y) * 17;
        g.beginPath(); g.moveTo(px + i * 7, py); g.quadraticCurveTo(px + i * 7 + 5, py - tall / 2, px + i * 10 + n * 6, py - tall); g.stroke();
      }
    }
    chunks.set(index, c);
    return c;
  }

  const circle = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); };
  const COLORS = { scrap: '#a9b8bd', copper: '#e58b4d', pearl: '#fff0f5', gold: '#ffcf3f', idol: '#58d6a0', crystal: '#c48bff', heart: '#ff4f6d' };
  function loot(o, time) {
    ctx.save();
    ctx.translate(o.x, o.kind === 'heart' ? o.y : o.y + 4 + Math.sin(time * 2 + o.x) * 2);
    ctx.fillStyle = COLORS[o.kind];
    ctx.strokeStyle = '#0008'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (o.kind === 'scrap') { ctx.rotate(0.4); ctx.rect(-8, -5, 16, 10); ctx.rect(-3, -9, 6, 18); }
    else if (o.kind === 'copper') { ctx.moveTo(-9, 6); ctx.lineTo(-6, -6); ctx.lineTo(6, -6); ctx.lineTo(9, 6); ctx.closePath(); }
    else if (o.kind === 'pearl') ctx.arc(0, 0, 6, 0, TAU);
    else if (o.kind === 'gold') { ctx.rect(-10, 1, 20, 7); ctx.rect(-6, -7, 12, 7); }
    else if (o.kind === 'idol') { ctx.roundRect(-6, -10, 12, 9, 4); ctx.roundRect(-9, 0, 18, 9, 3); }
    else if (o.kind === 'crystal') { ctx.moveTo(0, -13); ctx.lineTo(6, 0); ctx.lineTo(0, 10); ctx.lineTo(-6, 0); ctx.closePath(); }
    else { const b = 1 + Math.max(0, Math.sin(time * 5)) * 0.18; ctx.scale(b, b); ctx.moveTo(0, 14); ctx.bezierCurveTo(-26, -4, -12, -20, 0, -8); ctx.bezierCurveTo(12, -20, 26, -4, 0, 14); }
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffffb0';
    circle(-2, -3, 1.8);
    ctx.restore();
  }
  function creature(c, time, s) {
    ctx.save();
    ctx.translate(c.x, c.y);
    if (c.stunned > 0) { ctx.globalAlpha = 0.55; ctx.rotate(Math.sin(time * 30) * 0.08); }
    if (c.kind === 'jelly') {
      const beat = Math.sin(time * 3 + c.phase);
      ctx.strokeStyle = '#ff9fe08c'; ctx.lineWidth = 2;
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 5, 2); ctx.quadraticCurveTo(i * 5 + Math.sin(time * 2 + i) * 6, 14, i * 4, 25 + beat * 4); ctx.stroke(); }
      ctx.fillStyle = '#ff7fd0c8';
      ctx.beginPath(); ctx.ellipse(0, 0, 14 + beat * 2, 12 - beat * 2, 0, Math.PI, 0); ctx.quadraticCurveTo(0, 7, -14 - beat * 2, 0); ctx.fill();
    } else if (c.kind === 'angler') {
      const left = c.hunting ? s.x < c.x : c.vx < 0;
      if (left) ctx.scale(-1, 1);
      ctx.fillStyle = c.hunting ? '#7d3547' : '#4b4660';
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-22, -9 + Math.sin(time * 12) * 3); ctx.lineTo(-22, 9 + Math.sin(time * 12) * 3); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 0, 16, 12, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#12060c'; ctx.beginPath(); ctx.moveTo(16, -3); ctx.lineTo(3, 3); ctx.lineTo(14, 8); ctx.fill();
      ctx.fillStyle = '#fff'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(6 + i * 3, 1 - i); ctx.lineTo(9 + i * 3, 0 - i); ctx.lineTo(8 + i * 3, 5 - i); ctx.fill(); }
      circle(5, -5, 3); ctx.fillStyle = '#000'; circle(6, -5, 1.5);
      ctx.strokeStyle = '#8a86a0'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(3, -11); ctx.quadraticCurveTo(12, -25, 21, -14); ctx.stroke();
      ctx.fillStyle = '#d9ff8a'; circle(21, -13, 3.5);
    } else {
      ctx.strokeStyle = '#5d6970'; ctx.lineWidth = 4;
      for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(-17, 0); ctx.lineTo(17, 0); ctx.stroke(); }
      ctx.fillStyle = '#39444b'; circle(0, 0, 12);
      ctx.fillStyle = c.fuse ? (Math.sin(time * 50) > 0 ? '#fff' : '#ff3b30') : Math.sin(time * 3 + c.phase) > 0.6 ? '#ff3b30' : '#6b1d1a';
      circle(0, 0, 4);
    }
    ctx.restore();
  }
  function hunter(h, s, time) {
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(Math.atan2(s.y - h.y, s.x - h.x));
    ctx.globalAlpha = h.stunned > 0 ? 0.6 : 1;
    for (let i = 9; i > 0; i--) { ctx.fillStyle = `rgb(${70 - i * 4},${16 + i},${38 + i * 3})`; circle(-i * 21, Math.sin(time * 4 - i * 0.7) * (5 + i * 2.4), 36 - i * 3.2); }
    ctx.fillStyle = '#54142e'; ctx.beginPath(); ctx.ellipse(0, 0, 46, 36, 0, 0, TAU); ctx.fill();
    const gape = 8 + Math.sin(time * 6) * 5;
    ctx.fillStyle = '#12020a'; ctx.beginPath(); ctx.moveTo(48, -gape); ctx.lineTo(4, 0); ctx.lineTo(48, gape); ctx.fill();
    ctx.fillStyle = '#ffe7d0';
    for (let i = 0; i < 4; i++) for (const d of [-1, 1]) { const x = 16 + i * 8, y = d * gape * ((x - 4) / 44); ctx.beginPath(); ctx.moveTo(x - 3, y); ctx.lineTo(x + 3, y); ctx.lineTo(x, y - d * 7); ctx.fill(); }
    ctx.fillStyle = '#ffb02e'; circle(14, -20, 6); circle(14, 20, 6);
    ctx.fillStyle = '#000'; circle(16, -20, 2.5); circle(16, 20, 2.5);
    ctx.restore();
  }
  function submarine(s, time, x, y) {
    const left = Math.cos(s.aim) < 0;
    ctx.save();
    ctx.translate(x, y);
    if (left) ctx.scale(-1, 1);
    ctx.rotate(Math.max(-0.45, Math.min(0.45, (s.vy / 420) * 0.9)));
    if (time - s.hurtAt < 1 && Math.sin(time * 40) > 0) ctx.globalAlpha = 0.45;
    const spin = Math.sin(time * (8 + Math.hypot(s.vx, s.vy) * 0.2)) * 8;
    ctx.fillStyle = '#dbe5e8'; ctx.beginPath(); ctx.ellipse(-20, 0, 2.5, Math.abs(spin) + 1.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#b87812'; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-19, -9); ctx.lineTo(-19, 9); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-5, -16, 10, 9, 3); ctx.fill();
    ctx.fillStyle = '#ffc53d'; ctx.beginPath(); ctx.ellipse(0, 0, 18, 11, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e09d1f'; ctx.beginPath(); ctx.ellipse(0, 3, 16, 7.5, 0, 0, Math.PI); ctx.fill();
    ctx.fillStyle = '#6b470a'; circle(7, -1, 6.4);
    ctx.fillStyle = '#c3f5ff'; circle(7, -1, 4.8);
    ctx.fillStyle = '#fff'; circle(5.6, -2.6, 1.5);
    ctx.restore();
  }
  function wreck(w) {
    ctx.save(); ctx.translate(w.x, w.y + 14); ctx.rotate(-0.12);
    ctx.fillStyle = w.used ? '#3b3f42' : '#7b5c40';
    ctx.beginPath(); ctx.moveTo(-32, -17); ctx.lineTo(29, -13); ctx.lineTo(19, 5); ctx.lineTo(-24, 5); ctx.fill();
    ctx.fillRect(-7, -38, 4, 24);
    if (!w.used) { ctx.fillStyle = '#d9cfae'; ctx.beginPath(); ctx.moveTo(-3, -36); ctx.lineTo(15, -27); ctx.lineTo(-3, -20); ctx.fill(); ctx.fillStyle = '#ffd76a'; circle(-14, -8, 3); circle(0, -7, 3); circle(13, -6, 3); }
    ctx.restore();
  }
  function vent(v, time) {
    ctx.fillStyle = v.used ? '#42525a' : '#5f8792';
    ctx.beginPath(); ctx.ellipse(v.x, v.y + 14, 15, 7, 0, Math.PI, 0); ctx.fill();
    if (v.used) return;
    ctx.strokeStyle = '#c9f8ff'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      const t = (time * 0.6 + i / 6) % 1;
      ctx.globalAlpha = 1 - t; ctx.beginPath(); ctx.arc(v.x + Math.sin(i * 9 + t * 5) * 8, v.y + 8 - t * 46, 2 + t * 4, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function surface(s, time) {
    const { x, y } = s.cave.boat, top = -height, bob = Math.sin(time * 1.3) * 3;
    const sky = ctx.createLinearGradient(0, -420, 0, 0);
    sky.addColorStop(0, '#274b74'); sky.addColorStop(0.6, '#b5838d'); sky.addColorStop(1, '#ffc98b');
    ctx.fillStyle = sky; ctx.fillRect(-900, top, W * TILE + 1800, height + 8);
    ctx.fillStyle = '#fff1c9'; circle(x + 330, -60, 34);
    ctx.fillStyle = shade(0, 'water');
    ctx.beginPath(); ctx.moveTo(-900, 30);
    for (let i = -900; i <= W * TILE + 900; i += 24) ctx.lineTo(i, Math.sin(i * 0.021 + time * 1.5) * 4 + Math.sin(i * 0.05 - time) * 2);
    ctx.lineTo(W * TILE + 900, 30); ctx.fill();
    ctx.save(); ctx.translate(x, y - 16 + bob); ctx.rotate(Math.sin(time) * 0.02);
    ctx.fillStyle = '#e9eef0'; ctx.fillRect(-34, -45, 40, 24); ctx.fillStyle = '#31596b'; for (const i of [-28, -15, -2]) ctx.fillRect(i, -39, 8, 8);
    ctx.fillStyle = '#c9473a'; ctx.beginPath(); ctx.moveTo(-74, -22); ctx.lineTo(82, -22); ctx.lineTo(58, 12); ctx.lineTo(-60, 12); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(-70, -16, 146, 3);
    ctx.strokeStyle = '#ffc53d'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(32, -22); ctx.lineTo(48, -72); ctx.lineTo(82, -56); ctx.stroke();
    ctx.lineWidth = 1.5; ctx.strokeStyle = '#333'; ctx.beginPath(); ctx.moveTo(82, -56); ctx.lineTo(82, 4); ctx.stroke();
    ctx.restore();
  }

  function hole(x, y, r, strength = 1) {
    const g = dtx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(0,0,0,${strength})`); g.addColorStop(0.45, `rgba(0,0,0,${strength * 0.75})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    dtx.fillStyle = g; dtx.beginPath(); dtx.arc(x, y, r, 0, TAU); dtx.fill();
  }
  function darkness(s, x, y, left, top, time) {
    const deep = Cave.depthOf(y), black = Math.min(0.965, Math.max(0, (deep - 15) / 230));
    if (black <= 0) return;
    dtx.setTransform(1, 0, 0, 1, 0, 0);
    dtx.globalCompositeOperation = 'source-over';
    dtx.clearRect(0, 0, dark.width, dark.height);
    dtx.fillStyle = `rgba(1,5,12,${black})`;
    dtx.fillRect(0, 0, dark.width, dark.height);
    dtx.globalCompositeOperation = 'destination-out';
    dtx.setTransform(DARK, 0, 0, DARK, -left * DARK, -top * DARK);
    hole(x, y, s.lamp * 0.72);
    // The headlight: two soft cones, one inside the other.
    for (const [spread, strength] of [[0.52, 0.55], [0.34, 0.85]]) {
      const long = s.lamp * 1.75, g = dtx.createRadialGradient(x, y, 0, x, y, long);
      g.addColorStop(0, `rgba(0,0,0,${strength})`); g.addColorStop(0.6, `rgba(0,0,0,${strength * 0.7})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      dtx.fillStyle = g; dtx.beginPath(); dtx.moveTo(x, y); dtx.arc(x, y, long, s.aim - spread, s.aim + spread); dtx.fill();
    }
    const lit = (o) => Math.abs(o.y - camera.y) < height;
    for (const v of s.cave.vents) if (!v.used && lit(v)) hole(v.x, v.y - 8, 85, 0.6);
    for (const w of s.cave.wrecks) if (!w.used && lit(w)) hole(w.x, w.y, 80, 0.6);
    for (const o of s.cave.loot) if (lit(o)) { if (o.kind === 'heart') hole(o.x, o.y, 190, 0.8); else if (o.kind === 'crystal') hole(o.x, o.y, 55, 0.6); }
    for (const c of s.creatures) if (lit(c)) { if (c.kind === 'jelly') hole(c.x, c.y, 60, 0.6); if (c.kind === 'angler') hole(c.x, c.y - 10, 40, 0.75); }
    for (const t of s.shots) hole(t.x, t.y, 110, 0.9);
    if (s.hunter) hole(s.hunter.x, s.hunter.y, 150 + Math.sin(time * 5) * 20, 0.8);
    if (flash > 0) hole(camera.x, camera.y, width, flash);
    ctx.drawImage(dark, left, top, dark.width / DARK, dark.height / DARK);
  }

  function burst(x, y, count, color, speed, life = 0.8) {
    for (let i = 0; i < count && bits.length < 350; i++) { const a = Math.random() * TAU, v = Math.random() * speed; bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 1.5 + Math.random() * 3, color, life: life * (0.5 + Math.random() * 0.5) }); }
  }
  // Turn what happened in the dive into effects.
  function react(event, s) {
    if (event.type === 'boom') {
      burst(event.x, event.y, 45, '#ffd27a', 330); burst(event.x, event.y, 26, '#8d8790', 180, 1.3);
      shake = Math.max(shake, 11); flash = 0.35;
      if (event.gone) for (const i of chunks.keys()) if (Math.abs((i + 0.5) * ROWS * TILE - event.y) < (ROWS / 2 + 5) * TILE) chunks.delete(i);
    }
    if (event.type === 'loot') { burst(event.x, event.y, 14, COLORS[event.kind], 130); label(event.x, event.y - 16, `${LOOT[event.kind].name} $${Math.round(LOOT[event.kind].value * s.price)}`, COLORS[event.kind]); }
    if (event.type === 'bank') { burst(s.x, s.y, 40, COLORS.gold, 200, 1.2); label(s.x, s.y - 24, `+$${event.paid.toLocaleString('en-US')}`, COLORS.gold); }
    if (event.type === 'air') { burst(event.x, event.y, 30, '#c9f8ff', 140, 1.2); label(event.x, event.y - 20, 'Air', '#c9f8ff'); }
    if (event.type === 'hurt') { shake = Math.max(shake, 5 + event.amount * 0.25); burst(s.x, s.y, 12, '#ff8a7a', 160); label(s.x, s.y - 24, `-${event.amount}`, '#ff8a7a'); }
    if (event.type === 'wake') shake = 22;
    if (event.type === 'lost') { burst(s.x, s.y, 90, '#c9f8ff', 260, 2); shake = 16; }
  }
  const label = (x, y, text, color) => labels.push({ x, y, text, color, life: 1.3 });
  function begin(s) { camera = { x: s.x, y: s.y }; bits = []; labels = []; shake = flash = 0; }

  // `part` is how far we are between the last step and the next, for smooth motion on any screen.
  function frame(s, before, part, dt, thrust) {
    const time = s.time, x = before.x + (s.x - before.x) * part, y = before.y + (s.y - before.y) * part;
    const follow = 1 - Math.exp(-dt * 5);
    camera.x += (x + Math.cos(s.aim) * 45 - camera.x) * follow;
    camera.y += (y + Math.sin(s.aim) * 45 - camera.y) * follow;
    const wide = W * TILE;
    camera.x = width >= wide ? wide / 2 : Math.max(width / 2, Math.min(wide - width / 2, camera.x));
    camera.y = Math.min(H * TILE - height / 2, camera.y);
    shake *= Math.exp(-dt * 6); flash = Math.max(0, flash - dt * 1.5);
    const jolt = calm ? 0 : shake, left = camera.x - width / 2 + (Math.random() - 0.5) * jolt, top = camera.y - height / 2 + (Math.random() - 0.5) * jolt;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const water = ctx.createLinearGradient(0, 0, 0, canvas.height);
    for (let i = 0; i <= 4; i++) water.addColorStop(i / 4, shade(Cave.depthOf(top + (height * i) / 4), 'water'));
    ctx.fillStyle = water; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
    if (top < 40) surface(s, time);
    if (top < 900) { // sunlight
      ctx.fillStyle = '#d8fff010';
      for (let i = 0; i < 8; i++) { const a = i * 260 + Math.sin(time * 0.3 + i) * 30; ctx.beginPath(); ctx.moveTo(a, 2); ctx.lineTo(a + 60, 2); ctx.lineTo(a - 120, 760); ctx.lineTo(a - 270, 760); ctx.fill(); }
    }
    // Specks drifting in the water. Each is tied to a place, and wraps around the view.
    ctx.fillStyle = '#d5f3f038';
    for (let i = 0; i < 70; i++) {
      const wrap = (v, size) => ((v % size) + size) % size, px = left + wrap(i * 173.3 + time * 5 - left * (0.6 + (i % 5) * 0.1), width), py = top + wrap(i * 97.7 + time * (4 + (i % 4)) - top * (0.6 + (i % 5) * 0.1), height);
      if (py > 6) ctx.fillRect(px, py, 1.5 + (i % 3) * 0.7, 1.5 + (i % 3) * 0.7);
    }
    const seen = (o, room = 80) => o.x > left - room && o.x < left + width + room && o.y > top - room && o.y < top + height + room;
    for (const v of s.cave.vents) if (seen(v)) vent(v, time);
    for (const w of s.cave.wrecks) if (seen(w)) wreck(w);
    for (let i = Math.max(0, Math.floor(top / TILE / ROWS)); i * ROWS * TILE < top + height && i * ROWS < H; i++) ctx.drawImage(chunk(s.cave, i), 0, i * ROWS * TILE, W * TILE, ROWS * TILE);
    for (const o of s.cave.loot) if (seen(o) && !Cave.solid(s.cave, Math.floor(o.x / TILE), Math.floor(o.y / TILE))) loot(o, time);
    for (const c of s.creatures) if (seen(c)) creature(c, time, s);
    if (s.hunter && seen(s.hunter, 260)) hunter(s.hunter, s, time);
    for (const t of s.shots) { ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(Math.atan2(t.vy, t.vx)); ctx.fillStyle = '#ff7043'; ctx.beginPath(); ctx.roundRect(-9, -3, 18, 6, 3); ctx.fill(); ctx.restore(); if (Math.random() < 0.7) burst(t.x, t.y, 1, '#d9f8ff', 25); }
    if (!s.over || s.over.docked) submarine(s, time, x, y);
    if (thrust && Math.random() < dt * 22) burst(x - Math.sign(Math.cos(s.aim)) * 20, y, 1, '#c9f8ff90', 25, 1.2);

    for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 1 - 2 * dt; b.vy = b.vy * (1 - 2 * dt) - 30 * dt; b.life -= dt; ctx.globalAlpha = Math.max(0, Math.min(1, b.life * 2)); ctx.fillStyle = b.color; ctx.fillRect(b.x - b.r / 2, b.y - b.r / 2, b.r, b.r); }
    ctx.globalAlpha = 1;
    bits = bits.filter((b) => b.life > 0);

    darkness(s, x, y, left, top, time);

    // From here on, things shine through the dark: the way home, and what the sonar found.
    ctx.fillStyle = s.oxygen < s.maxOxygen * 0.4 || s.hunter ? '#7dffb0' : '#7dffb070';
    for (const t of s.trail) if (seen(t)) circle(t.x, t.y, 2.6);
    const echo = (o, color, r) => { const age = time - (o.seen ?? -99); if (age > 7 || !seen(o)) return; ctx.globalAlpha = Math.min(1, (7 - age) / 2); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(o.x, o.y, r + Math.sin(time * 6) * 1.5, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; };
    for (const o of s.cave.loot) echo(o, COLORS[o.kind], 13);
    for (const v of s.cave.vents) if (!v.used) echo(v, '#c9f8ff', 20);
    for (const w of s.cave.wrecks) if (!w.used) echo(w, '#ffffff', 34);
    for (const c of s.creatures) echo(c, '#ff5147', 20);
    if (s.ping) { ctx.strokeStyle = `rgba(150,255,235,${0.75 * (1 - s.ping.r / Dive.PING_RANGE)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(s.ping.x, s.ping.y, s.ping.r, 0, TAU); ctx.stroke(); }
    ctx.textAlign = 'center'; ctx.font = '700 14px system-ui, sans-serif'; ctx.lineWidth = 3; ctx.strokeStyle = '#000a';
    for (const l of labels) { l.life -= dt; l.y -= 26 * dt; ctx.globalAlpha = Math.max(0, Math.min(1, l.life * 2)); ctx.strokeText(l.text, l.x, l.y); ctx.fillStyle = l.color; ctx.fillText(l.text, l.x, l.y); }
    ctx.globalAlpha = 1;
    labels = labels.filter((l) => l.life > 0);
    if (s.crushing || s.hull < s.maxHull * 0.25 || s.oxygen === 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const cw = canvas.width / 2, ch = canvas.height / 2, g = ctx.createRadialGradient(cw, ch, ch * 0.6, cw, ch, Math.hypot(cw, ch));
      g.addColorStop(0, 'rgba(160,10,10,0)'); g.addColorStop(1, `rgba(160,10,10,${0.4 + Math.sin(time * 5) * 0.12})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }
  // Where a point on the page is, seen from the submarine.
  function aimAt(px, py, s) {
    const f = canvas.width / innerWidth / scale;
    return Math.atan2(camera.y - height / 2 + py * f - s.y, camera.x - width / 2 + px * f - s.x);
  }
  addEventListener('resize', resize);
  resize();
  return { begin, frame, react, aimAt, zone };
})();
