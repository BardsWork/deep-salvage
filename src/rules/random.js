// Seeded random numbers, so one seed always gives the same cave. No browser code.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Random = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const fresh = () => Math.floor(Math.random() * 4294967296);
  // mulberry32
  function make(seed) {
    let a = seed >>> 0;
    const next = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.between = (lo, hi) => lo + (hi - lo) * next();
    next.int = (lo, hi) => Math.floor(next.between(lo, hi + 1));
    next.pick = (list) => list[Math.floor(next() * list.length)];
    return next;
  }
  return { fresh, make };
});
