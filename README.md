# MONKEY SWING

A one-touch endless vine-swinging game for the browser. Hold to grab a vine,
pump the swing bigger, release on the upswing and fly — through an emerald
forest, waterfall falls, ancient ruins, sky heights and the wild, then round
again, faster and richer.

**Made with ❤️ by Junayed**

## Controls

| Action | Input |
| --- | --- |
| Grab a vine / pump the swing | **Hold** mouse, touch, or `Space` |
| Release and fly | Let go |
| Dive (in mid-air, no vine in reach) | Keep holding |
| Pause | `Esc` / `P`, or the pause button |
| Restart | `R` |
| Play | `Enter` |
| Mute | `M` |

Release on the **upswing** for height and speed. Holding while you swing pumps
energy into the vine, so a weak catch can be worked up into a huge launch.
Don't touch the ground.

## The worlds

Distance is in metres (50 world pixels = 1 m). Worlds blend into each other
over the last 40 m, and cycle every 1,700 m with wider gaps and richer bananas.

| World | From | Bananas | Notes |
| --- | --- | --- | --- |
| Emerald Forest | 0 m | ×1 | Fresh vines, gentle opening |
| Waterfall Falls | 250 m | ×2 | Splash landings |
| Ancient Ruins | 550 m | ×2 | Falling rocks begin (watch the shadows) |
| Sky Heights | 900 m | ×3 | Longer gaps |
| The Wild | 1,300 m | ×4 | Hold on tight |

Along the way: banana arcs, trails, circles and high lines, giant bananas
(+20), banana magnets, star shields, spiky plants, bounceable broken stumps,
distance signs every 500 m, and a **YOUR BEST** sign planted where your record
run ended.

## Shop & missions

Bananas bank at the end of each run and buy permanent upgrades:

- **Longer Vines** — longer vines, longer grab reach (5 levels)
- **Swing Boost** — pump harder, launch higher (5)
- **Magnet Time** — magnets pull longer, from further (5)
- **Extra Life** — star-shield saves every run (3)
- **Head Start** — blast off the starting rock deep into the jungle (5)

Three rotating missions (distance, swings, bananas, giant bananas, sky height,
magnets, lifetime totals) pay banana bonuses and replace themselves with
harder ones. Best distance, bank, upgrades, missions and settings persist in
`localStorage` under `monkey-swing-v1`.

## Tech

- Vanilla HTML5 Canvas + DOM overlay UI. **No build step, no dependencies**
  (one Google Font with a system fallback). Deploys as static files.
- `js/game.js` — physics, world generation, UI, save, shop, missions, input
- `js/art.js` — all procedural Canvas art (no image assets)
- `js/audio.js` — all procedural Web Audio music and SFX (no audio assets)
- `css/style.css` — wooden / parchment jungle UI

### Physics

Fixed 1/120 s timestep with an accumulator. Swinging is a real pendulum:
angle `theta` from vertical, angular velocity `omega`,
`alpha = -(g/L)·sin(theta) - damping·omega + pump`, gravity 1620 px/s².
On grab, air velocity is projected onto the rope tangent so momentum carries
through, and the rope reels smoothly to its natural length instead of
teleporting the monkey. Holding pumps tangentially in the direction of travel
(with an energy ceiling, so the monkey never loops the branch). Release hands
back the exact tangential velocity. Light quadratic air resistance; holding
in mid-air with no vine in reach dives.

World generation is endless and reachable by construction: vine spacing grows
from ~330 px to a 540 px cap while grab reach is 345 px+ to the vine itself,
obstacles sit low and between vines, and falling rocks are sparse, shadow-
telegraphed, and knock you *up* rather than ending the run.

Responsive and DPR-aware (capped at 2), portrait phones stay playable, and the
camera leads the monkey with speed-based lookahead and vertical tracking.

### Test hook

`window.__game` exposes `getState()`, `start()`, `hold(bool)`,
`setAutoplay(bool)` (a bot that plays by the real rules), `step(seconds)`
(synchronous simulation for headless tests), `setTimeScale(n)`,
`giveBananas(n)`, `buy(id)`, `openShop()`, `gameOver()`, `restart()` and more.

## Run locally

```bash
npx serve .
# or any static file server — then open index.html
```
