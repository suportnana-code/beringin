# BERINGIN — WebXR (Three.js + Vite)

Explore a 45 m banyan tree at dusk and find 9 hidden firefly lights. One build: Windows browser (keyboard + mouse) and Meta Quest browser (Enter VR).

## Run
```
npm install
npm run dev          # http://localhost:5173 (desktop)
npm run dev:vr       # HTTPS on your LAN for Quest
npm run build        # production build in dist/
npm run assets       # re-optimise beringin.glb -> public/models (only if the source model changes)
```

## Test VR locally (Quest)
1. PC and Quest on the same Wi-Fi. Run `npm run dev:vr`; note the `Network: https://192.168.x.x:5173` URL.
2. In the Quest Browser open that URL, accept the self-signed certificate warning (Advanced → Proceed).
3. Press **Enter VR**.
Alternative without certificates: connect via USB, `adb reverse tcp:5173 tcp:5173`, run `npm run dev`, open `http://localhost:5173` on the Quest (localhost counts as secure).

## Deploy (Vercel)
Push the folder to a Git repo and import it in Vercel (settings come from `vercel.json`), or run `npx vercel --prod`. Vercel serves HTTPS, which WebXR needs.

## Controls
- Desktop: WASD, mouse look (click to lock), Space jump, Shift run, walk into bark/roots to climb, Esc menu, **V** hides all UI (recording mode).
- VR: left stick smooth move (click to run), right stick snap turn 30°, **A** jump, grip near bark to grab and pull yourself up (climbing), teleport mode (Settings): point right controller + hold trigger, release to jump there. Comfort vignette toggle in Settings. The light counter appears on your left wrist.

## Assets
Only `beringin.glb` (Meshy). `npm run assets` makes:
- `public/models/beringin.glb`: render mesh, 895k → 161k triangles, meshopt, WebP textures at 2K (41 MB → 3.3 MB)
- `public/models/beringin_col.glb`: positions-only collision mesh, 71k triangles, for three-mesh-bvh
Sky, grass, mist, fireflies, light orbs and all audio are made in code. Drop `music.mp3` / `ambience.mp3` into `public/` to replace the generated music or ambience.

Text lives in `src/lang.json` (EN / ID). Settings and progress are saved in localStorage.
