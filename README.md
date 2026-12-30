# Rival Runways

A 3D flying game for one or two, in the browser: six fighters, 28 game modes, two island airfields and a lot of sea.

**Play: https://tudym.github.io/rival-runways/**

## Ways to play

- **Alone**: every mode, with bronze, silver and gold medals. Medal points raise your rank and unlock paint jobs
- **Online**: pick a versus mode, press Online, send your friend the link. The browsers connect directly, no accounts. Either of you can switch game or plane from the pause or end screen, without a new link
- **Split screen**: two players on one computer. Blue uses the mouse or the left of the keyboard, Red the right

## Modes

| Learn | |
|---|---|
| Flight school | Fourteen short lessons, from starting the engine to landing |
| Carrier landing | Three approaches, scored on wire, centre line and sink |
| Engine out | Three glides home with an empty tank |

| Versus: bot, split screen or online | |
|---|---|
| Dogfight | From your runway to theirs, first to five |
| Air duel | Head-on in the air, no runways |
| Island capture | Stay inside a ring for 4 seconds to raise your flag. Every island you hold earns points |
| Keep the crown | Wear it to score, get hit and lose it |
| Rocket duel | No guns: lock on, fire, save your flares |
| Tag | Whoever is it wants to give it away |
| One hit | A single bullet decides it, and you have few |
| Gate race | Four courses, with a ghost of your best run when alone |
| Balloon hunt | Forty balloons, combos |

| Missions | |
|---|---|
| Last one flying | Wave after wave |
| The six aces | One by one, in one plane |
| Big battle | Four against four |
| Bomber raid | Stop the heavies before they reach your airfield |
| Convoy strike | Rockets against six ships |
| Supply drop | Parachute crates onto rafts |
| Airfield raid | Dive-bomb the red base |
| The Leviathan | A flying fortress with four engines and many guns |
| Courier hunt | Chase one fast plane through every valley |
| Fire watch | Scoop water from the sea, put out seven fires |
| Spy camera | Photograph six targets |

| Challenges | |
|---|---|
| Stunt show | Rolls, loops, low passes, the bridge |
| Hunted | Homing rockets and six flares |
| Wingman | Hold formation through anything |
| Ring rush | Endless rings, each one buys time |
| Under the radar | Never above 75 metres |

## Planes

| | Good at |
|---|---|
| Kestrel | Everything, a little |
| Javelin | Top speed among the propeller planes |
| Sparrow | Turning |
| Rhino | Taking hits, four cannon |
| Comet | Acceleration, guns in the nose |
| Banshee | A jet: fastest of all, slow to spool up, long runway |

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
| Special: rockets, bombs, flares, camera | X or middle button | X | N |
| Cockpit view | V | V | ; |
| Look at the enemy | T | T | ' |
| Roll, rudder | A D, Q E | | |
| Zoom, look around | Right button, C | | |

Esc pauses, M mutes. The menu can swap nose up and down. Phones get touch controls. Time of day (midday, golden hour, dawn, storm, moonlit night), graphics quality and music are in Settings.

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

- `src/planes.js`: the six aircraft and the paint jobs. `src/config.js`: rules, guns, bot skill
- `src/modes.js`, `src/missions.js`: the game modes, one class each, on the base in `src/mode.js`. A new mode is one class and one line in the list
- `src/main.js`: damage, cameras, the frame loop. `src/menu.js`, `src/hud.js`: the front page and the flight display
- `src/flight.js` physics and bot, `src/weapons.js` guns, rockets, bombs, `src/net.js` online play, `src/input.js` controls
- `src/terrain.js`, `src/atmos.js`, `src/clouds.js`, `src/weather.js`, `src/scenery.js`, `src/base.js`: the world
- `src/model.js`, `src/things.js`, `src/bake.js`, `src/fx.js`, `src/post.js`: aircraft, ships, effects and the final picture
- `src/audio.js`: every sound and the music, synthesised
- `tools/make_assets.py`: generates everything in `assets/` except `assets/photo`, including the eroded islands
- `assets/photo/`: ground scans from [ambientCG](https://ambientcg.com), CC0
- `lib/`: [three.js](https://threejs.org) r170 and [PeerJS](https://peerjs.com) 1.5.5, both MIT licensed

Online play uses the public PeerJS server to introduce the two browsers. Some strict networks block direct connections.
