# Valley flight

A browser jet game: fly a fighter through a flooded mountain valley, dodge enemy jets and lock missiles on them. No build step.

- `index.html` is the whole game (three.js loads from a CDN).
- `terrain.png` is the saved heightmap. To make a new one, edit and run `node tools/make-terrain.js`.
- `terrain-crags.png` and `arena-crags.png` are what the game loads: the same maps with cliffs, ledges and jagged ridges carved in. After changing a heightmap, run `node tools/make-crags.js terrain` or `node tools/make-crags.js arena`.

To run it locally, serve this folder with any web server and open it in a browser.

## Maps

- **Valley**: the flooded valley (`terrain-crags.png`).
- **Arena**: an open field ringed by mountains, 5.6 km on a side, with a 4,000 m ceiling (2,500 m in the valley) (`arena-crags.png`).

Pick one on the start screen, or open `/?map=arena`. Both heightmaps come from `tools/make-terrain.js`; add `arena` to build the second.

## Online play

`api/ws.mjs` passes messages between up to four players in a room. It runs as a Vercel Function and needs `DATABASE_URL`, a Postgres database
set up with `db/schema.sql`, which tracks who is in which room and links the copies of the server.

Landing: runways float on the valley's water about every 6 km, and the arena has one near the middle. Fly down close to one and the wheels drop by themselves; keep the nose down to touch down. Stopping repairs and rearms the jet. Hold Shift to take off again.

Public room: joins an open game with anyone online, up to 4 players each; a new room opens when the others are full. It has no enemy jets.

Missiles: press E, or 1 to 9, to choose heat-seeking, radar (ignores flares), cluster, heavy, anti-black-hole (destroys a black hole, whoever fired it), hypersonic (straight and very fast), steerable (follows your nose), EMP (knocks out weapons nearby for a few seconds) or rear-firing (shoots back at whoever is behind you).

Planes: choose a jet, B-2, Zero, Spitfire, A-10 or SR-71 on the start screen. They all fly the same.

Big weapons: press I to choose orbital strike, meteor, volcano, tornado or tsunami, and O to set it off. Each has its own cut scene and destroys everyone it reaches. Ready again after 15 seconds.

Bombs: press V, or hold it to drop a row, and Z to choose standard, cluster, napalm or bunker buster. Six on board, and one comes back every three seconds.

Turning round in the valley: hold a hard turn and it tightens. Climb above the mountains or open the flaps (Q) to have room.

Black hole: press H. It opens ahead, drags everything in and grows until it has swallowed the whole map, including whoever fired it. Ready again after a minute.

VR: in a browser with WebXR, such as the one on a Quest, "Play in VR" appears on the start and pause screens. The right stick steers, the triggers are guns and afterburner. The picture is simpler there so that it can keep up with the headset.
