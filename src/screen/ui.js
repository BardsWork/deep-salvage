// The page: input, the game loop, the readouts and the menus.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id), panel = $('panel');
  const SAVE = 'deep-salvage', SOUND = 'deep-salvage-sound';
  const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, text) => { try { localStorage.setItem(key, text); } catch { /* private window: play without saving */ } };
  let game = Upgrades.load(read(SAVE)), dive = null, before = { x: 0, y: 0 }, mode = 'menu', behind = 0, last = 0;
  let zoneName = '', alarmAt = 0, toastTimer;
  const keys = new Set(), pressed = {}, stick = { x: 0, y: 0, id: null }, mouse = { x: 0, y: 0, moved: -1e9 };
  const touch = matchMedia('(pointer: coarse)').matches;
  Sound.set(read(SOUND) !== 'off');
  const save = () => write(SAVE, JSON.stringify(game));
  const money = (n) => `$${n.toLocaleString('en-US')}`;

  // ---- Input
  const MOVE = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  const PRESS = { Space: 'ping', KeyF: 'fire', KeyQ: 'drop', KeyE: 'dock' };
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    Sound.wake();
    if (e.code === 'KeyM' && !e.repeat) return toggleSound();
    if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) { if (mode === 'dive') return pause(); if (mode === 'pause') return resume(); }
    if (mode === 'perk' && /^Digit[123]$/.test(e.code)) return pick(Number(e.code.at(-1)) - 1);
    if (mode !== 'dive') return;
    if (MOVE[e.code]) { keys.add(e.code); e.preventDefault(); }
    if (PRESS[e.code]) { e.preventDefault(); if (!e.repeat) pressed[PRESS[e.code]] = true; }
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); if (mode === 'dive') pause(); });
  addEventListener('mousemove', (e) => { if (!touch) Object.assign(mouse, { x: e.clientX, y: e.clientY, moved: performance.now() }); });
  $('sea').addEventListener('mousedown', (e) => { if (mode === 'dive' && !touch && e.button === 0) { Object.assign(mouse, { x: e.clientX, y: e.clientY, moved: performance.now() }); pressed.fire = true; } });
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointerdown', () => Sound.wake());
  $('touch').addEventListener('pointerdown', (e) => {
    const button = e.target.closest('[data-press]');
    if (button) { pressed[button.dataset.press] = true; return; }
    if (e.target.id === 'pauseButton') return pause();
    if (e.clientX < innerWidth / 2 && stick.id === null) { stick.id = e.pointerId; steer(e); }
  });
  addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) steer(e); });
  for (const end of ['pointerup', 'pointercancel']) addEventListener(end, (e) => { if (e.pointerId === stick.id) letGo(); });
  function steer(e) {
    const box = $('stick').getBoundingClientRect(), dx = (e.clientX - box.left - 60) / 50, dy = (e.clientY - box.top - 60) / 50, far = Math.max(1, Math.hypot(dx, dy));
    stick.x = dx / far; stick.y = dy / far;
    $('knob').style.transform = `translate(${stick.x * 40}px, ${stick.y * 40}px)`;
  }
  function letGo() { Object.assign(stick, { x: 0, y: 0, id: null }); $('knob').style.transform = ''; }
  $('dockButton').addEventListener('click', () => { pressed.dock = true; });
  function input(now) {
    let { x, y } = stick;
    for (const code of keys) { x += MOVE[code][0]; y += MOVE[code][1]; }
    // The light follows the mouse, or the way you steer if the mouse has been still.
    let aim;
    if (now - mouse.moved < 4000) aim = Draw.aimAt(mouse.x, mouse.y, dive);
    else if (x || y) { const turn = Math.atan2(y, x) - dive.aim; aim = dive.aim + Math.atan2(Math.sin(turn), Math.cos(turn)) * 0.14; }
    return { x, y, aim };
  }

  // ---- The dive
  function startDive() {
    dive = Dive.start(game, Random.fresh());
    before = { x: dive.x, y: dive.y };
    zoneName = ''; behind = 0;
    Draw.begin(dive);
    play();
  }
  function goBack() {
    Dive.refit(dive, game);
    before = { x: dive.x, y: dive.y };
    behind = 0;
    Draw.begin(dive);
    play();
  }
  function play() {
    mode = 'dive';
    panel.replaceChildren();
    keys.clear(); letGo();
    for (const k of Object.keys(pressed)) delete pressed[k];
    $('hud').hidden = false; $('touch').hidden = !touch;
  }
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!dive) return;
    let thrust = false;
    if (mode === 'dive') {
      const move = input(now);
      thrust = Boolean(move.x || move.y);
      behind += dt;
      while (behind >= Dive.STEP && mode === 'dive') {
        behind -= Dive.STEP;
        before = { x: dive.x, y: dive.y };
        Dive.step(dive, { ...move, ...pressed });
        for (const k of Object.keys(pressed)) delete pressed[k];
        for (const e of dive.events.splice(0)) happen(e);
        if (dive.choice) showPerks();
        if (dive.over) finish();
      }
      readouts(now);
    } else if (mode === 'menu') { dive.time += dt; }
    Draw.frame(dive, before, mode === 'dive' ? behind / Dive.STEP : 1, dt, thrust);
  }
  function happen(e) {
    Draw.react(e, dive);
    ({ wake: Sound.wake2, loot: () => Sound.loot(e.kind) }[e.type] || Sound[e.type] || (() => {}))();
    if (e.type === 'full') toast(`Cargo full. No room for ${Cave.LOOT[e.kind].name}. ${touch ? 'Drop' : 'Q drops'} the cheapest.`);
    if (e.type === 'bank') { Dive.pay(game, dive); save(); toast(`Cargo sold for ${money(e.paid)}. The money is safe`); }
    if (e.type === 'drop') toast(`Dropped ${Cave.LOOT[e.kind].name}`);
    if (e.type === 'wake') toast('Something woke up. Get to the surface!', true, 5000);
  }
  function toast(text, bad = false, time = 2600) {
    const t = $('toast');
    t.textContent = text; t.className = bad ? 'on bad' : 'on';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = bad ? 'bad' : ''; }, time);
  }
  function readouts(now) {
    const s = dive, deep = Dive.depth(s), carried = Dive.load(s);
    const bar = (id, part, low, text) => { $(`${id}Bar`).style.transform = `scaleX(${Math.max(0, Math.min(1, part))})`; $(`${id}Gauge`).classList.toggle('low', low); $(`${id}Text`).textContent = text; };
    const lowAir = s.oxygen < s.maxOxygen * 0.25;
    bar('air', s.oxygen / s.maxOxygen, lowAir, `${Math.ceil(s.oxygen)} s`);
    bar('hull', s.hull / s.maxHull, s.hull < s.maxHull * 0.3, Math.ceil(s.hull));
    bar('cargo', carried / s.capacity, false, `${carried}/${s.capacity}`);
    $('depthText').textContent = `${Math.round(deep)} m`;
    $('safeText').textContent = s.crushing ? 'Too deep! Hull is failing' : `safe to ${s.safeDepth} m`;
    $('depthText').parentElement.classList.toggle('low', s.crushing);
    $('worthText').textContent = `Cargo ${money(Dive.worth(s))}`;
    $('bankText').textContent = `Bank ${money(game.money)}`;
    $('ammoText').textContent = `Torpedoes: ${s.torpedoes}`;
    const wait = Dive.PING_WAIT - (s.time - s.pingAt);
    $('pingText').textContent = wait > 0 ? `Sonar in ${Math.ceil(wait)}` : 'Sonar ready';
    $('dockButton').hidden = mode !== 'dive' || !Dive.canDock(s);
    if ((lowAir || s.crushing) && now > alarmAt) { alarmAt = now + (s.oxygen < 10 ? 900 : 2400); if (s.crushing) Sound.creak(); else Sound.alarm(); }
    const zone = Draw.zone(deep).name;
    if (zone !== zoneName && s.y > 100) { zoneName = zone; toast(zone); }
  }
  function finish() {
    mode = 'over';
    const { over } = dive;
    Dive.settle(game, dive);
    save();
    $('dockButton').hidden = true;
    if (over.docked) showShop(); else setTimeout(showShop, 1500);
  }

  // ---- Menus
  function show(html, small, focus = true) {
    panel.innerHTML = `<section class="card${small ? ' small' : ''}">${html}</section>`;
    panel.scrollTop = 0;
    if (focus) panel.querySelector('.main')?.focus({ preventScroll: true });
    else document.activeElement?.blur(); // so that a key still held from the dive cannot press a button
  }
  const on = (id, act) => $(id)?.addEventListener('click', act);
  const soundName = () => (Sound.isOn() ? 'Sound: on' : 'Sound: off');
  function toggleSound() { Sound.toggle(); write(SOUND, Sound.isOn() ? 'on' : 'off'); if ($('sound')) $('sound').textContent = soundName(); else toast(soundName()); }
  const HELP = touch
    ? '<dl class="keys"><dt>Left thumb</dt><dd>Steer. The light points where you go</dd><dt>Sonar</dt><dd>Show what is near and stun creatures. Costs 2 s of air</dd><dt>Fire</dt><dd>Torpedo: blasts rock and creatures</dd><dt>Drop</dt><dd>Let go of the cheapest cargo</dd></dl>'
    : '<dl class="keys"><dt><kbd>W A S D</kbd> or arrows</dt><dd>Steer</dd><dt>Mouse</dt><dd>Point the light</dd><dt>Click or <kbd>F</kbd></dt><dd>Torpedo: blasts rock and creatures</dd><dt><kbd>Space</kbd></dt><dd>Sonar: shows what is near and stuns creatures. Costs 2 s of air</dd><dt><kbd>Q</kbd></dt><dd>Drop the cheapest cargo</dd><dt><kbd>P</kbd> <kbd>M</kbd></dt><dd>Pause, sound</dd></dl>';
  function showMenu() {
    mode = 'menu';
    dive = Dive.start(game, Random.fresh());
    before = { x: dive.x, y: dive.y };
    Draw.begin(dive);
    $('hud').hidden = $('touch').hidden = true;
    const played = game.dives > 0;
    show(`<h1>Deep Salvage</h1><p>Dive, fill the hold, and get back to the boat before your air runs out. The Abyssal Heart lies at 1,000 m.</p>
      ${HELP}
      <p class="dim" style="margin-top:16px">Heavy cargo slows you down. Bubbling vents refill air. Green lights mark the way you came. Reach the boat to sell your cargo and empty the hold, as often as you like. If you sink, you lose only what is on board, and get back a fifth of its value.</p>
      <div class="row"><button class="main" id="go">${played ? 'Continue' : 'Dive'}</button>${played ? '<button class="plain" id="fresh">New game</button>' : ''}<button class="plain" id="sound">${soundName()}</button></div>`, true);
    on('go', () => (played ? showShop() : startDive()));
    on('sound', toggleSound);
    on('fresh', askNew);
  }
  function askNew() {
    show(`<h2>Start over?</h2><p>This erases your ${money(game.money)}, all upgrades and your ${game.deepest} m record.</p><div class="row"><button class="main" id="keep">Keep my game</button><button class="plain" id="erase">Erase and start over</button></div>`, true);
    on('keep', showMenu);
    on('erase', () => { game = Upgrades.newGame(); save(); showMenu(); });
  }
  function report() {
    const over = dive?.over;
    if (!over) return `<h2>The boat</h2><p class="dim">${game.dives} dives, deepest ${game.deepest} m</p>`;
    const deep = Math.round(dive.deepest);
    if (over.won) return `<h2>You raised the Abyssal Heart</h2><p>It took ${game.dives} dives. The haul sold for ${money(over.paid)}. Keep diving if you like: the sea makes a new cave every time.</p>`;
    if (over.docked) return `<h2>Back on board</h2><p>You reached ${deep} m and sold ${money(over.paid)} of cargo. The submarine is repaired and refilled.</p>`;
    return `<h2>Submarine lost</h2><p>Sunk by ${over.why} after reaching ${deep} m. Insurance paid ${money(over.paid)}. Money in the bank is safe.</p>`;
  }
  function showShop() {
    mode = 'shop';
    $('hud').hidden = $('touch').hidden = true;
    const items = Upgrades.SHOP.map((u) => {
      const level = game.levels[u.id], price = Upgrades.cost(game, u.id), top = price === undefined;
      return `<button class="item" data-buy="${u.id}" ${top || price > game.money ? 'disabled' : ''}><span class="top"><span>${u.name}</span><span class="price">${top ? 'Best' : money(price)}</span></span>
        <span class="pips" aria-label="Level ${level} of ${Upgrades.MAX}">${'●'.repeat(level)}${'○'.repeat(Upgrades.MAX - level)}</span>
        <small>Now: ${u.show(u.values[level], level)}</small>${top ? '' : `<small>Next: ${u.show(u.values[level + 1], level + 1)}</small>`}</button>`;
    }).join('');
    show(`${report()}<div class="money">${money(game.money)}</div><div class="shop">${items}</div><div class="row">${dive?.over?.docked ? '<button class="main" id="back">Back to this cave</button><button class="plain" id="go">New cave</button>' : '<button class="main" id="go">Dive</button>'}<button class="plain" id="menu">Menu</button></div>`, false, false);
    for (const b of panel.querySelectorAll('[data-buy]')) b.addEventListener('click', () => {
      if (!Upgrades.buy(game, b.dataset.buy)) return;
      Sound.buy(); save();
      const at = panel.scrollTop;
      showShop();
      panel.scrollTop = at;
    });
    on('go', startDive);
    on('back', goBack);
    on('menu', showMenu);
  }
  function showPerks() {
    mode = 'perk';
    show(`<h2>A wreck. Take one thing</h2><p class="dim">It lasts as long as you stay in this cave.</p><div class="shop">${dive.choice.map((p, i) => `<button class="item" data-pick="${i}"><span class="top"><span>${p.name}</span>${touch ? '' : `<kbd>${i + 1}</kbd>`}</span><small>${p.text}</small></button>`).join('')}</div>`, false, false);
    for (const b of panel.querySelectorAll('[data-pick]')) b.addEventListener('click', () => pick(Number(b.dataset.pick)));
  }
  function pick(index) {
    if (!dive.choice?.[index]) return;
    const { name } = dive.choice[index];
    Dive.choose(dive, index);
    Sound.buy();
    play();
    toast(name);
  }
  function pause() {
    mode = 'pause';
    show(`<h2>Paused</h2>${HELP}<div class="row"><button class="main" id="go">Keep diving</button><button class="plain" id="sound">${soundName()}</button><button class="plain" id="quit">Abandon dive</button></div><p class="dim" style="margin:12px 0 0">Abandoning loses the cargo on board. Money in the bank is safe.</p>`, true);
    on('go', resume);
    on('sound', toggleSound);
    on('quit', () => { dive = null; showMenu(); });
  }
  function resume() { play(); }

  showMenu();
  requestAnimationFrame((now) => { last = now; loop(now); });
  if (location.hash === '#test') window.game = { get dive() { return dive; }, get mode() { return mode; }, get save() { return game; }, startDive, showShop }; // for tools/play.js
})();
