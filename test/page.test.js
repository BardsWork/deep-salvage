'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

test('the page loads exactly the files in src, and all are valid', () => {
  const files = [...read('index.html').matchAll(/(?:src|href)="([^":]+)"/g)].map((m) => m[1]);
  const made = ['rules', 'screen'].flatMap((d) => fs.readdirSync(path.join(__dirname, '../src', d)).map((f) => `src/${d}/${f}`));
  assert.deepStrictEqual(files.sort(), made.sort());
  for (const name of files.filter((f) => f.endsWith('.js'))) assert.doesNotThrow(() => new vm.Script(read(name), { filename: name }), name);
});

test('every element the screen looks up exists', () => {
  const ui = read('src/screen/ui.js'), html = read('index.html') + ui;
  for (const [, id] of ui.matchAll(/(?:\$|on)\('(\w+)'/g)) assert.ok(html.includes(`id="${id}"`), id);
});
