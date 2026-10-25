# EDITRace

A free, open-source desktop livery (skin) editor for **Assetto Corsa**.

Version 0.3 can:

- find your Assetto Corsa folder and list the installed cars, including cars moved to another drive with a
  junction (`mklink /J`); cars on a drive that isn't connected are counted, not lost,
- read a car's `.kn5` 3D model (textures, materials, node tree) and show it in a 3D view you can orbit, pan and zoom,
- show any of the car's existing skins (with a loading state while switching),
- change the body colour live (solid, or tinting the livery) and the **finish**: gloss, satin or matte,
- add **stickers** from the **sticker library** (recolourable shapes, text and numbers in racing fonts,
  271 country flags, and your own "My stickers" folder) or from any picture (PNG, JPEG, WebP, GIF, BMP, SVG):
  click to place, drag to move, Shift + wheel to resize, Alt + wheel to rotate, recolour, optionally
  **mirrored** to the other side of the car; stickers **wrap like vinyl** around curves,
- undo and redo everything (Ctrl+Z / Ctrl+Y),
- **photo mode**: camera angles, backgrounds and 4K photos of your livery,
- **save** with one click: your livery becomes a skin the game lists in its skin picker, and stays editable
  in EDITRace (stickers stay stickers), with a `preview.jpg` photo for the game's skin list.

Encrypted or protected model files are never opened or worked around: EDITRace shows a clear message instead.
Skins that EDITRace didn't make are never changed; editing one saves a new skin next to it.

## Installing

Run `EDITRace-Setup-0.3.0.exe` (made with `npm run dist`, see below) and follow the installer.
Windows may warn about an unknown publisher, because the installer isn't code-signed.

## Running from source

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install        # once
npm run dev        # start the app with live reload
npm test           # run the automated tests
npm run build      # build the app into out/
npm start          # build, then run the production version
npm run dist       # build the Windows installer into dist/
```

Developer tools:

```bash
npm run scan-kn5 -- "D:\SteamLibrary\steamapps\common\assettocorsa"   # parse every car, report failures
npm run check-explanation                                             # every file documented?
```

## How the code works

Open [`explanation/index.html`](explanation/index.html) in a browser (double-click it). It explains
the architecture, follows a click, a sticker and a save through the code, and describes **every file** in the project.
To learn the code from scratch, open [`explanation/learn.html`](explanation/learn.html): every file in the order to learn it,
with a prompt for Claude per step.

Built with Electron, electron-vite, React, Tailwind CSS, three.js and React Three Fiber, in plain JavaScript.
The flags and fonts in the sticker library are free assets; their licences are in
[`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).
