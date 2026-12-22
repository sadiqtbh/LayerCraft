# Building LayerCraft

Developer: Yeasin Arafat Sadiq — https://www.sadiqtbh.dev
Official website: https://www.layercraft.pics

LayerCraft is a fast, 100% offline layered photo editor for Windows.
No account, no cloud calls, no generative AI or ML models — every tool
(background removal, retouching, lens flares) is deterministic image
processing that runs locally.

## Run from source

```powershell
npm install
npm start
```

## Tests

```powershell
npm test
```

The core engine (`src/core/core.js`) is dependency-free and covered by
Node's built-in test runner: color/tone adjustments, blend modes,
compositing, edge-aware background removal, shape masks, retouch
operations, lens flares, curved-text layout, import bounds, and project
serialization.

## Windows packages

```powershell
npm run dist:win
```

Builds the NSIS setup installer and MSI package with electron-builder.
Release downloads (setup EXE, MSI, portable EXE, MSIX) are on the
[Releases page](https://github.com/sadiqtbh/LayerCraft/releases).

## Layout

- `main.js` / `preload.js` — Electron shell (offline, save-dialog exports)
- `src/index.html`, `src/styles.css`, `src/app.js` — editor UI
- `src/core/core.js` — testable image engine
- `tests/` — core test suite
