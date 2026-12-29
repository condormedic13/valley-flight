# Valley flight

A browser flight sim: a fighter jet in a winding river valley walled by mountains. No build step.

- `index.html` is the whole game (three.js loads from a CDN).
- `terrain.png` is the saved heightmap. To make a new one, edit and run `node tools/make-terrain.js`.

To run it locally, serve this folder with any web server and open it in a browser.
