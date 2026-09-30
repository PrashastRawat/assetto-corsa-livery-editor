# EDITRace

A free, open-source desktop livery (skin) editor for **Assetto Corsa**.

Version 0.1 can:

- find your Assetto Corsa folder and list the installed cars,
- read a car's `.kn5` 3D model (textures, materials, node tree),
- show it in a 3D view you can orbit, pan and zoom,
- change the body colour live.

Encrypted or protected model files are never opened or worked around: EDITRace shows a clear message instead.

## Running it

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install        # once
npm run dev        # start the app with live reload
npm test           # run the automated tests
npm run build      # build the app into out/
npm start          # build, then run the production version
```

Developer tools:

```bash
npm run scan-kn5 -- "D:\SteamLibrary\steamapps\common\assettocorsa"   # parse every car, report failures
npm run check-explanation                                             # every file documented?
```

## How the code works

Open [`explanation/index.html`](explanation/index.html) in a browser (double-click it). It explains
the architecture, follows a click through the code, and describes **every file** in the project.

Built with Electron, electron-vite, React, Tailwind CSS, three.js and React Three Fiber, in plain JavaScript.
