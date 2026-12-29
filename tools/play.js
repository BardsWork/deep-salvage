// Opens the game in a hidden, silent Chrome. The parts do not depend on each other, so they can run at the same time.
// Run speed on its own, or the others will slow it down.
// node tools/play.js <depths|story|phone|speed> <folder for the pictures>
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const part = process.argv[2], out = process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), 'deep-salvage-'));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'deep-salvage-chrome-'));
const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--mute-audio', ...(part === 'speed' ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl-egl'] : []), '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const port = await new Promise((r) => { let text = ''; chrome.stderr.on('data', (d) => { text += d; const m = text.match(/127\.0\.0\.1:(\d+)/); if (m) r(m[1]); }); });
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
  const socket = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map(), errors = [];
  await new Promise((r) => { socket.onopen = r; });
  let id = 0;
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { waiting.get(m.id)(m.result ?? m); waiting.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); socket.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) errors.push(r.exceptionDetails.exception?.description); return r.result?.value; };
  const picture = async (name) => fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
  const key = async (code, ms = 60) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', code }); await wait(ms); await send('Input.dispatchKeyEvent', { type: 'keyUp', code }); };
  const size = (width, height, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  const speed = () => run('new Promise((done) => { const t = []; let last = performance.now(); const f = (n) => { t.push(n - last); last = n; t.length < 120 ? requestAnimationFrame(f) : done(t.sort((a, b) => a - b)); }; requestAnimationFrame(f); }).then((t) => `median ${t[60].toFixed(1)} ms, slowest 5% ${t[113].toFixed(1)} ms`)');
  const goTo = (row) => run(`(() => { const d = game.dive, c = d.cave; d.oxygen = d.maxOxygen; d.hull = d.maxHull; d.safeDepth = 2000; for (let y = ${row}; ; y++) for (let x = 20; x < 40; x++) if ([0, 1, -1, 56, -56, 57, -57, 55, -55].every((n) => !c.tiles[y * 56 + x + n])) { d.x = (x + 0.5) * 32; d.y = (y + 0.5) * 32; return; } })()`);

  const check = (name, good) => { console.log(good ? 'ok  ' : 'FAIL', name); if (!good) process.exitCode = 1; };
  const click = (what) => run(`document.querySelector('${what}').click()`);
  const DEPTHS = [['shallows', 40], ['twilight', 90], ['midnight', 150], ['abyss', 215]];

  await send('Runtime.enable'); await send('Page.enable');
  if (part === 'phone') { await send('Emulation.setTouchEmulationEnabled', { enabled: true }); await size(390, 844, true); } else await size(2560, 1440);
  await send('Page.navigate', { url: `file://${path.resolve(__dirname, '../index.html')}#test` });
  for (let i = 0; i < 50 && !(await run("typeof game === 'object' && Boolean(document.querySelector('.card'))")); i++) await wait(100);
  await wait(300);

  const parts = {
    async depths() {
      for (const [name, row] of DEPTHS) {
        await run('game.startDive()');
        await goTo(row);
        await run('game.dive.cave.wrecks = []; game.dive.hull = 1000');
        await wait(900); await key('Space'); await wait(600);
        await picture(name);
        check(`${name}: sonar found something`, await run('game.dive.cave.loot.some((o) => o.seen)'));
      }
    },
    async story() {
      await picture('menu');
      await click('#go');
      await key('KeyS', 1000);
      check('the keyboard steers', await run('game.dive.y > 100'));
      await run("(() => { const d = game.dive, w = d.cave.wrecks[0]; d.creatures = []; d.safeDepth = 2000; d.x = w.x; d.y = w.y; })()");
      await wait(300); await picture('wreck');
      await key('Digit1');
      check('a wreck gives one thing', await run("game.mode === 'dive' && game.dive.perks.length === 1"));
      await key('KeyP'); check('pause', await run("game.mode === 'pause'")); await key('KeyP');
      const toBoat = () => run('(() => { const d = game.dive; d.hunter = null; d.x = d.cave.boat.x; d.y = d.cave.boat.y + 40; d.vx = d.vy = 0; })()');
      await run("game.dive.cargo = ['pearl']; window.cave = game.dive.cave");
      await toBoat(); await wait(600); await picture('bank');
      check('the boat buys the cargo and the dive goes on', await run("game.mode === 'dive' && !game.dive.cargo.length && game.save.money >= 32 && JSON.parse(localStorage['deep-salvage']).money >= 32"));
      await key('KeyE'); await wait(200); await picture('shop');
      await click('#back'); await wait(200);
      check('back to the same cave', await run("game.mode === 'dive' && game.dive.cave === cave && !game.dive.over"));
      await run("(() => { const d = game.dive; d.creatures = []; d.safeDepth = 2000; const h = d.cave.loot.find((o) => o.kind === 'heart'); d.cargo = []; d.capacity = 30; d.hull = d.oxygen = 60; d.x = h.x - 60; d.y = h.y; })()");
      await key('KeyD', 500); await wait(3500);
      await picture('leviathan');
      check('the Leviathan wakes', await run('Boolean(game.dive.hunter)'));
      await toBoat(); await wait(400); await picture('won');
      check('the Heart wins and pays', await run("game.mode === 'shop' && game.save.won && game.save.money >= 2000"));
      await click('[data-buy=tank]');
      check('the shop sells', await run('game.save.levels.tank === 1'));
      await send('Page.reload'); await wait(700);
      check('the game is saved', await run('game.save.levels.tank === 1 && game.save.won'));
      await run('game.startDive()'); await wait(100);
      await run('game.dive.hull = 0.001; game.dive.oxygen = 0');
      await wait(2000); await picture('lost');
      check('sinking leads to the shop', await run("game.mode === 'shop' && !game.dive.over.docked"));
    },
    async phone() {
      await picture('phone-menu');
      await run('game.startDive()'); await goTo(40);
      const at = await run("(() => { const b = document.getElementById('stick').getBoundingClientRect(); return { x: b.x + 60, y: b.y + 60 }; })()");
      const x0 = await run('game.dive.x');
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x + 45, y: at.y }] });
      await wait(500);
      check('the stick steers', (await run('game.dive.x')) > x0 + 5);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await picture('phone-dive');
      await run('game.showShop()'); await wait(150); await picture('phone-shop');
    },
    async speed() {
      console.log('graphics:', await run("(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g?.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'none'; })()"));
      for (const [name, row] of DEPTHS) {
        await run('game.startDive()'); await goTo(row);
        await run('game.dive.cave.wrecks = []; game.dive.hull = 1000');
        await wait(600);
        console.log(name, await speed());
      }
    },
  };
  await parts[part]();
  check(`no errors on the page ${errors.join('\n')}`, !errors.length);
  console.log('pictures in', out);
  socket.close();
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { chrome.once('exit', () => fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 })); chrome.kill(); });
