# OLED LOCAL

OLED LOCAL is a local-first pixel editor and animation studio for monochrome OLED displays. The web app and Electron desktop app share the same React interface and `.oledlocal` project format.

## Run locally

Install Node.js 20.19+ or 22.12+, then from this folder:

```powershell
npm install
npm run dev
```

The browser app stores projects in IndexedDB and registers a service worker for offline use after its first load. No account or application server is used.

## Windows desktop build

```powershell
npm run electron:dev
npm run desktop:build
```

The desktop build writes an NSIS installer and portable executable to `release/`. Desktop autosaves and the local project library live in Electron's per-user application data folder. The packaged app loads its bundled files and does not need a network connection. Install a newer `OLED-LOCAL-Setup-<version>.exe` over the existing installation to update; project data remains in the per-user data folder.

## Projects and editor

- `.oledlocal` files are JSON project bundles containing display settings, monochrome frame pixels, per-frame duration, animation settings, and imported image data.
- The browser autosaves to IndexedDB; Electron autosaves to local application data. Use **Export** for a portable project backup and **Open** to restore one.
- Drawing is performed on a native-resolution, one-bit canvas. Supported tools include pencil, eraser, line, rectangle, circle, flood fill, text, selection, move, and eyedropper.
- PNG, JPEG, BMP, and GIF imports are converted to monochrome. GIF frames are imported as an editable animation.
- The code generator produces Arduino sketches for Adafruit GFX/SSD1306, Adafruit SH110X, or U8g2, with frame bitmaps and per-frame playback timing.

## Offline and installation

Serve the production `dist/` folder from HTTPS (or localhost) to enable PWA installation in Chrome and Edge. The service worker caches the app shell and production assets. Electron packages its own local copy of the interface.

## Publish the website with HTTPS

The `Deploy GitHub Pages` workflow publishes the site on every push to `main`. Enable **Settings → Pages → Build and deployment → Source → GitHub Actions** once in the repository settings. After the first successful deployment, visit:

`https://seangsovantha.github.io/local-loed/`

The Pages build uses the repository subpath for assets, PWA installation, and Windows download links. Installer files are tracked with Git LFS and included in the published site.

## Supported display profiles

Built-in resolution presets are 128×64, 128×32, 96×16, and 64×48; custom dimensions from 8 to 512 pixels are also supported. The generated U8g2 constructor uses the selected driver and the closest matching built-in controller geometry. For custom panels, verify the controller constructor and wiring against the panel's datasheet before uploading.
