# Rival Runways

A 3D dogfight game for two, in the browser. Take off from your island airfield, shoot down your friend, and fly home to repair when it goes badly.

**Play: https://tudym.github.io/rival-runways/**

## Modes

- **Split screen**: two players on one keyboard
- **Online**: press Online, send your friend the link. The browsers connect directly to each other, with no accounts
- **Practice**: one player against a bot

First to five kills wins. Crashing counts for the other side.

## Controls

| | Blue | Red |
|---|---|---|
| Turn | A / D | ← / → |
| Nose up / down | S / W | ↓ / ↑ |
| Throttle up / down | E / Q | . / , |
| Fire | Space | Enter |

Online and in practice, either set works. Esc opens the menu, M mutes. Phones get touch controls.

## How it plays

- **Take off**: full throttle, then pull the nose up at about 180 km/h.
- **Shoot**: put the crosshair on the yellow ring, which shows where the enemy will be.
- **Land**: line up with your runway, cut the throttle, and stop. The crew tows you to the start line, repairs the plane and reloads the guns.
- **Base guns** shoot at anyone who comes too close to the enemy airfield.

## Run it locally

There is no build step. Open `index.html`, or serve the folder with `python3 -m http.server`.

## Code

- `game.js`: everything. The `TUNE` block at the top holds speeds, damage, ammo, repair rates and so on
- `style.css`, `index.html`: menu and overlays
- `lib/`: [three.js](https://threejs.org) r128 and [PeerJS](https://peerjs.com) 1.5.5, both MIT licensed

Online play uses the public PeerJS server to introduce the two browsers. Some strict networks block direct connections.
