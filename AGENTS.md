<!-- From: /root/cave_crystals/AGENTS.md -->
# Crystal Cave Spore Hunter — Agent Guide

## Project Overview

Crystal Cave Spore Hunter is a browser-based procedural arcade shooter. The player shoots colored spores at matching crystals growing from the top and bottom of the screen. Matching colors shrinks crystals; mismatches make them grow. If top and bottom crystals touch, the game ends.

The project emphasizes "game juice" — extensive screen shake, chromatic aberration, time dilation, particle effects, lighting, floating text, combo systems, and synthesized audio feedback.

## Technology Stack

- **Frontend**: Vanilla ES6 modules, HTML5 Canvas 2D, CSS3
- **Build Tool**: Vite 7, on Node `^20.19.0 || >=22.12.0` (bundles JS/CSS, copies assets, handles WASM imports)
- **WebAssembly**: AssemblyScript v0.28.9 compiled to `.wasm`
- **Audio**: Web Audio API (all sound effects synthesized in real time; no audio files)
- **Background**: Static PNG image (`src/assets/background.png`) inserted as a DOM `<img>` behind the canvas
- **Verification**: Playwright (Python) scripts for visual/integration testing
- **Deployment**: Python bundle upload script (`deploy.py` → Contabo deploy API; `DEPLOY_TOKEN` from env or gitignored local config)

## Directory Structure

```
.
├── package.json          # npm scripts and dependencies
├── asconfig.json         # AssemblyScript compiler configuration
├── vite.config.js        # Vite build configuration
├── index.html            # Single-page app HTML entry
├── deploy.py             # Production deploy script (env-based token auth)
├── plan.md               # Game enhancement plan (feature backlog)
├── src/
│   ├── main.js           # App entry point: imports Game class
│   ├── data/             # Authored content: campaign.json, crystals.json, powerups.json, bosses.json, challenges.json (see docs/CONTENT.md)
│   ├── style.css         # UI styles, HUD, responsive layout
│   ├── assets/
│   │   └── background.png
│   ├── modules/
│   │   ├── Game.js           # State, input, session start; delegates the rest to systems/
│   │   ├── Renderer.js       # Canvas 2D rendering, lighting, post-processing (~1233 lines)
│   │   ├── Entities.js       # Barrel for entities/ (import entities from here)
│   │   ├── entities/         # One class per file: Crystal, Spore, Particle, TrailParticle, ParticlePool,
│   │   │                       Shockwave, EnergyRing, FloatingText, Launcher, SoulParticle, DustParticle
│   │   ├── systems/          # registerSystems + GameLoop, SpawnSystem, LevelSystem, ScoringSystem,
│   │   │                       PowerUpSystem, EncounterSystem, ComboSystem, CollisionSystem, JuiceSystem, …
│   │   ├── renderers/        # Composed renderers; all take a RenderContext and a RenderState
│   │   ├── GameplayRng.js    # Tier-1 seeded RNG: anything that affects score, spawns or win/loss
│   │   ├── JuiceRng.js       # Tier-2 juiceRandom(): visual/audio fluff only
│   │   ├── Audio.js          # SoundManager (Web Audio API)
│   │   ├── WasmManager.js    # WASM loader with JS fallbacks for every export
│   │   ├── Background.js     # DOM image background
│   │   ├── Constants.js      # Color palette and game constants
│   │   ├── HazardController.js # Data-driven lane hazards (overgrowth, tremor, color_shift)
│   │   ├── CrystalKinds.js     # Special crystal rules (prism, armored, splitter, void), pure
│   │   ├── EndlessEscalation.js # Seeded per-wave Endless schedule, pure
│   │   ├── editor/             # Dev-only level editor (`?editor`), lazy-loaded
│   │   ├── ChallengeDefinitions.js # Daily challenge: UTC date key, seed hash, challenge pick (pure)
│   │   ├── DailyChallengeUi.js # Daily panel, countdown, game-over best + replay export
│   │   └── content/          # ContentRegistry (load + validate + freeze) and validateContent
│   └── assembly/
│       ├── index.ts          # WASM module entry / re-exports
│       ├── collision.ts      # Collision detection with bit flags
│       ├── math.ts           # Growth math, RNG, utilities
│       └── particles.ts      # Particle velocity calculations
├── verification/
│   └── *.py              # Playwright screenshot/behavior tests
└── dist/                 # Production build output (generated)
```

## Build Commands

Install dependencies first:

```bash
npm install
```

Development (compiles release WASM once, then starts Vite — no AssemblyScript watch):

```bash
npm run dev
```

WASM development (rebuilds `build/release.wasm` on every edit under `src/assembly/`, then full-reloads the browser):

```bash
npm run dev:watch
```

`ASC_WATCH=1` enables a Vite dev-server plugin (`scripts/assemblyscript-watch-plugin.js`) because the ASC CLI has no `--watch` flag. The app loads `build/release.js` bindings in dev, so only the **release** target is rebuilt.

Production build (compiles release WASM only, then Vite bundles to `dist/`):

```bash
npm run build
```

Type-check JavaScript sources (`checkJs`). This runs two passes: `tsc --noEmit` against `tsconfig.json` (the floor for every file), then `scripts/typecheck-strict.mjs` against `tsconfig.strict.json` (full `strict`, for every file):

```bash
npm run typecheck
```

There are no `@ts-nocheck` opt-outs under `src/`; don't add one. Every file under `src/` is strict-clean (`noImplicitAny`, `strictNullChecks`, …), so any new strict error fails the check. `tsconfig.strict.json` still has a `legacyStrictErrors` table of per-file ceilings from the burn-down; it is empty now, so don't add entries. To see a file's strict errors: `npx tsc -p tsconfig.strict.json --pretty false | grep <file>`.

Preview production build locally:

```bash
npm run preview
```

Build both WASM targets (debug and release). Not used by `dev` or `build`:

```bash
npm run asbuild
```

Debug WASM (assertions and source maps) is compiled by the unit/parity gate:

```bash
npm run test:unit
```

On-demand parity check against the shipping `release.wasm` artifact (not part of `verify:ci`):

```bash
npm run test:wasm
```

Lint JavaScript (ESLint flat config; regression fixtures in `test/lint/`):

```bash
npm run lint
npm run test:lint
```

See `docs/WASM.md` for what belongs in WASM vs JavaScript.

## Build Configuration Details

- `asconfig.json` defines two AssemblyScript targets:
  - **debug** → `build/debug.wasm` + `build/debug.wat` (source maps enabled)
  - **release** → `build/release.wasm` + `build/release.wat` (optimizeLevel 3, shrinkLevel 1, `noAssert`, no source map)
  - Both use `runtime: "stub"` (no GC; allocate only at module top level) and explicitly enable `simd`, `bulk-memory` and `nontrapping-f2i`
- `vite.config.js` sets:
  - `base: './'` for relative paths
  - `assetsInlineLimit: 0` so WASM files are **not** inlined
  - `server.fs.allow` limited to `index.html`, `src/`, `build/` (ASC output) and `node_modules/`; add to it if the dev server must read a new top-level path
  - `ASC_WATCH=1` (`npm run dev:watch`) enables `assemblyscriptWatchPlugin` for automatic release WASM rebuilds
- `package.json` sets `"type": "module"` so Node loads `vite.config.js` and `eslint.config.js` as native ESM (avoids Vite's deprecated CJS Node API warning).
- The `.gitignore` excludes `node_modules/`, `dist/`, `build/`, `.DS_Store`, `*.wasm`, and `*.wat`.

## Code Style & Conventions

- **ES6 modules**: All JS files use `import`/`export`. Import paths include the `.js` extension (e.g., `import { Game } from './modules/Game.js'`).
- **Classes**: Game entities are ES6 classes (e.g., `Crystal`, `Spore`, `Particle`, `Launcher`).
- **Game state**: The `Game` class holds a single `this.state` object with arrays for `crystals`, `spores`, `particles`, `shockwaves`, `floatingTexts`, `soulParticles`, `dustParticles`, etc.
- **Game loop**: Uses `requestAnimationFrame` with delta-time via `timeScale` for slow-motion effects.
- **Juice comments**: Visual/audio polish code is often marked with `// JUICE:` comments (e.g., `// JUICE: Recoil Screen Kick`).
- **Object pooling**: High-frequency particles use `ParticlePool` (defined in `entities/ParticlePool.js`) to reduce GC pressure. The game maintains a `particlePool` (for `Particle`) and a `trailPool` (for `TrailParticle`).
- **WASM integration**: `wasmBridge.js` lazy-loads ASC-generated `build/release.js` bindings; `WasmManager.js` wraps every export with a JavaScript fallback. If WASM fails to load or a call throws, the game continues using the JS implementation.
- **Audio**: `SoundManager` is a plain object (not a class) with methods like `shoot()`, `match()`, `mismatch()`. It lazily initializes an `AudioContext` on first user interaction.
- **Randomness**: Never call `Math.random` directly in `src/`. Gameplay draws use `GameplayRng.js`; visual/audio fluff uses `juiceRandom()` from `JuiceRng.js`. Both files are the only ones that touch `Math.random`. See `docs/DETERMINISM.md`.
- **Colors**: Defined in `Constants.js` as an array of 5 colors with `name`, `hex`, and `glow` properties.
- **Types**: Shared JSDoc contracts live in `src/modules/types.js`; pull them in with `/** @import { GameSettings } from './types.js' */` rather than redefining a shape. Persisted data has a validated type and a raw one: `GameSettings`/`SaveData`/`GameStats` are what the game uses, and `RawGameSettings`/`RawSaveData` are what `normalizeSettings`/`normalizeSave` accept from localStorage, old saves or DOM controls. Renderers are typed against two views: `RenderContext` (the `RendererHost` as it is guaranteed to be during a frame, so `ctx` and the sub-renderers are non-null; get one from `RendererHost#asRenderContext`) and `RenderState` (the slice of `GameState` a renderer may read, so add a field there before reading it). Other contracts: `InputPollResult` (what `InputManager#poll` and `ReplayPlayer#poll` return), `TutorialStep`, and the audio set (`AudioSettingsData`, `AudioSessionState`, `AudioBuses`, `AudioChannel`). `src/global.d.ts` is type-checked, so a bad type reference there fails the build instead of quietly becoming `any`.

## WASM Development Notes

- The AssemblyScript source lives in `src/assembly/`.
- The entry file `index.ts` re-exports functions from the other modules.
- **Important**: Do not export classes from AssemblyScript — only variables, functions, and enums become WASM exports. The compiler warns about exported classes (`AS235`).
- The release build is the one bundled by Vite (`build/release.wasm` + `build/release.js` glue).
- `WasmManager` imports bindings through `wasmBridge.js` — no manual `fetch()` / `WebAssembly.instantiate()` in application code.
- `env` imports provided to WASM:
  - `abort` → logs to console.error
  - `seed` → `Math.random()`
- The WASM module includes a custom LCG random number generator (`fastRandom`) seeded from JS.
- **JS fallback behavior**: `WasmManager` provides JS fallbacks for every export. For trivial math (e.g., `calculateCrystalGrowth`, `calculateGrowthMultiplier`, `checkCrystalGameOver`), the manager intentionally always uses JS to avoid WASM call overhead. Functions that may actually invoke WASM when ready include collision detection (`checkCollisions`), particle velocity helpers (`getShatterVx`, `getDirectionalVx`, etc.), bounce physics (`getBounceVy`), smoke drift (`getSmokeVx`), and homing steering (`calculateHomingVx`/`Vy`).
- **Contract tests**: `npm run test:unit` compiles debug WASM and validates ABI + JS/WASM parity (part of `npm run verify:ci`). `npm run test:wasm` runs the same suite against `release.wasm` on demand. See `docs/WASM.md`.

## Testing / Verification

### Continuous integration

Two GitHub Actions workflows run on every push to `main` and on pull requests (no secrets required):

| Workflow | What it gates |
|----------|---------------|
| [`.github/workflows/lint.yml`](.github/workflows/lint.yml) | `npm run test:ci` — ESLint, TypeScript (`tsc --noEmit`), lint regression fixtures (`test:lint`), debug WASM unit tests (`test:unit`), content validation (`test:content`), power-ups (`test:powerups`), audio (`test:audio`), game (`test:game`, includes replay), save (`test:save`), and `test/scripts/ci-gate.test.mjs` (script/workflow agreement) |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | Release production build (`npm run build`) + Playwright smoke (`verify:smoke`) + PWA offline (`verify:pwa`) + golden replays (`verify:replay`) + post-FX/context assertions (`verify:postfx`) + visual regression (`verify:visual`) — all blocking |

The blocking jobs are one local command: `npm run verify:ci` (`test:ci`, then `build`, `verify:smoke`, `verify:pwa`, `verify:replay`, `verify:postfx`, and `verify:visual`). `test:replay` is not a separate step because `test:game` already runs `test/game/*.test.mjs`. `test:wasm` stays on demand so the merge gate's assertion/source-map build is the debug target only.

The smoke job downloads the `dist/` artifact from the build job — it does not run `npm ci`. CI uses `verify_juice.py` (wired as `npm run verify:smoke`) because it asserts audio, save, keyboard, gameplay, and zero page errors.

The **postfx-context** job (`ci.yml`, blocking) runs scripts that assert rather than pixel-diff, so they don't inherit the flakiness described below:
- `verify_canvas_context.py` (`npm run verify:canvas-context`) — asserts explicit Canvas2D context attributes (`alpha`, `willReadFrequently`, `desynchronized`) on the main/bloom/grain buffers and sanity-checks a sampled `smoothedFrameMs`. No screenshot, no GPU required.
- `verify_webgl_postfx.py` (`npm run verify:webgl-postfx`) — forces `__FORCE_CANVAS_POSTFX__` and asserts `renderer.postFxBackend === 'canvas2d'`, then forces `__FORCE_WEBGL_POSTFX__` and asserts `postFxBackend === 'webgl2'` plus captures a screenshot. `CHROMIUM_ARGS` includes `--disable-gpu`, but Chromium's bundled SwiftShader software rasterizer still serves a real (if slow) WebGL2 context in that mode, so this branch genuinely executes in CI rather than always skipping — the `[skip]` path only triggers on a browser/environment with no WebGL2 at all. This script is intentionally **not** in `visual_manifest.py`. Stepping software-rendered WebGL2 frame by frame costs about 800 ms per frame headless, so the fixed-step visual gate renders the Canvas2D post-FX path, and the WebGL2 backend is gated on backend correctness instead.
- `verify_backend_recovery.py` (`npm run verify:backend-recovery`) — asserts WebGL2 actually binds to `#gameCanvas` at high quality (not just the capability probe), forces a real context loss/restore cycle via `WEBGL_lose_context` and asserts the frame is blocked (no silent fallback), that opting in gives a labelled Canvas2D fallback, and that restore recovers; then round-trips Canvas2D↔WebGL2 through quality changes. See "Render backend policy, context loss, and diagnostics" below.
- `verify_visual_style.py` (`npm run verify:visual-style`) — asserts the Look and Debris physics settings persist and reach `game.state`, that Classic draws its white plasma core and full-size spore halo (sampled on an injected scene, Modern vs Classic), and that Classic plays without page errors, with and without the colour-blind palette.
- `verify_render_tiers.py` (`npm run verify:render-tiers`) — asserts the always-visible HUD backend badge, the `minimal` tier's reduced backing store (75% of CSS size, still filling the viewport), no AudioContext/WebGPU-adapter console warnings, and, under `--disable-webgl`, that auto never picks `high`, explicit `high` blocks with a banner and pauses a live run, and `__ALLOW_RENDER_FALLBACK__` gives a labelled fallback.

The **visual** job (also in `ci.yml`, blocking) runs `npm run verify:visual`: the canonical scripts capture `#gameCanvas` screenshots and compare them to committed baselines under `verification/baselines/` using per-channel pixel diff (Pillow). Failed comparisons write diff images to `verification/diffs/`, uploaded as the `visual-failure-artifacts` CI artifact.

**Why it can block:** canonical scripts drive the game with the fixed-step virtual clock in [`verification/fixed_step.py`](verification/fixed_step.py) instead of sleeping in real time. The old harness slept with `time.sleep()` and froze only the final frame, so how many `requestAnimationFrame` ticks ran (and how many seeded `Math.random` draws they consumed) depended on machine load. Two back-to-back runs of the same script against the same `dist/` differed in 17–99% of pixels, and the adaptive-quality system also dropped `renderQuality` mid-run on a slow machine. With the fixed-step clock, repeated runs are byte-identical, even on a heavily loaded sandbox. `npm run verify:visual:stability` (`run_visual.py --repeat 3`) checks exactly that. See "Fixed-step browser tests" below.

Reproduce the blocking CI gate locally:

```bash
npm ci
pip install -r verification/requirements.txt && python3 -m playwright install chromium --with-deps
npm run verify:ci
```

`npm run test:ci` is the Lint workflow alone. `npm run verify` is release build plus `verify:smoke` only. The visual job alone is `npm run verify:visual`.

### Visual regression baselines

Canonical scripts and thresholds live in [`verification/visual_manifest.py`](verification/visual_manifest.py). `npm run verify:visual` runs those scripts and **fails when canvas screenshots diverge** beyond the configured per-baseline ratio (default pixel threshold: sum of channel deltas ≤ 12). Captures are deterministic, so the ratios are small. They only leave room for rasteriser/font differences between the machine that recorded a baseline and the CI runner, not for gameplay timing.

**Update baselines after intentional art/VFX changes:**

```bash
npm run build
python3 verification/update_baselines.py                    # refresh all canonical baselines
python3 verification/update_baselines.py verify_juice.py    # or one script at a time
git add verification/baselines/
```

**Recording baselines on CI:** the visual job uploads `verification/*.png` (the fresh captures) as the `visual-failure-artifacts` artifact whenever it fails. Captures are deterministic, so if a PR fails only because the runner's rasteriser or fonts differ from the machine that recorded the baselines, download that artifact and commit its PNGs into `verification/baselines/`. Don't raise `CROSS_ENV_MAX_DIFF_RATIO` (0.2%): a barely visible change, warp-grid line alpha 0.05 → 0.08, moves only 0.52% of pixels.

`update_baselines.py` captures each script twice (`--runs N` for more) and **refuses to write a baseline unless the runs are pixel-identical**, so a nondeterministic scene can't become the reference. `verification/requirements.txt` pins Playwright because its bundled Chromium decides rasterisation. When you bump it, refresh the baselines in the same change.

Helpers:

- [`verification/fixed_step.py`](verification/fixed_step.py) — **default for new browser tests**: virtual clock, fixed 16 ms frames, seeded `Math.random`, pinned graphics, canvas-only capture
- [`verification/screenshot_utils.py`](verification/screenshot_utils.py) — legacy wall-clock helpers (`advance()` sleeps in real time) for scripts that deliberately exercise the live rAF loop
- [`verification/visual_diff.py`](verification/visual_diff.py) — Pillow pixel-diff comparison
- [`verification/visual_stability.py`](verification/visual_stability.py) — repeated-capture, zero-tolerance run-to-run comparison
- [`verification/run_visual.py`](verification/run_visual.py) — canonical runner + baseline gate (backs `npm run verify:visual`; `--repeat N` also asserts run-to-run identity)
- [`verification/update_baselines.py`](verification/update_baselines.py) — refresh committed PNGs after a stability check (backs `npm run verify:visual:update`)

`verify_webgl_postfx.py` captures a screenshot only when a real GPU is present and is gated on its backend assertions instead (see above), not a pixel baseline. `npm run verify:visual:all` runs the full `run_all.py` battery without baseline comparison.

### Replay recording and playback

Session replays use versioned `.ccreplay` JSON files. See [`docs/REPLAY.md`](docs/REPLAY.md) and [`docs/DETERMINISM.md`](docs/DETERMINISM.md).

| Module | Role |
|--------|------|
| `src/modules/ReplayRecorder.js` | Append-only event log during live play |
| `src/modules/ReplayPlayer.js` | Feeds recorded events into `Game` input handlers |
| `src/modules/GameplayRng.js` | Seeded Tier-1 gameplay RNG |
| `src/modules/replayFormat.js` | Schema parse/validate (`REPLAY_VERSION`) |

- **Dev export**: Ctrl+Shift+R during an active session (dev mode) downloads `session.ccreplay`.
- **URL hook**: `?replay=fixtures/foo.ccreplay` — press Start to play.
- **Golden tests**: `npm run verify:replay` (blocking in CI) runs `verification/verify_replay.py` (fixture: `golden_campaign_l1.ccreplay`), `verification/verify_daily_replay.py` (fixtures: `golden_daily_*.ccreplay`) and `verification/verify_level_replay.py` (fixtures: `golden_level_*.ccreplay`). Regenerate with `generate_daily_fixture.py` / `generate_level_fixture.py` after an intentional gameplay change.
- **Level editor**: `?editor` under `npm run dev` (or `?dev&editor` on a build). Custom levels simulate in fixed 16 ms steps and never write records (`SaveManager.beginSandbox`). See `docs/CONTENT.md`.
- **Daily challenges**: mode `daily` plays one challenge per UTC day from `src/data/challenges.json`, seeded from the date (`ChallengeDefinitions.js`). Per-day bests live in `SaveData.daily`, separate from `stats`. Tests can pin the day with `window.__DAILY_KEY__ = 'YYYY-MM-DD'`.
- **Unit tests**: `npm run test:replay`

Playwright replay tests must use `ReplayPlayer.runToCompletion()` (fixed 16 ms steps), not wall-clock waits.

### Fixed-step browser tests

[`verification/fixed_step.py`](verification/fixed_step.py) is the default pattern for browser verification that asserts on or screenshots game state. Its init script replaces `requestAnimationFrame`, `setTimeout`/`setInterval` and `performance.now()` in the page's main world, so **no frame runs until the test calls `step(page, ms)`**. Each step runs `round(ms / 16)` frames in one `page.evaluate`. A frame fires due timers, then the queued rAF callbacks with the virtual timestamp, then drains microtasks. Every frame runs the whole real `game.loop()`, but only the last frame of each `step()` is painted: `Renderer#draw` is a no-op for the others. Software drawing is most of a headless frame's cost, and the renderer writes only its own caches, never simulation state. Before this, `verify_juice.py` took 571 s on a loaded sandbox. Now it takes 17 s. Pass `step(page, ms, draw_every_frame=True)` if a test depends on renderer history. Playwright's own actions, waits and screenshots run in an isolated world with real clocks and work as usual. DOM input is handled immediately and seen by the next stepped frame.

```python
from fixed_step import new_fixed_step_page, open_game, step, capture_fixed_step_screenshot

page = new_fixed_step_page(browser, viewport={"width": 1280, "height": 800})
open_game(page, server.url)   # goto, await game.wasmReady, pin graphics=high; zero frames run
page.click("#startBtn")
step(page, 500)               # 31 frames of virtual time
capture_fixed_step_screenshot(page, "verification/foo.png")
```

What the context pins, and why:

| Pin | Reason |
|-----|--------|
| Seeded `Math.random` (`DETERMINISTIC_RNG_INIT`) | Tier-2 juice RNG and the run seed come from `Math.random`. |
| Virtual rAF / timers / `performance.now` | The frame count and `dt` no longer depend on wall-clock time. Covers gameplay `setTimeout`s (level transition, game-over overlay) and `performance.now()` reads (spawn elastic, input suppression, quality cooldowns). |
| `open_game` awaits `game.wasmReady` before frame 1 | WASM load draws from `Math.random` and switches particle helpers from JS to WASM. |
| `graphics = high` through the settings `<select>` | `auto` lets the adaptive-quality system change tiers from frame timings. Set via the UI so it persists across `reload_game()` and `startGame()`. |
| `__FORCE_CANVAS_POSTFX__` | Software WebGL2 (SwiftShader) costs about 800 ms per frame headless, versus about 5 ms for Canvas2D at high quality. WebGL2 keeps its own assertion gate (`verify:postfx`). |
| `__PARTICLE_WORKER__ = false`, `__PARTICLE_WEBGPU__ = false` | Worker `postMessage` results and WebGPU readbacks arrive at wall-clock-dependent times. Particles use the main-thread fallback. |
| Screenshots taken with `animations="disabled"` | The `#gameCanvas` element screenshot includes DOM overlays, and their CSS animations run on the compositor's real clock (the tutorial focus ring pulses `scale(1.01)` forever). Without this, captures differed by 2–5% between runs. |
| External requests aborted | `style.css` `@import`s a Google Fonts face that canvas text uses. Whether it has loaded would change the glyphs. |

Use `capture_fixed_step_screenshot(page, path, redraw=True)` (or `render_frame(page)`) after injecting state with `page.evaluate` when the injected values must render as-is without an `update()` running first. `test/scripts/ci-gate.test.mjs` fails if a canonical script imports the wall-clock helpers or calls `advance()`, `time.sleep()` or `wait_for_timeout()`.

### Playwright verification scripts

The `verification/` directory contains Python scripts using **Playwright** to test game features visually, plus two shared support files:

- `server.py` — a `DistServer` context manager that starts `python3 -m http.server` over `dist/` on an OS-assigned free port, blocks until it actually answers requests (no fixed `time.sleep` guesswork), and stops it afterward. Also exports `CHROMIUM_ARGS` (`--no-sandbox`, `--disable-dev-shm-usage`, `--disable-gpu`) for reliable headless launches in CI/containers, and `report_screenshot()` / `report_failure()` helpers that print consistently tagged `[screenshot] <path>` / `[failure] <path>` lines.
- `run_all.py` — discovers and runs every `verify_*.py` script in sequence, printing a pass/fail summary. This backs `npm run verify:visual:all` (no baseline comparison).

Every script is self-contained: it starts its own server via `DistServer` (or, for `verify_game.py`, opens `dist/index.html` directly via `file://`) and requires nothing pre-running. Import the helper with `sys.path.insert(0, os.path.dirname(__file__)); from server import ...` since scripts run standalone from the repo root.

Typical test flow:
1. `with DistServer() as server:` to serve `dist/`.
2. Launch headless Chromium with `args=CHROMIUM_ARGS`.
3. Create the page with `new_fixed_step_page()` and call `open_game(page, server.url)`, then click `#startBtn`.
4. Inject game state or simulate input via `page.evaluate()` / `page.mouse.click()`, advancing with `step(page, ms)` (never `time.sleep()` / `wait_for_timeout()`).
5. Take screenshots to `verification/` with `capture_fixed_step_screenshot()` (which reports them via `report_screenshot()`).

Both **sync** (`playwright.sync_api`) and **async** (`playwright.async_api`) Playwright APIs are used across different scripts; async scripts call `DistServer().start()` / `.stop()` manually instead of using the `with` block.

**Note**: This environment (and most CI containers) only has `python3` on PATH, not `python` — always invoke scripts with `python3`.

### Running verification

```bash
npm run verify:ci      # full blocking merge gate (node tests + release build + smoke + PWA + post-FX + visual)
npm run build          # or: npm run verify:build (release WASM + Vite)
npm run verify         # release build + one fast Playwright smoke test (verify_juice.py)
npm run verify:smoke   # just the smoke test, assumes dist/ already built
npm run verify:pwa     # offline service-worker assertions, assumes dist/ already built
npm run verify:replay  # golden campaign + daily replays (exact score), assumes dist/ already built
npm run verify:postfx  # canvas-context + webgl post-FX + backend recovery + render tiers + visual style
npm run verify:visual  # canonical scripts + baseline pixel-diff gate (blocking in CI)
npm run verify:visual:stability  # run each canonical script 3x; fail unless captures are identical
npm run verify:visual:update  # refresh verification/baselines/ after intentional art changes
npm run verify:visual:all     # run every verification/verify_*.py script, print a summary
python3 verification/verify_game_http.py   # run any individual script directly
```

**Note**: These are visual/integration smoke tests, not unit tests. They verify that effects render correctly by taking screenshots and sometimes inspecting `window.game.state` values.

## Deployment

`deploy.py` zips `dist/` and uploads it to the Contabo deploy service (bundle API). Server-side SFTP credentials never leave the VPS; local auth uses `DEPLOY_TOKEN` only.

See [`docs/DEPLOY.md`](docs/DEPLOY.md) and [`.env.example`](.env.example) for configuration. Copy `.env.example` to `.env` or `deploy.local.json.example` to `deploy.local.json` (both gitignored) and set `DEPLOY_TOKEN`.

### Deploy steps

```bash
npm run build
set -a && source .env && set +a   # or export DEPLOY_TOKEN=...
python3 deploy.py
```

## Security Considerations

- **Never commit secrets.** Use `.env` / `deploy.local.json` (gitignored) or environment variables for `DEPLOY_TOKEN`. `deploy.py` does not print tokens or API error bodies that may contain sensitive data.
- **Rotate compromised credentials.** If tokens or passwords were ever committed, revoke and reissue them on the server (see [`docs/DEPLOY.md`](docs/DEPLOY.md#rotating-exposed-credentials)). Past git history may still contain old values.
- **Git remotes** should use `https://github.com/ford442/cave_crystals.git` or `git@github.com:ford442/cave_crystals.git` — not embedded tokens in the URL. Use `gh auth login`, a credential manager, or SSH keys.
- No Content Security Policy headers are defined.

## Game Architecture Quick Reference

### Main loop (`Game.js`)
1. `requestAnimationFrame` calls `loop(timestamp)`.
2. Calculates delta time (capped at 100ms) and applies `timeScale` for slow-motion.
3. **Hit Stop**: If `state.sleepTimer > 0`, the loop draws a frozen frame and returns early.
4. Updates crystals (growth + spring physics for scale animation).
5. Updates spores (expansion + WASM collision check).
6. Updates particles, shockwaves, floating text, soul particles, dust.
7. Calculates screen shake / recoil offsets.
8. Calls `renderer.draw(state, launcher)`.

### Input
- **Mouse move**: aims launcher to lane under cursor.
- **Mouse click / Touch**: fires spore.
- Touch events set the lane and fire immediately.

### Key state fields
- `state.active` — is the game running?
- `state.timeScale` / `state.targetTimeScale` — for slow-motion effects.
- `state.shake` / `state.shakeOffset` — screen shake magnitude and offset.
- `state.zoom` / `state.zoomFocus` — impact zoom effect.
- `state.criticalIntensity` — triggers red vignette, scanlines, glitch.
- `state.impactFlash` / `state.impactFlashColor` — full-screen flash.
- `state.combo` / `state.comboTimer` — combo tracking.
- `state.sleepTimer` — hit stop / impact freeze duration in ms.
- `state.kickY` — recoil kick offset.
- `state.displayScore` — lerped score for animated counting.
- `state.laneMap` — `Map<lane, {top: Crystal, bottom: Crystal}>` for fast lane lookups.
- `state.soulParticles` — homing score orbs.
- `state.dustParticles` — atmospheric background motes.

### Renderer effects
- Additive lighting pass (`lighter` composite) for crystal glow.
- Chromatic aberration (red/blue channel offsets) during high-speed movement.
- Shockwave distortion on crystals and launcher.
- Holographic scanlines and glitch when `criticalIntensity` is high.
- Red radial vignette with pulsing "CRITICAL!" text.
- Warp grid and targeting system overlays.
- Impact flash overlay.

### Post-FX dual backend (Canvas2D / WebGL2)

At **`renderQuality === 'high'`** with bloom enabled, the game auto-selects a **WebGL2** post-processing chain when `WebGL2` is available. Medium/low (or missing WebGL2) use the original Canvas2D passes unchanged.

| Backend | When | Core passes | Canvas2D overlays |
|---------|------|-------------|-------------------|
| `webgl2` | High + `host.postFxGlReady` (and not currently context-lost) | Threshold bloom (Kawase), chroma + vignette, grade + grain on `#gameCanvas` | Light shafts, scanlines, glitch, `CRITICAL!` text, impact flash on `#postOverlayCanvas` |
| `canvas2d` | Fallback | Full stack on `#gameCanvas` 2D context | N/A (same canvas) |

**Scene capture:** When WebGL is active, the 2D scene (lighting through particles) renders to a hidden `_sceneCanvas`; each frame uploads to a GPU texture for the shader chain.

**Debug / test overrides:** `window.__FORCE_WEBGL_POSTFX__ = true` or `window.__FORCE_CANVAS_POSTFX__ = true` before load. Inspect `game.renderer.postFxBackend` (`'webgl2' | 'canvas2d'`) or the richer `game.renderer.getBackendDiagnostics()` (below).

**GPU memory (approximate, scales with pixel count):**

| Resource | 1920×1080 estimate |
|----------|-------------------|
| Scene upload texture | ~8 MB |
| Full-res ping-pong FBOs (×2) | ~16 MB |
| Bloom pyramid (½ res) | ~2 MB |
| **Typical total** | **~25–30 MB VRAM** |

FBOs are rebuilt on resize; WebGL is only acquired on the display canvas while the high-quality backend is active.

**Verification:** `python3 verification/verify_webgl_postfx.py` (programmatic backend assertions + optional screenshot) and `python3 verification/verify_backend_recovery.py` (forced context loss/restore + quality-driven backend round-trips), both wired as blocking CI steps (`postfx-context` job in `ci.yml`). Neither is in the pixel-diff visual manifest. Chromium's bundled SwiftShader software rasterizer serves a real (if slow) WebGL2 context even under `--disable-gpu`, so the WebGL2 branch does actually execute in CI — it is not merely skipped. See "Continuous integration" above.

**Key files:** `src/modules/renderers/canvasContext.js`, `src/modules/renderers/postfx/PostFxUniforms.js`, `Canvas2DPostFxBackend.js`, `WebGL2PostFxBackend.js`, `src/modules/renderers/webgl/glUtils.js`, `src/modules/renderers/webgl/shaders.js`.

### Canvas 2D context attributes

All canvas contexts are created in `src/modules/renderers/RendererHost.js` via presets in `src/modules/renderers/canvasContext.js`. Attributes are fixed at creation time (resizing only resets drawing state).

| Canvas | Preset | Attributes | Why |
|--------|--------|------------|-----|
| Main (`#gameCanvas`) | `MAIN_CANVAS_CONTEXT` or `WEBGL2_DISPLAY_CONTEXT` (high post-FX) | `alpha: false`, `desynchronized: true` (both) | Opaque framebuffer; at high quality with WebGL2, `#gameCanvas` becomes the GPU present target and scene drawing moves to `_sceneCanvas`. |
| Overlay (`#postOverlayCanvas`) | `OFFSCREEN_FX_CONTEXT` | `alpha: true` | WebGL-only: light shafts, scanlines, glitch, impact flash composited above the GPU output. Hidden when Canvas2D backend is active. |
| Bloom (`_bloomCanvas`) | `OFFSCREEN_FX_CONTEXT` | `alpha: true`, `willReadFrequently: false` | Quarter-res additive glow; cleared areas must stay transparent. GPU draw-only, no readback. |
| Grain (`_grainCanvas`) | `GRAIN_BUFFER_CONTEXT` | `alpha: true`, `willReadFrequently: true` | **Exception:** refreshed via `createImageData` + `putImageData` (CPU write path), not `getImageData`. |
| Scanline (`scanlineCanvas`) | `OFFSCREEN_FX_CONTEXT` | `alpha: true`, `willReadFrequently: false` | 1×4 stripe tile with transparent gaps; drawn once as a pattern. |

**WebGL2 display attributes:** also `antialias`/`depth`/`stencil: false`, `powerPreference: 'high-performance'`, and `preserveDrawingBuffer: true` (without it Chrome can flicker a desynchronized WebGL canvas; for the same reason the final pass doesn't clear). `createWebGL2Context()` is used by both the display bind and the probes: it asks with `failIfMajorPerformanceCaveat: true` first, then accepts a slow context and reports the caveat, which marks the GPU as software. After a bind, `probeGpuRenderer()` describes the real display context.

**Desynchronized fallback:** `createCanvas2DContext()` retries without `desynchronized` if the first `getContext` returns `null`. `RendererHost._desynchronizedActive` records the effective value; the dev perf overlay shows `Canvas desync: ON|OFF`.

**Manual perf check (before/after context changes):**
1. `npm run build && npm run preview`
2. Set graphics to High (or `game.setQualityMode('high')`); press `P` for dev perf overlay (or set `__DEV_PERF__=true` before load).
3. Play actively for ~30s and compare `smoothedFrameMs` in the overlay.
4. Optional: Chrome DevTools → Performance with 4× CPU throttle + mobile device emulation.

**Automated check:** `python3 verification/verify_canvas_context.py` asserts context attributes and logs a short frame-time sample (sanity guard, not a benchmark). Wired as a blocking CI step (`postfx-context` job in `ci.yml`) — no GPU or screenshot required, so it's cheap and stable enough to gate on directly.

### Render backend policy, context loss, and diagnostics

`src/modules/renderers/canvasContext.js` is the single module owning display-backend policy for the renderer: the Canvas2D/WebGL2 context option presets (above), capability probes (`probeWebGL2Support`, `probeWebGPUSupport`, `probeGpuRenderer` for software-rasteriser detection), the pure `resolveDisplayBackend()` decision function, `buildBackendDiagnostics()`, and `formatBackendBadge()`. `RendererHost` and `PostEffectsRenderer` are thin consumers of it, not where the policy lives.

**No silent fallback (owner policy).** `resolveDisplayBackend()` returns a `DisplayDecision` (`backend`, `wantsWebGL2`, `unavailableReason`, `fallback`, `blocked`, `forced`), not a bare id. Canvas2D is the *native* backend of `medium`/`low`/`minimal` and of `__FORCE_CANVAS_POSTFX__`; neither is a fallback. When WebGL2 is wanted (`high`, or `__FORCE_WEBGL_POSTFX__`) but unsupported, failed to initialise, or its context is lost, Canvas2D stands in **only** with opt-in: the "Allow Canvas2D fallback" setting (`settings.allowRenderFallback`) or `window.__ALLOW_RENDER_FALLBACK__`. The HUD badge then reads `⚠ FALLBACK: …`. Without opt-in the frame is blocked (`postFxBackend === 'none'`, nothing drawn), the badge becomes a red banner saying why and how to fix it, and `GameLoop` pauses a live run. Auto quality never *selects* `high` when WebGL2 isn't supported (`Renderer#isHighTierAvailable`); that's tier selection, shown in the badge, not a fallback. Don't add a code path that quietly swaps backends.

**Low-end tiers.** `RENDER_QUALITY_PROFILES` (`RendererConstants.js`) runs high → medium → low → `minimal`. Each profile carries `shadowScale` (every Canvas2D `shadowBlur` goes through `host.shadow()`; Gaussian shadows dominate software raster cost), `lightRadiusScale`, `renderScale`, and optional spore-light caps. `minimal` drops post-FX, fog and shadows and renders into a 75% backing store. In auto mode `QualitySystem` lowers it further in `RENDER_SCALE_STEP`s down to `MIN_RENDER_SCALE` (50%), jumps straight to `minimal` when fps collapses, and backs off upgrades that immediately fail. Reduced resolution is done by `installBackingStoreScale()`, which wraps the main context's `setTransform`/`resetTransform` so renderers keep drawing in CSS-pixel gameplay coordinates even with their absolute `setTransform(1, 0, 0, 1, …)` resets. `body.gfx-lite` (low/minimal) drops the menu's `backdrop-filter` and infinite CSS animations, which on a software compositor cost more than the game.

**Why a canvas swap:** a `<canvas>` element's context type (`2d` vs `webgl2`) is fixed for its lifetime — a second `getContext()` call for a different type returns `null` rather than switching. Because `#gameCanvas` starts bound to a `2d` context (for the pre-high-quality frames), moving it to WebGL2 the first time quality goes high — and moving back on every subsequent quality change — replaces it with a fresh, contextless clone (`replaceCanvasElement()`; same id/class/attributes/pixel size, no listeners). `RendererHost.canvas` always points at the live element; `game.canvas` is a getter that forwards to it, and pointer/touch input is bound to the stable `#gameContainer` (event bubbling) rather than the canvas itself, so a swap never silently drops a listener.

**Context loss / restore:** `RendererHost` attaches `webglcontextlost`/`webglcontextrestored` listeners to the display canvas whenever it binds WebGL2 (`event.preventDefault()` on loss, as required for the browser to ever fire restore). While lost, `host.webglContextLost` is true and `resolveDisplayBackend()` blocks the frame (or, with opt-in, draws a labelled Canvas2D fallback) *without* rebinding or swapping the canvas — the GPU context stays in place so a native restore can still happen. On restore, `host.postFxGlGeneration` is bumped so `PostEffectsRenderer` rebuilds its `WebGL2PostFxBackend` (shaders/FBOs are invalidated by any real loss). `host.postFxGlRestored` marks a context that has lived through that cycle: this sandbox's software WebGL implementation was found to crash on explicit `gl.delete*()` calls against such a context once its canvas is later detached, so teardown skips explicit disposal for it (the browser already invalidated every old object on loss; a never-lost context still disposes normally to avoid leaking GPU resources).

**Diagnostics:** `game.renderer.getBackendDiagnostics()` returns `{ display, webgl2Supported, webgl2ContextLost, webgpuSupported, desynchronizedActive, decision, software, gpuRenderer, renderScale, particleIntegratorPath, webgpuParticlesReady, webgpuStatus }`. The WebGPU fields proxy the particle compute integrator's own live status (`ParticleWorkerBridge`/`WebGpuParticleIntegrator`, which downgrades on `GPUDevice.lost`). That integrator skips `requestAdapter()` when `probeGpuRenderer()` reports no GPU, and remembers a null adapter for a week, because Chrome prints "No available adapters." itself on every null result. The always-visible HUD badge (`#backendBadge`, `BackendBadge.js`, e.g. `Canvas2D (software) @75% · WebGPU N/A`) and the dev perf overlay both read this call. Fixed-step captures hide the badge (`CAPTURE_HIDE_CSS` in `fixed_step.py`) because its text describes the machine, not the frame.

**Verification:** `test/game/renderBackend.test.mjs` unit-tests the pure policy/diagnostics functions (no DOM). `verification/verify_backend_recovery.py` drives the real game end-to-end: asserts WebGL2 actually engages at high quality, forces a real context loss via `WEBGL_lose_context` and asserts the blocked frame, the opt-in labelled fallback and the restore, and round-trips Canvas2D↔WebGL2 via quality changes. The loss/restore/quality-switch sequence runs inside a single `page.evaluate()` call rather than several separate Playwright round-trips — see the script's docstring for why (driving it step-by-step while the game's own render loop keeps running was observed to destabilize this sandbox's software WebGL implementation, independent of the app logic being exercised).

### Look (Modern / Classic) and Debris physics

Two settings in the start and pause menus, both saved (`GameSettings.visualStyle`, `GameSettings.debrisPhysics`; default `modern`) and mirrored onto `game.state`:

- **Look: Classic** draws crystals, spores and the additive lighting with `src/modules/renderers/ClassicRenderer.js`, a port of the build that shipped as go.1ink.us/cave-crystals (commit `559e662`, Feb 2026): gradient-filled multi-facet crystal clusters with highlight facets and red/cyan chromatic copies while the view moves; spores as a white four-point star in a full-size white → colour halo with lightning that re-crackles every frame; and broad light falloff (alpha 1 → 0.3 → 0), whose overlapping spore lights make the rainbow wash. It is independent of the quality tier: shadows still go through `host.shadow()` and spore lights still honour the tier's caps, so it stays cheap on `low`/`minimal`. Shape cues appear only with the colour-blind palette. The renderer never calls `Math.random()`; lightning comes from `hash01(spore, frame, i)`.
- **Debris physics: Classic** restores that build's impacts: debris bursts in every direction instead of a cone away from the crystal, severed chunks always pop upward first, and particle life decay follows slow motion all the way down (`Particle#update`'s `minDecayScale` is 0 instead of 0.25). Gravity, friction and bounce constants are the same in both. Visual only: replays and scores are unaffected.

### Entity types
- `Crystal` — top/bottom lane crystals with elastic scale animation, flash, critical state, and seeded shard configurations.
- `Spore` — expanding projectile with color-matching logic.
- `Particle` — physics-based spark/debris/shard/chunk with gravity, friction, floor bounce, wall bounce, and 3D rotation simulation.
- `TrailParticle` — lightweight fade-and-shrink trail dot.
- `Shockwave` — expanding ring with inner echo.
- `FloatingText` — pop-in text that drifts upward.
- `Launcher` — player cursor with lerp movement, tilt banking, recoil, squash/stretch, and hover bobbing.
- `SoulParticle` — homing orb that steers toward the score HUD and adds score on arrival.
- `DustParticle` — slow-drifting atmospheric mote that reacts to shockwaves.

## Threading (particle worker)

Visual-only particle integration (trail, dust, aura/ember) can run on a **DedicatedWorker** via `ParticleWorkerBridge` (`src/modules/ParticleWorkerBridge.js`) and `src/workers/particleIntegrator.worker.js`.

| Thread | Responsibility |
|--------|----------------|
| **Main** | Input, collision, crystal growth, spawn/kill/pooling, rendering, audio, gameplay WASM (`checkCollisions`, scalar helpers) |
| **Worker** | Batch integrate trail (WASM), ambient/aura/ember (WASM), dust (JS in `particleBatchCodec.js`) |

**Dual WASM instances:** Main-thread `wasmManager` and the worker each load `release.wasm` into separate linear memory. Collision and gameplay helpers stay on the main thread only.

**Pipelined frames:** The bridge applies the **previous frame’s** worker result at the start of `updateSharedVisuals`, then posts the current frame. Trail/dust/aura may lag ~1 frame (~16 ms at 60 FPS); this is acceptable for VFX.

**Fallback to main thread** when:
- `Worker` unavailable or worker init fails
- `window.__PARTICLE_WORKER__ === false`
- `renderQuality === 'low'`
- Total visual particles (trail + dust + ambient) &lt; 64
- Worker backlog (`inFlight > 1`)

**Buffer layouts** live in `src/modules/particleBatchCodec.js` (must match `WasmConstants.js` / `particles.ts` for WASM batches). Dust uses a JS-only stride-8 layout.

**Dev overlay** (`P` key): shows `integrator path`, `workerMs`, and `backlog` in `perfMetrics`.

**Phase C (optional):** `SharedArrayBuffer` + COOP/COEP headers would allow same-frame integration; not enabled by default. See `docs/DEPLOY.md` if adding cross-origin isolation.

## Common Tasks for Agents

- **Add a level, arc, power-up variant, hazard, boss or daily challenge**: edit `src/data/*.json`. No code is needed if you reuse an existing effect or hazard kind. Content is validated when it loads, and `npm run test:content` reports every problem with its path. See [`docs/CONTENT.md`](docs/CONTENT.md).
- **Add a special crystal kind**: `CRYSTAL_KIND_SPECS` + `src/data/crystals.json`, the rule in `CrystalKinds.js`, the look in `renderers/CrystalKindOverlay.js`.
- **Add a new color**: Update `COLORS` in `src/modules/Constants.js`. Ensure `GAME_CONFIG.lanes` and renderer logic handle the palette size.
- **Add a new particle type**: Add the class in `src/modules/entities/` and export it from `src/modules/Entities.js`, update the particle update/render logic in `Game.js` and `Renderer.js`. If it spawns frequently, consider adding it to the `ParticlePool` in `Game.js`.
- **Add a new WASM function**: Write it in the appropriate `src/assembly/*.ts` file, re-export from `index.ts`, add a wrapper + JS fallback in `WasmManager.js`, add the name to `WASM_MANAGER_WASM_EXPORTS`, then call it from a system or an entity.
- **Add a new sound**: Add a method to `SoundManager` in `src/modules/Audio.js` using oscillators and gains.
- **Add a verification test**: Create a new `verify_*.py` file in `verification/` using the `DistServer` helper from `server.py` and the fixed-step helpers from `fixed_step.py` (see `verify_juice.py`). It is picked up by `npm run verify:visual:all`. To gate visual regressions, add the script and screenshot mapping to `visual_manifest.py`, then run `npm run verify:visual:update` (it double-captures and refuses unstable scenes).

## Cursor Cloud specific instructions

Dependencies are refreshed automatically by the startup update script (`npm install`, plus `playwright` + its Chromium browser for the Python verification scripts). Below are the non-obvious runtime caveats; standard commands live in the Build/Verification sections above.

- **Dev server**: `npm run dev` serves on `http://localhost:5173/` (Vite default) and compiles release WASM once before starting. Use `npm run dev:watch` when editing `src/assembly/*.ts` — it rebuilds release WASM on save and full-reloads the page. Both are foreground/long-running processes; run them in a persistent shell (tmux), not a blocking one-shot.
- **Playwright CLI is not on PATH**: `pip install playwright` puts the `playwright` script in `~/.local/bin`, which isn't on PATH here. Always invoke it as `python3 -m playwright ...` (e.g. `python3 -m playwright install chromium`). Likewise the verification scripts use `python3`, never `python`.
- **Verification needs a build first**: `npm run verify:smoke` and `npm run verify:visual` run headless Chromium against `dist/`, so run `npm run build` (or `npm run verify:build`) beforehand or they'll test a stale/missing bundle. `npm run verify` bundles the build + smoke test together. Each script starts its own static server on a free port, so nothing needs to be running first.
- **Everything runs locally, no secrets/services**: The game is a static client-side app with no backend. `deploy.py` is for production deploys only and requires `DEPLOY_TOKEN` from env or a gitignored local config — do not run it in routine dev setup.
