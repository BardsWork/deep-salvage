# Deep Salvage

A browser game about a small submarine and a limited supply of air. Dive into a cave that is new every time, fill the hold, get back to the boat, buy a better submarine, go deeper. The Abyssal Heart lies at 1,000 m, and something sleeps under it.

![The submarine at 600 m: sonar has marked loot and creatures in the dark](docs/preview.png)

No engine, no build step, no dependencies. Works on computers and phones.

## Play

Open `index.html` in a modern browser.

| Key | Action |
|---|---|
| W A S D or arrows | Steer |
| Mouse | Point the light |
| Click or F | Torpedo: blasts rock and creatures |
| Space | Sonar: shows what is near and stuns creatures. Costs 2 s of air |
| Q | Drop the cheapest cargo |
| E | Shop, repair and refill, at the boat |
| P / M | Pause / sound |

- Reaching the boat sells your cargo and empties the hold. That money is safe, and the dive goes on.
- After a visit to the shop, go back to the same cave or try a new one. What you took stays taken.
- Heavy cargo slows you down.
- Below your hull's safe depth, the pressure crushes you.
- Bubbling vents refill air, once each.
- Wrecks offer one of three things that last as long as you stay in that cave.
- Sonar also shows loot buried in rock. Torpedoes get it out.
- Green lights mark the way you came.
- If you sink, the cargo on board is lost and insurance pays a fifth of its value.

Progress is kept in your browser.

## Development

**`src/rules/`**: how the game works. No browser code, so Node can test it.
- `random.js`: seeded random numbers.
- `cave.js`: builds a cave, its loot and its creatures from a seed.
- `dive.js`: one dive, in steps of 1/60 second.
- `upgrades.js`: the shop, what wrecks hold, and the saved game.

**`src/screen/`**: what you see and hear: `ui.js` (input, loop, menus), `draw.js`, `sound.js`, `style.css`.

**`test/`**: `node --test` runs all tests.

**`tools/bot.js`**: an automatic player. `node tools/bot.js 8` plays 8 whole games and prints how long they took. Run it after changing prices, air or loot.

**`tools/play.js`**: checks the real page in a hidden, silent Chrome and takes pictures. `node tools/play.js <depths|story|phone|speed> <folder>`.

## License

All rights reserved, free to play, share and stream: see [LICENSE](LICENSE).
