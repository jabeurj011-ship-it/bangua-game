# BANGUA — Mobile Hybrid Air Operations

Bangua is a browser-based, fictional aviation game designed mobile-first for Android. It combines touch/gyro flight controls, a lightweight flight-combat simulation, and optional cinematic 3D scenes.

## Current mobile-hybrid foundation

- **Campaign mode:** start fictional missions without GPS or camera permission.
- **Mission manager:** campaign data and mission progression are separate from the live-location features.
- **Cinematic director:** timed briefing cues with a skip control.
- **Local progress:** completed missions and best scores are stored on the device only.
- **Adaptive graphics:** conservative pixel-ratio and rendering defaults for phones.
- **Offline shell:** the service worker caches the app shell and the new campaign modules.

## Main files

- `index.html` — Arabic RTL game interface and campaign launch screen.
- `main.js` — current game loop and integration of the campaign modules.
- `mission-manager.js` — fictional campaign and mission state.
- `cinematic-director.js` — skippable mission briefing sequences.
- `progress-store.js` — local-only campaign progress.
- `mobile-performance.js` — device-aware graphics profile.
- `sensors.js` — optional device orientation and touch aiming.
- `cinematic-scene.js` — Three.js sky, terrain, clouds, and fictional aircraft.
- `geo-nav.js` — optional GPS/map mode; not required by campaign mode.
- `audio.js` — generated game sound effects.
- `service-worker.js` — offline app-shell cache.

## Run on Android

1. Deploy the repository to GitHub Pages, Netlify, or another HTTPS host.
2. Open the site in Chrome on Android.
3. Select **الحملة السينمائية — دون GPS** to start the fictional campaign without location or camera permissions.
4. Choose **الطلعة التدريبية** and begin. The briefing can be skipped.
5. Move a finger on the play area to aim; adjust speed and altitude with the on-screen controls.

GPS and camera modes remain optional legacy modes. The fictional campaign does not require either permission.

## Development roadmap

See [the Arabic mobile-hybrid roadmap](docs/ROADMAP_MOBILE_HYBRID_AR.md). The current branch is an incremental foundation; validate the first training sortie on real Android devices before merging it into the default branch.
