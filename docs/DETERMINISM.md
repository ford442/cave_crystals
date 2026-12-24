# Determinism contract

Crystal Cave is intentionally **non-deterministic** for visual juice, but **replayable** for gameplay outcomes when a run seed and input log are provided.

## RNG tiers

### Tier 0 — Fully deterministic (no RNG)

- Collision geometry (`checkCollisions`, match/penalty height math)
- Crystal growth rates and endless wave thresholds
- Campaign level objectives and progression gates

### Tier 1 — Gameplay RNG (must match on replay)

Seeded from `replay.seed` via [`GameplayRng`](../src/modules/GameplayRng.js). A fresh run gets its
seed from `rollRunSeed()` in the same file, the only gameplay code that reads `Math.random`; the
seed is stored in the replay. Systems that take an injected RNG (`setRng`, `setGameplayContext`)
default to `GameplayRng.next`, so a missed injection can't make gameplay unreplayable.

| System | Draw |
|--------|------|
| `SpawnSystem.initCrystals()` | Crystal height and initial `colorIdx` per lane |
| `ProgressionManager.pickRandomColorIndex()` | Next spore color after each shot / level start |
| `CollisionSystem.applyCrystalHit()` | Match recolor (`colorCount` from active level) |
| `CrystalSystem.spawnSpecials()` / `armBossPhase()` | Which crystals turn special, and each prism's second color. Levels without a `spawnTable` and bosses without phase `crystals` draw nothing |
| `EndlessSystem.sync()` | Which crystals a new wave mutates or retires. The schedule itself (`EndlessEscalation.js`) has its own stream from the run seed |
| `ComboSystem.handleSporeScore()` | Soul-orb count per match (`3 + [0,1]`) |
| `PowerUpManager.rollPickup()` | Weighted power-up drop rolls |
| `EncounterSystem.maybeStartBoss()` | Boss formation seed |
| `HazardController` | Lane picks and color-shift recolors |

**Score is Tier-1 too.** `ComboSystem.creditScore()` adds a match's points to `state.score` at
the collision, along with the endless wave level-up and its slow-mo. Soul orbs only animate the
HUD counter (`state.pendingOrbScore`). Before this, points arrived with the orbs, whose flight
uses `Math.random`, so visual randomness decided when the growth multiplier rose. A replay
then diverged from the live run whenever `Math.random` differed, which it always does in a
real browser.

WASM juice LCG (`fastRandom`) is synced at session start: `wasm.setSeed(seed ^ 0xc0ffee)` and `jsSetSeed(seed ^ 0xc0ffee)` in [`WasmManager.setGameplaySeed()`](../src/modules/WasmManager.js).

### Tier 2 — Visual / audio fluff (may diverge)

Uses `juiceRandom()` from [`JuiceRng`](../src/modules/JuiceRng.js), a thin wrapper over `Math.random()` — does not affect score or win/loss:

- Particle velocities, sizes, trails, film grain, screen shake offsets
- Audio pitch jitter, environmental motes, dust spawn positions
- Level-up confetti colors

### Tier 3 — Environment (deterministic per canvas size)

- Cave stalactite layout (`CaveRenderer` LCG from canvas dimensions)

### Checking the split

Calls to `Math.random` may appear only in `GameplayRng.js` (`rollRunSeed`) and `JuiceRng.js`
(the `ClassicRenderer.js` hit is a comment):

```bash
grep -rn "Math\.random()" src --include=*.js
```

## Daily challenges

The daily seed is `FNV-1a("<salt>:seed:<YYYY-MM-DD>")` and the challenge is
`FNV-1a("<salt>:pick:<YYYY-MM-DD>") % pool.length` (`src/modules/ChallengeDefinitions.js`,
`salt` from `src/data/challenges.json`). Both are integer-only hashes of the UTC date, so they
are identical on every engine and in every time zone. The seed goes through the same
`GameplayRng` / `wasmManager.setGameplaySeed()` path as any other run, so this contract applies
unchanged: **same UTC day + same inputs ⇒ same score**.

`verification/verify_daily_replay.py` enforces that. It replays the golden daily fixture
twice, the second time with a different `Math.random`, and requires the exact recorded
score both times.

### What is *not* pinned: the canvas size

Crystals end the run when they meet, which is measured against the canvas height, and spore
flight time also depends on it. A replay reproduces its score only at the **same canvas
size** it was recorded at. The verification scripts use a fixed 1280×800 viewport. Shared
daily replays played in a different window size can diverge. The format does not record the
viewport yet. Making daily scores comparable across screens would need a resolution-independent
playfield (or recording and enforcing the size).

## Replay mode rules

When `game.replay.player.isActive()`:

1. Live DOM and polled keyboard/gamepad input are ignored.
2. `GameplayRng` is seeded from the replay file at `start`.
3. `config.gameMode`, `config.graphics`, and `config.levelIndex` override user settings. Daily replays resolve their challenge from `config.dailyKey` + `config.challengeId`, not from today's date.
4. Tutorial is skipped.
5. Playback never writes daily personal bests.

## WASM boundary

| Export | Randomness |
|--------|------------|
| `getSmokeVx/Vy(random)` | Caller supplies float; WASM is pure |
| `getSpiral/Shatter/DirectionalVx/Vy` | Internal `fastRandom()` — stateful; synced at session start |
| `checkCollisions`, growth helpers | No RNG |
| Batch integrators | No RNG |

See also [`WASM.md`](./WASM.md).

## Testing

- Unit: `npm run test:replay`
- Unit (daily seed/challenge derivation): `node --test test/game/challenges.test.mjs`
- Browser golden files: `npm run verify:replay` = `verify_replay.py` (campaign) + `verify_daily_replay.py` (daily, also under a perturbed `Math.random`) + `verify_level_replay.py` (special crystals, same). Stepped `runToCompletion`, score tolerance `0`, blocking in CI.

- Browser visual baselines: `npm run verify:visual` (blocking). Canonical scripts use the fixed-step virtual clock in [`verification/fixed_step.py`](../verification/fixed_step.py), which virtualizes `requestAnimationFrame`, timers and `performance.now()` and steps whole 16 ms frames of the real `game.loop()`. `npm run verify:visual:stability` asserts that repeated runs are pixel-identical.

Wall-clock Playwright `wait_for_timeout` / `time.sleep` playback is discouraged. Use `ReplayPlayer.runToCompletion()` for gameplay outcomes and `fixed_step.step()` for anything rendered or screenshotted. Under fixed-step, Tier-2 visual RNG is reproducible too, because the seeded `Math.random` is consumed by the same number of frames on every run.
