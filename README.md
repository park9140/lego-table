# BrickForge CAD Studio — Parametric LEGO Table

Client-side parametric CAD configurator and multi-material 3D print kit generator built with [brepjs](https://www.npmjs.com/package/brepjs), [occt-wasm](https://www.npmjs.com/package/occt-wasm), React, and Three.js, targeting **Bambu Lab P3C** (`256×256×260 mm`, 5-tool Swaptek + AMS 3P) and **Snapmaker U1** (`270³ mm`).

**Live App:** https://brickforge-lego-table.silvedragon.workers.dev/

## Features

- **Instant Prebuilt B-Rep Startup + Lazy OCCT:** Default geometry loads immediately from [`src/assets/prebuilt-default-meshes.bfm`](src/assets/prebuilt-default-meshes.bfm) (`1.14 MiB` gzipped) without downloading or booting the `20.4 MiB` `occt-wasm` kernel unless you customize geometric parameters or export CAD files.
- **Parametric LEGO-Pitch Deck:** Triangulated pin-truss stud tiles (`16×16` or `32×32` brick grids, tuned stud clutch, unified `#6 × 1/2"` flat-head wood screw bosses) plus alignment seam jigs and calibration coupons.
- **C-Wrap Dovetail Rails & Corner Caps:** Longitudinal vertical 4-pack rail towers (`0.0 g` slicer supports) with `+6.8 mm` dust-seal ribs, `16 mm` below-plate flanges, and `14 mm` under-board C-channel wraps.
- **Support-Free Upside-Down Detachable Bins:** Conformal `≤ 45°` curved bins with `75%` corner rail support (`25%` overhang / `51 mm` clipped corner), chamfered horizontal dust-sifting slots (`brick-slots`, `long-slits`, `diamonds`, or `none`), and twin compliant TPU (`95A HF` or `85A`) bow-arch positive locks (`printed-in` multi-tool or `slide-in` T-slot).
- **1×2 Reserve Wood Shelf & Live BOM:** Wall-mount or freestanding shelf brackets + dovetail bars, printer-aware refill/bulk pricing tiers, build-plate previewer, and STL / STEP / multi-material 3MF export.

## Local Development

```bash
npm install
npm run dev
```

Rebuild pre-baked default meshes after changing `DEFAULT_CONFIG` geometry:

```bash
npm run prebuild:meshes
npm run build
```
