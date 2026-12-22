# MONKEY SWING v3

A one-touch endless vine-swinging game for the browser. Hold to grab a vine,
release to fly — through a misty lime-canopy forest, golden clouds and a
rainbow waterfall world. v3 professional rebuild: original AI-generated painterly layered jungle
assets (embedded, optimized WebP), rigged animated monkey, professional
wood/parchment UI kit, original procedural music/SFX, no build step.

**Made with ❤️ by Junayed**

## Controls

| Action | Input |
| --- | --- |
| Grab a vine / pump the swing | **Hold** mouse, touch, or `Space` |
| Release and fly | Let go |
| Dive (mid-air, no vine in reach) | Keep holding |
| Pause | `Esc` / `P` or the wooden pause button |
| Restart | `R` |

First run: a short story scene, then a staged tutorial (hold, release,
land — then two vines, then release timing). Both replayable from Settings.

## The game

- Small monkey, long diagonal vines from wooden peg anchors (leaf-ball
  anchors in the waterfall world), generous grab, momentum-preserving
  pendulum physics at a fixed 1/120 s timestep.
- Banana arcs / trails / grids / circles / spirals, giant bananas (+20),
  magnets, spiky-plant bounce + stun, telegraphed falling rocks,
  YOUR BEST sign in the world.
- Worlds every 275 m alternate forest / waterfall; banana value is
  multiplied by the world number (x2 in World 2), with a letterboxed
  world-intro card and rainbow.
- Death opens a parchment continue panel (50 bananas, free first time
  if you can't afford it, or an Extra Life), then a brown results/shop
  screen: double-bananas toggle, persistent power-ups (Vine Fertilizer,
  Wingsuit, Swing Boost, Magnet Time), single-use boosts (Head Start,
  Extra Life, Rocket Boost), outfits rendered on the monkey
  (Sunglasses, Mohawk, Ninja, Hawaiian), and 3 rotating missions with
  a parchment missions panel.
- Progress persists in `localStorage` (`monkey-swing-v2`).

## Tech

Vanilla Canvas (all UI drawn in canvas) + procedural Web Audio.
`js/assets-*.js` — embedded painterly environment/character art.
`js/art.js` — layered scene rendering. `js/character.js` — rigged monkey.
`js/ui-art.js` — wood/parchment UI kit. `js/engine-core.js` — physics/world core.
`js/game.js` — scenes, shop, missions, input. `js/audio.js` — music + SFX.
DPR capped at 1.75,
landscape-first, portrait playable with a rotate hint.

Run locally with any static server, e.g. `python3 -m http.server`.
