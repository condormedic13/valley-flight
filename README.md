# Valley flight

A browser jet game: fly a fighter through a flooded mountain valley, dodge enemy jets and lock missiles on them. No build step.

- `index.html` is the whole game (three.js loads from a CDN).
- `terrain.png` is the saved heightmap. To make a new one, edit and run `node tools/make-terrain.js`.

To run it locally, serve this folder with any web server and open it in a browser.

## Online play

`api/ws.mjs` passes messages between up to four players in a room. It runs as a Vercel Function and needs `DATABASE_URL`, a Postgres database
set up with `db/schema.sql`, which tracks who is in which room and links the copies of the server.
