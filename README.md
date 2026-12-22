# Lighthouse Keeper

An idle coast-keeping game. Keep the lamps burning through storms, guide ships past the rocks for their tolls, hire keepers, and grow one ruined light into a chain of ten lighthouses along the coast.

Live: https://zach-shirley.github.io/lighthouse-keeper/

## How to play
- A lit lighthouse guides each passing ship past its rocks for a toll. When the oil runs out, ships wreck.
- Tap **Fill** (or the tower) to buy oil. **Storms** burn oil twice as fast and double the tolls.
- **Lens** raises tolls, **Tank** holds more oil, a **keeper** refills the lamp by itself.
- While the game is closed (up to 8 hours) keepers collect part of the tolls: 20% at first, up to 40% with the **Harbour Office**.
- 20 achievements (★), each worth +3% on every toll.

## Running it
Plain HTML, CSS and JavaScript, no build step. Serve the folder and open `index.html`.
The economy is in `rules.js`, shared by the page and by `node sim.js`, which plays engaged, casual and lazy keepers over several seeds.

## Tested
Headless Chromium, muted, at 375x812 touch and desktop: a fresh start, a save from the first version, away earnings, the log, and reloads. Not tested on a real phone, in Safari, or by ear.

Made with heavy AI assistance (Claude Code).

All rights reserved; source is public to read.
