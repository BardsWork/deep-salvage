// Every sound is made here, from plain tones and noise. No files.
const Sound = (() => {
  'use strict';
  let audio, noise, on = true;
  // Browsers allow sound only after a click or key.
  function wake() {
    if (!audio) {
      audio = new AudioContext();
      noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (audio.state === 'suspended') audio.resume();
  }
  function play(source, length, loud, delay, filter) {
    const t = audio.currentTime + delay, gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(loud, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    let node = source;
    if (filter) { const f = audio.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; node = node.connect(f); }
    node.connect(gain).connect(audio.destination);
    source.start(t); source.stop(t + length + 0.02);
  }
  function tone(from, length, loud, { delay = 0, to = from, type = 'sine' } = {}) {
    if (!audio || !on) return;
    const o = audio.createOscillator(), t = audio.currentTime + delay;
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    play(o, length, loud, delay);
  }
  function hiss(length, loud, filter, delay = 0) {
    if (!audio || !on) return;
    const b = audio.createBufferSource();
    b.buffer = noise; b.loop = true;
    play(b, length, loud, delay, filter);
  }
  const RICH = { scrap: 0, copper: 1, pearl: 2, gold: 3, idol: 4, crystal: 5, heart: 7 };
  return {
    wake,
    toggle: () => (on = !on),
    set: (v) => { on = v; },
    isOn: () => on,
    ping() { tone(1250, 1.1, 0.16, { to: 1180 }); tone(1250, 0.9, 0.05, { delay: 0.45, to: 1150 }); },
    fire() { hiss(0.35, 0.2, 900); tone(220, 0.3, 0.12, { to: 90 }); },
    boom() { hiss(0.8, 0.5, 500); tone(110, 0.7, 0.4, { to: 32 }); },
    bump() { tone(120, 0.12, 0.14, { to: 70 }); },
    hurt() { tone(190, 0.3, 0.2, { to: 60, type: 'sawtooth' }); hiss(0.25, 0.2, 1200); },
    loot(kind) { [523, 659, 784, 1047].forEach((n, i) => tone(n * (1 + RICH[kind] * 0.08), 0.18, 0.08, { delay: i * 0.055, type: 'triangle' })); },
    full() { tone(300, 0.12, 0.1, { type: 'square' }); tone(240, 0.18, 0.1, { delay: 0.13, type: 'square' }); },
    drop() { tone(400, 0.2, 0.1, { to: 180 }); },
    air() { for (let i = 0; i < 9; i++) tone(350 + Math.random() * 500, 0.12, 0.07, { delay: i * 0.06, to: 1100 }); },
    wreck() { tone(330, 0.4, 0.1, { type: 'triangle' }); tone(495, 0.6, 0.1, { delay: 0.14, type: 'triangle' }); },
    growl() { tone(95, 0.55, 0.16, { to: 55, type: 'sawtooth' }); },
    fuse() { for (let i = 0; i < 4; i++) tone(1500, 0.06, 0.1, { delay: i * 0.16, type: 'square' }); },
    wake2() { tone(70, 2.6, 0.45, { to: 28, type: 'sawtooth' }); hiss(2.4, 0.3, 220); },
    stun() { tone(160, 0.8, 0.25, { to: 45, type: 'sawtooth' }); },
    alarm() { tone(740, 0.13, 0.09, { type: 'square' }); tone(740, 0.13, 0.09, { delay: 0.2, type: 'square' }); },
    creak() { tone(75 + Math.random() * 50, 0.7, 0.2, { to: 48, type: 'sawtooth' }); },
    lost() { tone(240, 1.6, 0.25, { to: 35, type: 'sawtooth' }); hiss(1.8, 0.4, 420); },
    bank() { [660, 880, 1100, 1320].forEach((n, i) => tone(n, 0.16, 0.09, { delay: i * 0.07, type: 'triangle' })); },
    buy() { tone(440, 0.1, 0.12, { type: 'square' }); tone(880, 0.2, 0.09, { delay: 0.09, type: 'triangle' }); },
  };
})();
