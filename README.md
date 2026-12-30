# Valley flight

A browser jet game: fly a fighter through a flooded mountain valley, dodge enemy jets and lock missiles on them. No build step.

- `index.html` is the whole game (three.js loads from a CDN).
- `terrain.png` is the saved heightmap. To make a new one, edit and run `node tools/make-terrain.js`.

To run it locally, serve this folder with any web server and open it in a browser.
