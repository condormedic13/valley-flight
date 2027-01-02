# Valley flight

A browser jet game: fly a fighter through a flooded mountain valley, dodge enemy jets and lock missiles on them. No build step.

- `index.html` is the whole game (three.js loads from a CDN).
- `terrain.png` is the saved heightmap. To make a new one, edit and run `node tools/make-terrain.js`.
- `terrain-crags.png` and `arena-crags.png` are what the game loads: the same maps with cliffs, ledges and jagged ridges carved in. After changing a heightmap, run `node tools/make-crags.js terrain` or `node tools/make-crags.js arena`.

To run it locally, serve this folder with any web server and open it in a browser.

## Maps

- **Valley**: a flooded valley walled by mountains, with no end lengthways (`terrain-crags.png`).
- **Arena**: an open field ringed by mountains, 5.6 km across, with a 4,000 m ceiling (2,500 m in the valley) (`arena-crags.png`).

The land you can see beyond the edge is scenery: the map is mirrored tile after tile, bent and made higher or lower from place to place (`place5`), and only the land around the jet is built.

Pick one on the start screen, or open `/?map=arena`. Both heightmaps come from `tools/make-terrain.js`; add `arena` to build the second.

## Online play

`api/ws.mjs` passes messages between up to four players in a room. It runs as a Vercel Function and needs `DATABASE_URL`, a Postgres database
set up with `db/schema.sql`, which tracks who is in which room and links the copies of the server.

`api/friends.mjs` is the friends list. Players swap 8-letter friend codes; there are no accounts. The database keeps each player's code, the
name they picked, when they were last online, and a hash of a secret that stays in their browser. Only people who both agreed see each other.

Landing: runways float on the valley's water about every 6 km, and the arena has one near the middle. Fly low over one and hold Q to open the flaps: only then do the wheels drop and the jet lands. Pull up or boost to call it off. Stopping repairs and rearms the jet. Hold Shift to take off again.

Public room: joins an open game with anyone online, up to 4 players each; a new room opens when the others are full. It has no enemy jets. While you are there alone, two practice jets roam the map on routes of their own: they keep their distance and dodge with rolls and fake outs but never shoot, and they vanish as soon as someone joins.

Enemy tracker: a box and a distance follow every enemy in view, and an arrow points to those out of view.

Missile warning: a message and beeps tell you when a missile is after you (in VR also big letters with flashing red lights). X drops flares, which fool 80% of missiles of every type except radar. N sends the missile back at whoever fired it (uses one missile). K is an evasive roll: 60% of the missiles after you lose you, and it is ready again after 4 seconds. P is a fake out: you dip one way, then snap the other. It shakes off missiles like the roll does, and each enemy on your tail has a 70% chance of shooting past you. The two share the 4 seconds. Esc pauses. Within 50 m of the ground, 30% of missiles go for the terrain instead. In VR the warning shows the buttons: A for flares, B to send it back, left trigger and grip together to roll, left grip and X to fake out.

Twelve missiles are just for fun and hurt nobody: whoopee cushion, googly eyes, party hat, clown, rainbow, toilet paper, kiss, snowball, flying cow, balloons, beach ball and bang flag. They give no missile warning.

The first flight starts with a short flying lesson; it can be repeated from the pause menu. The banners are also read out with the device's own voices, and Sound off silences them.

Quick lock: press Tab (Quick lock on phones, left grip and B in VR) to lock on to the nearest jet at any distance and in any direction. Press again for the next one.

Missiles: press E for the next type, U for the one before, or 1 to 9 for the first nine. T picks the Hunter. In the missile list (L) you can give any missile its own key: 0 to 9, the number pad, T, or a punctuation key; the browser remembers them. Choose heat-seeking, radar (ignores flares), cluster, heavy, anti-black-hole (destroys a black hole, whoever fired it), hypersonic (straight and very fast), steerable (follows your nose), EMP (knocks out weapons nearby for a few seconds), rear-firing (shoots back at whoever is behind you), napalm (burning ground), mountain-buster (a huge hole in the rock), boomerang (flies back to you and can be used again), airburst (hits every jet nearby), ghost (flies through mountains), firework, antimatter (opens a ball that swallows every jet near it), a spy missile (no warning) and about 150 more, among them animals, gadgets, magic and storms, sports and toys, and harmless ones. **L** opens the list of all of them, with a search box; on phones, tap **Missile type**.

Planes: choose a jet, B-2, Zero, Spitfire, A-10 or SR-71 on the start screen. The Zero turns much tighter, the SR-71 is much faster, the Spitfire is slower, and the B-2 is hard to lock on to (`TRAITS`); the others fly the same.

Change keys (start screen and pause menu) moves any action to another key; the browser remembers it. Key presses are translated to the usual ones in `logical`, and hints on the screen follow.

Holding up or down while turning makes the turn nearly twice as sharp.

My music: the player can pick a song file, which plays during flight. It is kept in that browser only (IndexedDB), is never uploaded, and is left out of recordings.

Damage: 119 of the 172 missiles and all four bombs kill in one hit. The others (`SOFT1` in index.html) never take a healthy jet down by themselves (`wound`, `struck`); the nuke and the big weapons always do. An explosion has a 30% chance of tearing off a wing, which landing repairs.

Big weapons: press J to choose orbital strike, meteor, volcano, tornado, tsunami, rods from space, antimatter bomb, rocket barrage, sun laser or freeze bomb, and O to set it off. Each has its own cut scene and destroys everyone it reaches. Ready again after 15 seconds.

Bombs: press V, or hold it to drop a row, and Z to choose standard, cluster, napalm or bunker buster. Six on board, and one comes back every three seconds.

Turning round in the valley: hold a hard turn and it tightens. Climb above the mountains or open the flaps (Q) to have room.

Black hole: press H. It opens ahead, drags everything in and grows until it has swallowed the whole map, including whoever fired it. Ready again after a minute.

VR: in a browser with WebXR, such as the one on a Quest, "Play in VR" appears on the start and pause screens. The right stick steers, the triggers are guns and afterburner. The picture is simpler there so that it can keep up with the headset.
