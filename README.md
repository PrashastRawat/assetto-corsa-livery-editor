# EDITRace

A free, open-source desktop livery (skin) editor for **Assetto Corsa**. Pick a car, try on a look, recolour
every part, put stickers and numbers on the 3D model, and save a skin the game lists in its skin picker.
No Photoshop and no templates needed.

![EDITRace with the Ferrari 488 GT3 wearing the Rally look](docs/screenshots/designs.jpg)

<!-- In-game screenshots: put them in docs/screenshots/ and add them here, for example
## In the game
![A skin made with EDITRace on track](docs/screenshots/ingame-1.jpg)
-->

## What it can do

### Designs and looks

Six complete looks (Classic racer, Midnight, Rally, Retro, Neon street, Pastel) and 14 designs: stripes,
door numbers, a bonnet roundel, flames, a chequered flag and made-up sponsor packs. Hover over a card to
try it on the car, and click to keep it. *Surprise me* paints a random livery, and *New colours, same design*
recolours the one you have. You can save your own combinations under *My looks*.

### Paint every part

Body, rims, brake calipers, carbon, window tint and smoked lights each get their own colour. The body can be
painted solid or tinted over the existing livery, with a gloss, satin or matte finish. *Pick from car* takes
a colour straight off the 3D model, and the colours already on your car are always one click away.

![The Paint panel: parts, colours and finish](docs/screenshots/paint.jpg)

### Stickers that wrap like vinyl

The sticker library has recolourable shapes, text and numbers in racing fonts, 271 country flags, made-up
sponsors, and a *My stickers* folder for your own pictures (PNG, JPEG, WebP, GIF, BMP, SVG). Click the car to
place a sticker, drag to move it, and pull its dots to resize or turn it. Stickers bend around curves, can be
mirrored to the other side, and can be hidden, locked and renamed.

*Cut on car* trims a sticker right where it sits: draw a line around the piece you want and the rest is gone, or
cut a hole. The piece doesn't move. *Fill panel* sizes a picture to cover a whole door, bonnet or roof.

![The sticker library](docs/screenshots/sticker-library.jpg)

### Show the car

*Show car* fills the screen with your car, turning slowly in a raw garage, a neon garage, evening sun, a street in
Tokyo at night, a Formula 1 garage or a plain room in five colours. From there you can save 4K photos and a livery
card to share.

![Show car: the Ferrari on a wet street in Tokyo at night](docs/screenshots/show-car.jpg)

### And also

- Undo and redo everything (Ctrl+Z / Ctrl+Y), or jump back to any step in the History list.
- A Before view to compare against the original skin.
- A short guided tour the first time you open the app.
- It finds your Assetto Corsa folder and lists every car, including cars moved to another drive with a
  junction (`mklink /J`).

![The car list](docs/screenshots/car-list.jpg)

## Saving

One click on *Save as new skin* turns your livery into a skin the game shows in its skin picker, with a
`preview.jpg` for the game's skin list. The skin stays editable in EDITRace: stickers stay stickers.

EDITRace respects the people who make skins and cars. It never changes a skin it didn't make (editing one
saves a new skin next to it), and it never opens or works around encrypted or protected model files. It shows
a clear message instead.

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
the architecture, follows a click, a sticker and a save through the code, and describes every file in the project.
To learn the code from scratch, open [`explanation/learn.html`](explanation/learn.html): every file in the order
to learn it, with a prompt for Claude per step.

Built with Electron, electron-vite, React, Tailwind CSS, three.js and React Three Fiber, in plain JavaScript.
The flags, the fonts and the scanned materials in the garages are free assets; their licences are in
[`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md). Screenshots show the Ferrari 488 GT3 that comes with
Assetto Corsa, painted in EDITRace.
