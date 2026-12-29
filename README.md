# Rival Runways

A 3D dogfight game for two, in the browser. Fly a propeller fighter from your island airfield, shoot down your friend, and get home to repair when it goes badly.

**Play: https://tudym.github.io/rival-runways/**

## Modes

- **Practice**: you against a bot (easy, normal or ace)
- **Online**: press Online, send your friend the link. The browsers connect directly to each other, with no accounts
- **Split screen**: two players on one computer. Blue uses the mouse or the left of the keyboard, Red the right

First to five kills wins. Crashing counts for the other side.

## Controls

| | Mouse | Keyboard only, or Blue in split screen | Red in split screen |
|---|---|---|---|
| Steer | Mouse (the plane flies to the circle) | A D turn, S W nose up and down | Arrow keys |
| Throttle | W S or wheel | E Q | . , |
| Fire | Left button or Space | Space | Enter |
| Engine on, off | R | R | P |
| Emergency boost | Shift | Shift | Right Shift |
| Flaps | F | F | O |
| Landing gear | G | G | L |
| Wheel brakes | B | B | K |
| Cockpit view | V | V | ; |
| Look at the enemy | T | T | ' |
| Roll, rudder | A D, Q E | | |
| Zoom, look around | Right button, C | | |

Esc pauses, M mutes. The menu can swap nose up and down. Phones get touch controls.

## Flying it

- **Take off**: start the engine, full throttle, lift the nose at about 150 km/h, then raise gear and flaps.
- **Fight**: put the crosshair on the yellow ring. It allows for both planes' speed and for bullet drop. Short bursts: guns overheat.
- **Energy**: hard turns cost speed. Too slow and the wing stalls, too many G and you black out.
- **Boost** overheats the engine after a while and damages it.
- **On fire?** Cut the engine and dive to blow it out, then restart.
- **Hide**: clouds and mountains break the enemy's sight of you, and the bot's too.
- **Land**: throttle back, gear and flaps down, sink gently onto the runway, brake to a stop. The crew tows you back, repairs, refuels and rearms. With no gear you can belly land, at a price.

## The physics

`src/flight.js` computes lift and drag from angle of attack, airspeed and air density: a lift curve that breaks at the stall, induced drag, ground effect, propeller thrust limited by engine power, and turning moments from elevator, ailerons and rudder that weaken with speed and damage. A pilot layer on top turns "point there" into stick movements.

## Run it locally

There is no build step, but the page needs a web server: `python3 -m http.server`, then open http://localhost:8000.

## Code

- `src/config.js`: speeds, power, damage, ammo, repair rates and bot skill, all in one place
- `src/flight.js` physics and bot, `src/weapons.js` guns, `src/net.js` online play, `src/input.js` controls
- `src/terrain.js`, `src/atmos.js`, `src/clouds.js`, `src/base.js`, `src/model.js`, `src/fx.js`: the world, the plane and the effects
- `src/audio.js`: every sound, synthesised
- `tools/make_assets.py`: generates everything in `assets/`, including the eroded islands
- `lib/`: [three.js](https://threejs.org) r170 and [PeerJS](https://peerjs.com) 1.5.5, both MIT licensed

Online play uses the public PeerJS server to introduce the two browsers. Some strict networks block direct connections.
